// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuickAddSheet } from '../../components/quick-add/QuickAddSheet';
import { GeminiSettingsCard } from '../../components/settings/GeminiSettingsCard';
import { createAppDatabase } from '../../db/database';
import { DEFAULT_CATEGORIES } from '../../db/seed';
import { useAppStore } from '../../store/useAppStore';
import { clearBackHandlers } from '../../utils/backNavigation';
import * as receiptMedia from '../../utils/receiptMedia';
import { BackupService } from '../backupService';
import {
  analyzeReceiptWithDeepSeek,
  analyzeReceiptWithProvider,
  DEEPSEEK_PLATFORM_URL,
  fetchAvailableDeepSeekModels,
  isDeepSeekVisionModel,
  testDeepSeekConnection,
} from '../deepseekReceiptService';
import type { Category } from '../types';

vi.mock('../../utils/receiptMedia', async () => {
  const actual = await vi.importActual<typeof import('../../utils/receiptMedia')>(
    '../../utils/receiptMedia'
  );
  return {
    ...actual,
    captureReceiptPhoto: vi.fn(),
    pickReceiptFromGallery: vi.fn(),
    readReceiptImage: vi.fn(),
    deleteReceiptFile: vi.fn().mockResolvedValue(true),
    getReceiptStorageStats: vi.fn().mockResolvedValue({ fileCount: 1, totalBytes: 81_920 }),
    cleanupOrphanReceiptFiles: vi.fn().mockResolvedValue({ deletedCount: 0, freedBytes: 0 }),
    openExternalLink: vi.fn().mockResolvedValue(undefined),
    openAndroidAppSettings: vi.fn().mockResolvedValue(undefined),
  };
});

const TEST_CATEGORIES: Category[] = DEFAULT_CATEGORIES.map((c) => ({
  ...c,
  type: c.type as Category['type'],
  isDefault: true,
  isArchived: false,
}));

