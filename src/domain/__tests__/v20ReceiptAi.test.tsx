// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HistoryScreen } from '../../components/history/HistoryScreen';
import { QuickAddSheet } from '../../components/quick-add/QuickAddSheet';
import { GeminiSettingsCard } from '../../components/settings/GeminiSettingsCard';
import { LATEST_SCHEMA_VERSION } from '../../db/migrations';
import { DEFAULT_CATEGORIES } from '../../db/seed';
import { createAppDatabase } from '../../db/database';
import { BackupService, BACKUP_SCHEMA_VERSION } from '../backupService';
import { CompanyProgressionService } from '../companyProgressionService';
import {
  analyzeReceiptWithAutoFallback,
  analyzeReceiptWithGemini,
  buildFallbackModelChain,
  fetchAvailableGeminiModels,
  GEMINI_MODEL_OPTIONS,
  GeminiReceiptError,
  getThinkingConfigForModel,
  resolveLiveModelId,
  testGeminiConnection,
} from '../geminiReceiptService';
import { LedgerService } from '../ledgerService';
import type { Category } from '../types';
import { useAppStore } from '../../store/useAppStore';
import { clearBackHandlers } from '../../utils/backNavigation';
import * as receiptMedia from '../../utils/receiptMedia';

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
    getReceiptStorageStats: vi.fn().mockResolvedValue({ fileCount: 2, totalBytes: 163_840 }),
    cleanupOrphanReceiptFiles: vi.fn().mockResolvedValue({ deletedCount: 1, freedBytes: 81_920 }),
    openExternalLink: vi.fn().mockResolvedValue(undefined),
    openAndroidAppSettings: vi.fn().mockResolvedValue(undefined),
  };
});

const TEST_CATEGORIES: Category[] = [
  ...DEFAULT_CATEGORIES.map((c) => ({
    ...c,
    type: c.type as Category['type'],
    isDefault: true,
    isArchived: false,
  })),
  {
    id: 'cat_exp_coffee',
    name: 'Cà phê đặc sản',
    type: 'EXPENSE',
    icon: 'coffee',
    color: '#92400E',
    isDefault: false,
    sortOrder: 99,
    isArchived: false,
  },
];

