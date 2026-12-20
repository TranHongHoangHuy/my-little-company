// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  computeCameraGlideDurationMs,
  smootherstep,
  startCameraGlide,
  type CameraTargetState,
} from '../../components/office3d/IsometricCameraRig';
import { useAppStore } from '../../store/useAppStore';
import { appendStaffChatEntry, clearStaffChatHistory, loadStaffChatHistory } from '../../utils/staffChatHistory';
import { resolveIsDarkTheme } from '../../utils/themeResolver';
import {
  clearMoodCacheForTests,
  getOrRollStaffMood,
  getStaffPersonality,
  parseExpandedStaffCommand,
} from '../staffAssistantAiService';

describe('v2.4 Staff AI Expansion, Mood Boost, Chat History & Theme', () => {
  beforeEach(async () => {
    clearMoodCacheForTests();
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    cleanup();
    clearStaffChatHistory('default', 'staff_lan');
    await useAppStore.getState().closeAppDb();
  });

  it('supports custom staff name/personality override and coin-based mood boost', async () => {
    const store = useAppStore.getState();
    await store.updateStaffProfile('staff_hung', {
      customName: 'Anh Ba',
      customArchetype: 'CHEERFUL_HOST',
    });

    const updated = useAppStore.getState().staffStats.find((s) => s.staffId === 'staff_hung');
    expect(updated?.name).toBe('Anh Ba');
    expect(getStaffPersonality('staff_hung', updated?.customArchetype).archetype).toBe('CHEERFUL_HOST');

    const coinsBefore = useAppStore.getState().companyState?.coins ?? 0;
    const boosted = await store.boostStaffMoodWithCoins('staff_hung', 15);
    expect(boosted).toBe(true);
    expect(useAppStore.getState().companyState?.coins).toBe(coinsBefore - 15);
    expect(getOrRollStaffMood('staff_hung')).toBe('ENERGETIC');
  });

  it('persists daily chat history per company & staff', () => {
    appendStaffChatEntry('default', 'staff_lan', { role: 'BOSS', text: 'Hôm nay tiêu bao nhiêu?' });
    appendStaffChatEntry('default', 'staff_lan', { role: 'STAFF', text: 'Dạ 120.000đ ạ 📊' });
    const list = loadStaffChatHistory('default', 'staff_lan');
    expect(list).toHaveLength(2);
    expect(list[0].role).toBe('BOSS');
    expect(list[1].text).toContain('120.000');
  });

  it('parses internal transfer, edit-last, delete-last, and receipt lookup commands', async () => {
    const snap = await useAppStore.getState().buildStaffAssistantSnapshot('số dư');

    const transfer = parseExpandedStaffCommand('chuyển 2 triệu từ ngân hàng sang tiền mặt', snap);
    expect(transfer?.kind).toBe('TRANSFER');
    expect(transfer?.transfer?.amount).toBe(2000000);
    expect(transfer?.transfer?.type).toBe('TRANSFER');

    const edit = parseExpandedStaffCommand('sửa khoản vừa ghi thành 45k', snap);
    expect(edit?.kind).toBe('EDIT_LAST');
    expect(edit?.editPatch?.amount).toBe(45000);

    const del = parseExpandedStaffCommand('xóa giao dịch vừa nhập', snap);
    expect(del?.kind).toBe('DELETE_LAST');

    const receipt = parseExpandedStaffCommand('mở hóa đơn mua quần áo tuần trước', snap);
    expect(receipt?.kind).toBe('RECEIPT_SEARCH');
    expect(receipt?.receiptQuery).toContain('quan ao');
  });

  it('resolves ThemeMode accurately', () => {
    expect(resolveIsDarkTheme('DARK', 'DAY', false)).toBe(true);
    expect(resolveIsDarkTheme('LIGHT', 'NIGHT', true)).toBe(false);
    expect(resolveIsDarkTheme('SYSTEM', 'DAY', true)).toBe(true);
    expect(resolveIsDarkTheme('OFFICE_SYNC', 'NIGHT', false)).toBe(true);
    expect(resolveIsDarkTheme('OFFICE_SYNC', 'DAY', true)).toBe(false);
  });

  it('computes smooth S-curve camera glide, adaptive duration, and mid-flight continuation', () => {
    expect(smootherstep(-0.2)).toBe(0);
    expect(smootherstep(0)).toBe(0);
    expect(smootherstep(0.5)).toBeCloseTo(0.5, 5);
    expect(smootherstep(1)).toBe(1);
    expect(smootherstep(1.3)).toBe(1);

    // Gentle start & finish slopes compared with midpoint
    const s01 = smootherstep(0.1);
    const s05 = smootherstep(0.5);
    const s04 = smootherstep(0.4);
    const s09 = smootherstep(0.9);
    expect(s01).toBeLessThan(0.02);
    expect(1 - s09).toBeLessThan(0.02);
    expect(s05 - s04).toBeGreaterThan(s01);

    expect(computeCameraGlideDurationMs(0)).toBe(420);
    expect(computeCameraGlideDurationMs(2)).toBe(464);
    expect(computeCameraGlideDurationMs(12)).toBe(720);

    const target: CameraTargetState = { x: 0, z: 0, zoom: 28, renderX: 1.5, renderZ: -2 };
    // Tiny movement (< 0.08) skips glide
    expect(startCameraGlide(target, 1.52, -2.02, 1000)).toBe(0);
    expect(target.glide).toBeNull();

    // Real jump starts smoothly from actual rendered position (renderX/renderZ)
    const dur = startCameraGlide(target, 5.5, 1, 2000);
    expect(dur).toBe(computeCameraGlideDurationMs(5));
    expect(target.glide).toMatchObject({
      fromX: 1.5,
      fromZ: -2,
      toX: 5.5,
      toZ: 1,
      startMs: 2000,
      durationMs: dur,
    });
  });
});