describe('v2.1 Multi-Provider Receipt AI (DeepSeek + Gemini)', () => {
  beforeEach(async () => {
    clearBackHandlers();
    localStorage.clear();
    vi.clearAllMocks();
    vi.mocked(receiptMedia.getReceiptStorageStats).mockResolvedValue({
      fileCount: 1,
      totalBytes: 81_920,
    });
    vi.mocked(receiptMedia.openExternalLink).mockResolvedValue(undefined);
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    clearBackHandlers();
    cleanup();
    await useAppStore.getState().closeAppDb();
  });

  describe('deepseekReceiptService', () => {
    it('sends Authorization Bearer header on connection test and model list sync', async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ choices: [{ message: { content: 'OK' } }] }),
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              data: [{ id: 'deepseek-flash' }, { id: 'deepseek-v4-pro' }],
            }),
        } as unknown as Response);

      const testRes = await testDeepSeekConnection(
        'sk-test-deepseek-123',
        'deepseek-flash',
        mockFetch as unknown as typeof fetch
      );
      expect(testRes.ok).toBe(true);
      expect(testRes.latencyMs).toBeGreaterThanOrEqual(1);

      const [testUrl, testInit] = mockFetch.mock.calls[0];
      expect(testUrl).toBe('https://api.deepseek.com/chat/completions');
      expect((testInit.headers as Record<string, string>).Authorization).toBe(
        'Bearer sk-test-deepseek-123'
      );

      const synced = await fetchAvailableDeepSeekModels(
        'sk-test-deepseek-123',
        mockFetch as unknown as typeof fetch
      );
      expect(synced.map((m) => m.id)).toEqual(['deepseek-flash', 'deepseek-v4-pro']);
      expect(isDeepSeekVisionModel('deepseek-flash')).toBe(true);
      expect(isDeepSeekVisionModel('deepseek-v4-pro')).toBe(false);

      const [modelsUrl, modelsInit] = mockFetch.mock.calls[1];
      expect(modelsUrl).toBe('https://api.deepseek.com/models');
      expect((modelsInit.headers as Record<string, string>).Authorization).toBe(
        'Bearer sk-test-deepseek-123'
      );
    });

    it('analyzes receipt via OpenAI-compatible image_url + json_object and retries blank response', async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ choices: [{ message: { content: '   ' } }] }),
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      type: 'EXPENSE',
                      amount: 88000,
                      categoryId: 'cat_exp_food',
                      txDate: '2026-12-18',
                      merchant: 'Highlands Coffee',
                      summary: 'Trà sen vàng',
                      confidence: 'high',
                    }),
                  },
                },
              ],
            }),
        } as unknown as Response);

      const result = await analyzeReceiptWithDeepSeek(
        {
          apiKey: 'sk-vision-key',
          model: 'deepseek-flash',
          imageBase64: 'ZmFrZUpwZw==',
          mimeType: 'image/jpeg',
          categories: TEST_CATEGORIES,
          currency: 'VND',
          language: 'vi',
          todayIso: '2026-12-18',
        },
        mockFetch as unknown as typeof fetch
      );

      expect(mockFetch).toHaveBeenCalledTimes(2);
      const firstBody = JSON.parse(mockFetch.mock.calls[0][1].body as string);
      const secondBody = JSON.parse(mockFetch.mock.calls[1][1].body as string);
      expect(firstBody.response_format).toEqual({ type: 'json_object' });
      expect(firstBody.messages[0].content[1].image_url.url).toBe(
        'data:image/jpeg;base64,ZmFrZUpwZw=='
      );
      expect(secondBody.response_format).toBeUndefined();

      expect(result.amount).toBe(88000);
      expect(result.categoryId).toBe('cat_exp_food');
      expect(result.note).toBe('Highlands Coffee - Trà sen vàng');
    });

    it('maps HTTP 402 insufficient balance and HTTP 400 non-vision model errors accurately', async () => {
      const balanceFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 402,
        text: async () => '{"error":{"message":"Insufficient Balance"}}',
      } as unknown as Response);

      await expect(
        analyzeReceiptWithDeepSeek(
          {
            apiKey: 'sk-empty-balance',
            model: 'deepseek-flash',
            imageBase64: 'ZmFrZQ==',
            mimeType: 'image/jpeg',
            categories: TEST_CATEGORIES,
            currency: 'VND',
            language: 'vi',
            todayIso: '2026-12-18',
          },
          balanceFetch as unknown as typeof fetch
        )
      ).rejects.toMatchObject({ code: 'INSUFFICIENT_BALANCE' });

      const textOnlyFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => '{"error":{"message":"This model does not support image_url input"}}',
      } as unknown as Response);

      await expect(
        analyzeReceiptWithDeepSeek(
          {
            apiKey: 'sk-ok',
            model: 'deepseek-v4-pro',
            imageBase64: 'ZmFrZQ==',
            mimeType: 'image/jpeg',
            categories: TEST_CATEGORIES,
            currency: 'VND',
            language: 'vi',
            todayIso: '2026-12-18',
          },
          textOnlyFetch as unknown as typeof fetch
        )
      ).rejects.toMatchObject({ code: 'VISION_UNSUPPORTED' });
    });

    it('respects crossProviderFallback=false by default and switches providers only when enabled', async () => {
      const baseConfig = receiptMedia.saveGeminiAiConfig({
        activeProvider: 'gemini',
        apiKey: 'AIzaPrimaryKey',
        model: 'gemini-3.5-flash-lite',
        autoFallback: false,
        crossProviderFallback: false,
        deepseekApiKey: 'sk-backup-key',
        deepseekModel: 'deepseek-flash',
      });

      const quotaFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        text: async () => 'RESOURCE_EXHAUSTED',
      } as unknown as Response);

      await expect(
        analyzeReceiptWithProvider(
          {
            config: baseConfig,
            imageBase64: 'ZmFrZQ==',
            mimeType: 'image/jpeg',
            categories: TEST_CATEGORIES,
            currency: 'VND',
            language: 'vi',
            todayIso: '2026-12-18',
          },
          quotaFetch as unknown as typeof fetch
        )
      ).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
      expect(quotaFetch).toHaveBeenCalledTimes(1);

      const crossEnabledConfig = receiptMedia.saveGeminiAiConfig({
        crossProviderFallback: true,
      });

      const fallbackFetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 429,
          text: async () => 'RESOURCE_EXHAUSTED',
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      type: 'EXPENSE',
                      amount: 120000,
                      categoryId: 'cat_exp_food',
                      txDate: '2026-12-18',
                      merchant: 'Lotteria',
                      summary: 'Gà rán',
                      confidence: 'high',
                    }),
                  },
                },
              ],
            }),
        } as unknown as Response);

      const res = await analyzeReceiptWithProvider(
        {
          config: crossEnabledConfig,
          imageBase64: 'ZmFrZQ==',
          mimeType: 'image/jpeg',
          categories: TEST_CATEGORIES,
          currency: 'VND',
          language: 'vi',
          todayIso: '2026-12-18',
        },
        fallbackFetch as unknown as typeof fetch
      );

      expect(res.usedProvider).toBe('deepseek');
      expect(res.switchedFromProvider).toBe('gemini');
      expect(res.usedModel).toBe('deepseek-flash');
      expect(res.amount).toBe(120000);
    });
  });

  describe('Config Persistence, Backup Isolation & UI Integration', () => {
    it('isolates Gemini and DeepSeek keys locally and excludes both from SQLite backups', async () => {
      receiptMedia.saveGeminiAiConfig({
        apiKey: 'AIzaKeepSecret',
        deepseekApiKey: 'sk-keep-secret-999',
        activeProvider: 'deepseek',
      });

      const loaded = receiptMedia.loadGeminiAiConfig();
      expect(loaded.apiKey).toBe('AIzaKeepSecret');
      expect(loaded.deepseekApiKey).toBe('sk-keep-secret-999');
      expect(loaded.activeProvider).toBe('deepseek');
      expect(loaded.crossProviderFallback).toBe(false);

      const db = await createAppDatabase({ inMemory: true });
      const backup = new BackupService(db.driver);
      const exported = await backup.exportBackupJson();
      expect(exported).not.toContain('AIzaKeepSecret');
      expect(exported).not.toContain('sk-keep-secret-999');
      await db.close();
    });

    it('renders concise title, switches to DeepSeek tab in Settings, saves/tests key, and configures models', async () => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ choices: [{ message: { content: 'OK' } }] }),
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              data: [{ id: 'deepseek-flash' }, { id: 'deepseek-v4-pro' }],
            }),
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              data: [{ id: 'deepseek-flash' }, { id: 'deepseek-v4-pro' }],
            }),
        } as unknown as Response);

      render(<GeminiSettingsCard />);
      expect(screen.getByText('AI Quét Hóa Đơn')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('ai-provider-tab-deepseek'));
      expect(receiptMedia.loadGeminiAiConfig().activeProvider).toBe('deepseek');

      fireEvent.click(screen.getByTestId('open-gemini-guide-btn'));
      expect(screen.getByTestId('gemini-guide-modal')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('open-ai-studio-btn'));
      expect(receiptMedia.openExternalLink).toHaveBeenCalledWith(DEEPSEEK_PLATFORM_URL);

      fireEvent.change(screen.getByTestId('guide-gemini-key-input'), {
        target: { value: 'sk-guide-deepseek-777' },
      });
      fireEvent.click(screen.getByTestId('guide-save-key-btn'));
      expect(receiptMedia.loadGeminiAiConfig().deepseekApiKey).toBe('sk-guide-deepseek-777');

      fireEvent.click(screen.getByTestId('settings-gemini-test-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('settings-gemini-status')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('gemini-model-picker-trigger'));
      expect(screen.getByTestId('deepseek-model-opt-deepseek-flash')).toBeInTheDocument();
      expect(screen.getByTestId('deepseek-model-opt-deepseek-v4-pro')).toBeInTheDocument();

      const crossToggle = screen.getByTestId('ai-cross-provider-fallback-toggle');
      expect(crossToggle).toHaveAttribute('aria-checked', 'false');
      fireEvent.click(crossToggle);
      expect(receiptMedia.loadGeminiAiConfig().crossProviderFallback).toBe(true);

      fireEvent.click(screen.getByTestId('gemini-sync-models-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('gemini-sync-status')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('deepseek-model-opt-deepseek-flash'));
      expect(receiptMedia.loadGeminiAiConfig().deepseekModel).toBe('deepseek-flash');

      fetchSpy.mockRestore();
    });

    it('lets user switch AI provider inside QuickAddSheet and scan receipt with DeepSeek', async () => {
      receiptMedia.saveGeminiAiConfig({
        activeProvider: 'gemini',
        apiKey: 'AIzaGemini123',
        deepseekApiKey: 'sk-quickadd-ds-123',
        deepseekModel: 'deepseek-flash',
      });

      vi.mocked(receiptMedia.pickReceiptFromGallery).mockResolvedValue({
        cancelled: false,
        uri: 'content://gallery/ds-receipt',
        source: 'GALLERY',
        sizeBytes: 0,
        mimeType: 'image/jpeg',
        base64: 'ZmFrZUpwZw==',
      });

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    type: 'EXPENSE',
                    amount: 75000,
                    categoryId: 'cat_exp_food',
                    txDate: '2026-12-18',
                    merchant: 'Phở Bò',
                    summary: 'Ăn trưa',
                    confidence: 'high',
                  }),
                },
              },
            ],
          }),
      } as unknown as Response);

      act(() => {
        useAppStore.getState().openQuickAdd(null, '2026-12-18');
      });
      render(<QuickAddSheet />);

      fireEvent.click(screen.getByTestId('quickadd-ai-provider-btn'));
      fireEvent.click(screen.getByTestId('picker-provider-tab-deepseek'));
      fireEvent.click(screen.getByTestId('deepseek-model-opt-deepseek-flash'));
      expect(receiptMedia.loadGeminiAiConfig().activeProvider).toBe('deepseek');

      fireEvent.click(screen.getByTestId('receipt-gallery-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('receipt-ai-banner')).toBeInTheDocument();
      });

      expect(fetchSpy).toHaveBeenCalledWith(
        'https://api.deepseek.com/chat/completions',
        expect.anything()
      );
      expect(screen.getByDisplayValue('Phở Bò - Ăn trưa')).toBeInTheDocument();
      expect(screen.getByText('75.000')).toBeInTheDocument();
      fetchSpy.mockRestore();
    });
  });
});