describe('v2.0 Receipt AI Vision (Gemini BYOK) & Smart Receipt Storage', () => {
  beforeEach(async () => {
    clearBackHandlers();
    localStorage.clear();
    vi.clearAllMocks();
    vi.mocked(receiptMedia.getReceiptStorageStats).mockResolvedValue({
      fileCount: 2,
      totalBytes: 163_840,
    });
    vi.mocked(receiptMedia.cleanupOrphanReceiptFiles).mockResolvedValue({
      deletedCount: 1,
      freedBytes: 81_920,
    });
    vi.mocked(receiptMedia.deleteReceiptFile).mockResolvedValue(true);
    vi.mocked(receiptMedia.openExternalLink).mockResolvedValue(undefined);
    vi.mocked(receiptMedia.openAndroidAppSettings).mockResolvedValue(undefined);
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    clearBackHandlers();
    cleanup();
    await useAppStore.getState().closeAppDb();
  });

  describe('geminiReceiptService', () => {
    it('tests connection successfully and sends x-goog-api-key header', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({}),
      } as unknown as Response);

      const res = await testGeminiConnection(
        'AIzaSyTestKey123',
        'gemini-2.5-flash',
        mockFetch as unknown as typeof fetch
      );

      expect(res.ok).toBe(true);
      expect(res.latencyMs).toBeGreaterThanOrEqual(1);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0];
      expect(url).toContain('gemini-2.5-flash:generateContent');
      expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('AIzaSyTestKey123');
    });

    it('exposes all 7 Free Tier models, syncs live models, and resolves -preview suffixes cleanly', async () => {
      expect(GEMINI_MODEL_OPTIONS.map((m) => m.id)).toEqual([
        'gemini-3.5-flash-lite',
        'gemini-4-hydrogen',
        'gemini-3.8-flash',
        'gemini-3.6-flash',
        'gemini-3.1-flash-lite',
        'gemini-3-flash',
        'gemini-2.5-flash-lite',
      ]);

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          models: [
            {
              name: 'models/gemini-3.5-flash-lite-preview',
              displayName: 'Gemini 3.5 Flash Lite Preview',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-4-hydrogen',
              displayName: 'Gemini 4 Hydrogen',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/text-embedding-004',
              displayName: 'Embedding',
              supportedGenerationMethods: ['embedContent'],
            },
            {
              name: 'models/imagen-3.0-generate',
              displayName: 'Imagen 3',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
      } as unknown as Response);

      const synced = await fetchAvailableGeminiModels(
        'AIzaSyncKey',
        mockFetch as unknown as typeof fetch
      );
      expect(synced.map((m) => m.id)).toEqual([
        'gemini-3.5-flash-lite-preview',
        'gemini-4-hydrogen',
      ]);
      expect(resolveLiveModelId('gemini-3.5-flash-lite', synced)).toBe(
        'gemini-3.5-flash-lite-preview'
      );
      expect(resolveLiveModelId('gemini-4-hydrogen', synced)).toBe('gemini-4-hydrogen');
    });

    it('auto-switches across models on 429/404/503, skips cooled-down models, and halts on auth or network error', async () => {
      const quotaAndOverloadFetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 429,
          text: async () => 'RESOURCE_EXHAUSTED',
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: false,
          status: 404,
          text: async () => 'Model not found',
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          text: async () => 'UNAVAILABLE',
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        type: 'EXPENSE',
                        amount: 45000,
                        categoryId: 'cat_exp_food',
                        txDate: '2026-12-08',
                        merchant: 'Cơm Tấm',
                        summary: 'Cơm sườn',
                        confidence: 'high',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        } as unknown as Response);

      const cooldownCalls: string[] = [];
      const switchedPairs: Array<[string, string]> = [];

      const res = await analyzeReceiptWithAutoFallback(
        {
          apiKey: 'AIzaFallbackKey',
          model: 'gemini-3.5-flash-lite',
          imageBase64: 'ZmFrZQ==',
          mimeType: 'image/webp',
          categories: TEST_CATEGORIES,
          currency: 'VND',
          language: 'vi',
          todayIso: '2026-12-08',
          autoFallback: true,
          onModelCooldown: (id) => cooldownCalls.push(id),
          onModelSwitch: (from, to) => switchedPairs.push([from, to]),
        },
        quotaAndOverloadFetch as unknown as typeof fetch
      );

      expect(quotaAndOverloadFetch).toHaveBeenCalledTimes(4);
      expect(cooldownCalls).toEqual([
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemini-2.5-flash-lite',
      ]);
      expect(switchedPairs).toEqual([
        ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
        ['gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'],
        ['gemini-2.5-flash-lite', 'gemini-3.8-flash'],
      ]);
      expect(res.usedModel).toBe('gemini-3.8-flash');
      expect(res.switchedFromModel).toBe('gemini-3.5-flash-lite');
      expect(res.amount).toBe(45000);

      // Cooldown chain skips already-exhausted models on next request
      const futureExp = Date.now() + 60_000;
      const chain = buildFallbackModelChain('gemini-3.5-flash-lite', [], {
        'gemini-3.5-flash-lite': futureExp,
        'gemini-3.1-flash-lite': futureExp,
      });
      expect(chain[0]).toBe('gemini-2.5-flash-lite');

      // Stops immediately without trying fallback on INVALID_KEY
      const badKeyFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        text: async () => 'PERMISSION_DENIED',
      } as unknown as Response);

      await expect(
        analyzeReceiptWithAutoFallback(
          {
            apiKey: 'badKey',
            model: 'gemini-3.5-flash-lite',
            imageBase64: 'ZmFrZQ==',
            mimeType: 'image/webp',
            categories: TEST_CATEGORIES,
            currency: 'VND',
            language: 'vi',
            todayIso: '2026-12-08',
            autoFallback: true,
          },
          badKeyFetch as unknown as typeof fetch
        )
      ).rejects.toMatchObject({ code: 'INVALID_KEY' });
      expect(badKeyFetch).toHaveBeenCalledTimes(1);

      // Stops immediately on NETWORK_ERROR
      const netErrFetch = vi.fn().mockRejectedValue(new TypeError('Offline'));
      await expect(
        analyzeReceiptWithAutoFallback(
          {
            apiKey: 'okKey',
            model: 'gemini-3.5-flash-lite',
            imageBase64: 'ZmFrZQ==',
            mimeType: 'image/webp',
            categories: TEST_CATEGORIES,
            currency: 'VND',
            language: 'vi',
            todayIso: '2026-12-08',
            autoFallback: true,
          },
          netErrFetch as unknown as typeof fetch
        )
      ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
      expect(netErrFetch).toHaveBeenCalledTimes(1);
    });

    it('builds model-aware thinkingConfig and self-heals on HTTP 400 thinking mismatch', async () => {
      expect(getThinkingConfigForModel('gemini-4-hydrogen')).toEqual({ thinkingLevel: 'LOW' });
      expect(getThinkingConfigForModel('gemini-3.5-flash-lite')).toEqual({
        thinkingLevel: 'MINIMAL',
      });
      expect(getThinkingConfigForModel('gemini-2.5-flash-lite')).toEqual({ thinkingBudget: 0 });
      expect(getThinkingConfigForModel('custom-model-x')).toBeUndefined();

      const selfHealFetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 400,
          text: async () => '{"error":{"message":"Unknown field thinkingLevel in thinkingConfig"}}',
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          type: 'EXPENSE',
                          amount: 32000,
                          categoryId: 'cat_exp_food',
                          txDate: '2026-12-08',
                          merchant: 'Bánh mì',
                          summary: 'Ăn sáng',
                          confidence: 'high',
                        }),
                      },
                    ],
                  },
                },
              ],
            }),
        } as unknown as Response);

      const res = await analyzeReceiptWithGemini(
        {
          apiKey: 'AIzaTestHeal',
          model: 'gemini-3.5-flash-lite',
          imageBase64: 'ZmFrZQ==',
          mimeType: 'image/jpeg',
          categories: TEST_CATEGORIES,
          currency: 'VND',
          language: 'vi',
          todayIso: '2026-12-08',
        },
        selfHealFetch as unknown as typeof fetch
      );

      expect(selfHealFetch).toHaveBeenCalledTimes(2);
      const firstBody = JSON.parse(selfHealFetch.mock.calls[0][1].body as string);
      const secondBody = JSON.parse(selfHealFetch.mock.calls[1][1].body as string);
      expect(firstBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'MINIMAL' });
      expect(secondBody.generationConfig.thinkingConfig).toBeUndefined();
      expect(res.amount).toBe(32000);
      expect(res.aiMs).toBeGreaterThanOrEqual(1);
    });

    it('maps invalid key, quota exceeded, model unavailable, and network failures accurately', async () => {
      await expect(testGeminiConnection('   ', 'gemini-2.5-flash')).rejects.toMatchObject({
        code: 'MISSING_KEY',
      });

      const invalidFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => '{"error":{"status":"INVALID_ARGUMENT","message":"API key not valid"}}',
      } as unknown as Response);
      await expect(
        testGeminiConnection('bad', 'gemini-2.5-flash', invalidFetch as unknown as typeof fetch)
      ).rejects.toMatchObject({ code: 'INVALID_KEY' });

      const quotaFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        text: async () => 'RESOURCE_EXHAUSTED',
      } as unknown as Response);
      await expect(
        testGeminiConnection('ok', 'gemini-2.5-flash', quotaFetch as unknown as typeof fetch)
      ).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });

      const modelFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        text: async () => 'Not found',
      } as unknown as Response);
      await expect(
        testGeminiConnection('ok', 'gemini-2.5-flash-lite', modelFetch as unknown as typeof fetch)
      ).rejects.toMatchObject({ code: 'MODEL_UNAVAILABLE' });

      const netFetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
      await expect(
        testGeminiConnection('ok', 'gemini-2.5-flash', netFetch as unknown as typeof fetch)
      ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    });

    it('parses fenced Gemini JSON response, matches custom category, and validates fallback fields', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: [
                      '```json',
                      JSON.stringify({
                        type: 'EXPENSE',
                        amount: 65000.4,
                        categoryId: 'cat_exp_coffee',
                        txDate: '2026-12-08',
                        merchant: 'Highlands Coffee',
                        summary: 'Phin sữa đá',
                        confidence: 'high',
                      }),
                      '```',
                    ].join('\n'),
                  },
                ],
              },
            },
          ],
        }),
      } as unknown as Response);

      const result = await analyzeReceiptWithGemini(
        {
          apiKey: 'AIzaTest',
          model: 'gemini-2.5-flash',
          imageBase64: 'ZmFrZQ==',
          mimeType: 'image/webp',
          categories: TEST_CATEGORIES,
          currency: 'VND',
          language: 'vi',
          todayIso: '2026-12-08',
        },
        mockFetch as unknown as typeof fetch
      );

      expect(result).toEqual({
        type: 'EXPENSE',
        amount: 65000,
        categoryId: 'cat_exp_coffee',
        txDate: '2026-12-08',
        merchant: 'Highlands Coffee',
        summary: 'Phin sữa đá',
        note: 'Highlands Coffee - Phin sữa đá',
        confidence: 'high',
        aiMs: expect.any(Number),
      });
    });

    it('falls back gracefully for mismatched category or bad date on INCOME transfer screenshot', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      type: 'INCOME',
                      amount: '1,250,000',
                      categoryId: 'cat_exp_food', // mismatched type!
                      txDate: 'not-a-date',
                      merchant: 'Vietcombank',
                      summary: 'Nhận chuyển khoản',
                      confidence: 'medium',
                    }),
                  },
                ],
              },
            },
          ],
        }),
      } as unknown as Response);

      const result = await analyzeReceiptWithGemini(
        {
          apiKey: 'AIzaTest',
          model: 'gemini-2.5-flash-lite',
          imageBase64: 'ZmFrZQ==',
          mimeType: 'image/jpeg',
          categories: TEST_CATEGORIES,
          currency: 'VND',
          language: 'vi',
          todayIso: '2026-12-08',
        },
        mockFetch as unknown as typeof fetch
      );

      expect(result.type).toBe('INCOME');
      expect(result.amount).toBe(1250000);
      expect(result.categoryId).toBeNull();
      expect(result.txDate).toBe('2026-12-08');
      expect(result.note).toBe('Vietcombank - Nhận chuyển khoản');
    });
  });

  describe('Database v4, Ledger & Backup Isolation', () => {
    it('migrates to schema v4 and persists camera/gallery receipt attachments without exporting API keys', async () => {
      expect(LATEST_SCHEMA_VERSION).toBe(4);
      expect(BACKUP_SCHEMA_VERSION).toBe(4);

      const db = await createAppDatabase({ inMemory: true });
      const progression = new CompanyProgressionService(db.driver);
      const ledger = new LedgerService(db.driver, progression);
      const backup = new BackupService(db.driver);

      receiptMedia.saveGeminiAiConfig({ apiKey: 'AIzaSecretShouldNeverExport' });

      const camTx = await ledger.createTransaction({
        type: 'EXPENSE',
        amount: 85_000,
        categoryId: 'cat_exp_food',
        accountId: 'acc_cash',
        txDate: '2026-12-08',
        note: 'Bún bò',
        receiptUri: 'receipts/rcpt_cam1.webp',
        receiptSource: 'CAMERA',
      });
      expect(camTx.receiptUri).toBe('receipts/rcpt_cam1.webp');
      expect(camTx.receiptSource).toBe('CAMERA');

      const galTx = await ledger.createTransaction({
        type: 'EXPENSE',
        amount: 120_000,
        categoryId: 'cat_exp_shopping',
        accountId: 'acc_bank',
        txDate: '2026-12-08',
        note: 'WinMart',
        receiptUri: 'content://com.android.providers.media.documents/document/image%3A42',
        receiptSource: 'GALLERY',
      });
      expect(galTx.receiptSource).toBe('GALLERY');

      const activeCam = await ledger.listActiveCameraReceiptUris();
      expect(activeCam).toEqual(['receipts/rcpt_cam1.webp']);

      const exported = await backup.exportBackupJson();
      expect(exported).not.toContain('AIzaSecretShouldNeverExport');
      const parsed = JSON.parse(exported);
      expect(parsed.schemaVersion).toBe(4);
      expect(parsed.transactions.find((x: { id: string }) => x.id === camTx.id).receipt_uri).toBe(
        'receipts/rcpt_cam1.webp'
      );

      // Restore backup into clean DB and verify receipt fields round-trip
      const db2 = await createAppDatabase({ inMemory: true });
      const backup2 = new BackupService(db2.driver);
      const ledger2 = new LedgerService(db2.driver, new CompanyProgressionService(db2.driver));
      await backup2.restoreBackupJson(exported);
      const restoredCam = await ledger2.getTransactionById(camTx.id);
      const restoredGal = await ledger2.getTransactionById(galTx.id);
      expect(restoredCam?.receiptUri).toBe('receipts/rcpt_cam1.webp');
      expect(restoredCam?.receiptSource).toBe('CAMERA');
      expect(restoredGal?.receiptSource).toBe('GALLERY');

      await db.close();
      await db2.close();
    });
  });

  describe('UI Integration: Settings Guide, QuickAdd Scan & History Lightbox', () => {
    it('renders GeminiSettingsCard with step-by-step guide, saves key, and runs connection test', async () => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({}),
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            models: [
              {
                name: 'models/gemini-3.5-flash-lite',
                displayName: 'Gemini 3.5 Flash Lite',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-4-hydrogen',
                displayName: 'Gemini 4 Hydrogen',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
        } as unknown as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            models: [
              {
                name: 'models/gemini-3.5-flash-lite',
                displayName: 'Gemini 3.5 Flash Lite',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-4-hydrogen',
                displayName: 'Gemini 4 Hydrogen',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
        } as unknown as Response);

      render(<GeminiSettingsCard />);
      expect(screen.getByTestId('gemini-settings-card')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('open-gemini-guide-btn'));
      expect(screen.getByTestId('gemini-guide-modal')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('open-ai-studio-btn'));
      expect(receiptMedia.openExternalLink).toHaveBeenCalledWith(
        'https://aistudio.google.com/apikey'
      );

      fireEvent.change(screen.getByTestId('guide-gemini-key-input'), {
        target: { value: 'AIzaGuideTest123' },
      });
      fireEvent.click(screen.getByTestId('guide-save-key-btn'));

      expect(receiptMedia.loadGeminiAiConfig().apiKey).toBe('AIzaGuideTest123');

      fireEvent.click(screen.getByTestId('settings-gemini-test-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('settings-gemini-status')).toBeInTheDocument();
      });
      expect(fetchSpy).toHaveBeenCalled();

      // Open 7-model picker modal, sync models, toggle auto-fallback, pick Gemini 4 Hydrogen
      fireEvent.click(screen.getByTestId('gemini-model-picker-trigger'));
      expect(screen.getByTestId('gemini-model-picker-modal')).toBeInTheDocument();
      for (const opt of GEMINI_MODEL_OPTIONS) {
        expect(screen.getByTestId(`gemini-model-opt-${opt.id}`)).toBeInTheDocument();
      }

      fireEvent.click(screen.getByTestId('gemini-sync-models-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('gemini-sync-status')).toBeInTheDocument();
      });

      const autoToggle = screen.getByTestId('gemini-auto-fallback-toggle');
      expect(autoToggle).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(autoToggle);
      expect(receiptMedia.loadGeminiAiConfig().autoFallback).toBe(false);
      fireEvent.click(autoToggle);
      expect(receiptMedia.loadGeminiAiConfig().autoFallback).toBe(true);

      fireEvent.click(screen.getByTestId('gemini-model-opt-gemini-4-hydrogen'));
      expect(receiptMedia.loadGeminiAiConfig().model).toBe('gemini-4-hydrogen');
      expect(screen.queryByTestId('gemini-model-picker-modal')).not.toBeInTheDocument();

      fetchSpy.mockRestore();
    });

    it('guides user on QuickAdd camera scan without key, then scans & auto-fills once key is saved', async () => {
      vi.mocked(receiptMedia.captureReceiptPhoto).mockResolvedValue({
        cancelled: false,
        uri: 'receipts/rcpt_test.webp',
        source: 'CAMERA',
        sizeBytes: 74_200,
        mimeType: 'image/webp',
        base64: 'ZmFrZVdlYlA=',
      });

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      type: 'EXPENSE',
                      amount: 55000,
                      categoryId: 'cat_exp_food',
                      txDate: '2026-12-08',
                      merchant: 'Phở Thìn',
                      summary: 'Phở bò tái lăn',
                      confidence: 'high',
                    }),
                  },
                ],
              },
            },
          ],
        }),
      } as unknown as Response);

      useAppStore.getState().openQuickAdd(null, '2026-12-08');
      render(<QuickAddSheet />);

      fireEvent.click(screen.getByTestId('receipt-camera-btn'));

      await waitFor(() => {
        expect(screen.getByTestId('gemini-guide-modal')).toBeInTheDocument();
      });

      fireEvent.change(screen.getByTestId('guide-gemini-key-input'), {
        target: { value: 'AIzaQuickAddKey' },
      });
      fireEvent.click(screen.getByTestId('guide-save-key-btn'));

      await waitFor(() => {
        expect(screen.getByTestId('receipt-ai-banner')).toBeInTheDocument();
      });
      expect(screen.getByTestId('receipt-ai-banner').textContent).not.toMatch(/Ảnh .*s · AI/i);
      expect(screen.getByDisplayValue('Phở Thìn - Phở bò tái lăn')).toBeInTheDocument();
      expect(screen.getByText('55.000')).toBeInTheDocument();
      fetchSpy.mockRestore();
    });

    it('supports Manual Attach mode and offline fallback without calling AI or API key modal', async () => {
      vi.mocked(receiptMedia.pickReceiptFromGallery).mockResolvedValue({
        cancelled: false,
        uri: 'content://gallery/manual-receipt-1',
        source: 'GALLERY',
        sizeBytes: 0,
        mimeType: 'image/jpeg',
        base64: 'ZmFrZUpwZw==',
      });

      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      act(() => {
        useAppStore.getState().openQuickAdd(null, '2026-12-08');
      });
      render(<QuickAddSheet />);

      const modeToggle = screen.getByTestId('receipt-auto-scan-toggle');
      expect(modeToggle).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(modeToggle);
      expect(modeToggle).toHaveAttribute('aria-pressed', 'false');
      expect(receiptMedia.loadGeminiAiConfig().autoScanOnAttach).toBe(false);

      fireEvent.click(screen.getByTestId('receipt-gallery-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('quickadd-receipt-thumb-btn')).toBeInTheDocument();
      });
      expect(screen.queryByTestId('gemini-guide-modal')).not.toBeInTheDocument();
      expect(fetchSpy).not.toHaveBeenCalled();

      // Enter manual amount 45.000 and save
      fireEvent.click(screen.getByRole('button', { name: '4' }));
      fireEvent.click(screen.getByRole('button', { name: '5' }));
      fireEvent.click(screen.getByRole('button', { name: '000' }));
      fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));

      await waitFor(() => {
        expect(useAppStore.getState().quickAddOpen).toBe(false);
      });
      const savedList = useAppStore
        .getState()
        .historyGroups.flatMap((g) => g.items);
      expect(savedList[0]?.amount).toBe(45000);
      expect(savedList[0]?.receiptUri).toBe('content://gallery/manual-receipt-1');
      expect(savedList[0]?.receiptSource).toBe('GALLERY');

      // Test offline fallback when autoScanOnAttach is ON
      receiptMedia.saveGeminiAiConfig({ autoScanOnAttach: true, apiKey: 'AIzaTestOffline' });
      const origOnLine = navigator.onLine;
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      try {
        act(() => {
          useAppStore.getState().openQuickAdd(null, '2026-12-08');
        });
        fireEvent.click(screen.getByTestId('receipt-gallery-btn'));
        await waitFor(() => {
          expect(screen.getByTestId('receipt-ai-banner')).toBeInTheDocument();
        });
        expect(screen.getByTestId('receipt-ai-banner').textContent).toContain('ngoại tuyến');
        expect(fetchSpy).not.toHaveBeenCalled();
      } finally {
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: origOnLine });
        fetchSpy.mockRestore();
      }
    });

    it('renders receipt badge in HistoryScreen and opens Lightbox viewer with missing-gallery notice fallback', async () => {
      vi.mocked(receiptMedia.readReceiptImage).mockResolvedValue({
        missing: true,
      });

      const saved = await useAppStore.getState().saveTransaction({
        type: 'EXPENSE',
        amount: 99_000,
        categoryId: 'cat_exp_food',
        accountId: 'acc_cash',
        txDate: new Date().toISOString().slice(0, 10),
        note: 'Receipt Demo',
        receiptUri: 'content://gallery/deleted-item',
        receiptSource: 'GALLERY',
      });

      render(<HistoryScreen />);
      const badgeBtn = screen.getByTestId(`view-receipt-btn-${saved.id}`);
      expect(badgeBtn).toBeInTheDocument();

      fireEvent.click(badgeBtn);
      await waitFor(() => {
        expect(screen.getByTestId('receipt-lightbox-modal')).toBeInTheDocument();
        expect(screen.getByTestId('receipt-missing-notice')).toBeInTheDocument();
      });

      // Ensure deleting transaction never deletes a GALLERY photo file
      await act(async () => {
        await useAppStore.getState().removeTransaction(saved.id);
      });
      expect(receiptMedia.deleteReceiptFile).not.toHaveBeenCalled();

      // Suppress unused import lint on GeminiReceiptError
      expect(GeminiReceiptError).toBeDefined();
    });
  });
});
