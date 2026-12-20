// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { SqlJsDriver } from '../../db/drivers/sqlJsDriver';
import { OfficeSimulationWorld } from '../../simulation/officeWorld';
import { useAppStore } from '../../store/useAppStore';
import { getTodayIsoDate } from '../formatters';

vi.mock('@react-three/fiber', () => ({
  Canvas: ({ frameloop = 'always' }: { frameloop?: string }) => (
    <div data-testid="mock-r3f-canvas" data-frameloop={frameloop} />
  ),
  useFrame: () => {},
  useThree: () => ({
    camera: {},
    size: { width: 390, height: 844 },
    gl: { capabilities: { getMaxAnisotropy: () => 4 }, domElement: null },
    scene: {},
    invalidate: () => {},
  }),
}));

vi.mock('../../components/office3d/OfficeRoomsMesh', () => ({
  OfficeRoomsMesh: () => <div data-testid="mock-office-rooms" />,
}));

vi.mock('../../components/office3d/ChibiCharacterMesh', () => ({
  ChibiCharacterMesh: () => <div data-testid="mock-chibi" />,
}));

vi.mock('../../components/office3d/IsometricCameraRig', () => ({
  IsometricCameraRig: () => null,
  startCameraGlide: () => 0,
}));

describe('v1.9 Performance: SQLite Query Budget, Zero-Collapse 3D Stage & Frameloop Control', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    cleanup();
    await useAppStore.getState().closeAppDb();
    vi.restoreAllMocks();
  });

  it('keeps loadAllData() within <= 22 SQLite queries and preserves full derived analytics accuracy', async () => {
    await useAppStore.getState().saveTransaction({
      type: 'INCOME',
      amount: 5_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: getTodayIsoDate(),
      note: 'Lương tháng',
    });
    await useAppStore.getState().saveTransaction({
      type: 'EXPENSE',
      amount: 120_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: getTodayIsoDate(),
      note: 'Cơm trưa',
    });

    const querySpy = vi.spyOn(SqlJsDriver.prototype, 'query');
    querySpy.mockClear();

    await useAppStore.getState().refreshAll();

    expect(querySpy.mock.calls.length).toBeLessThanOrEqual(22);

    const state = useAppStore.getState();
    expect(state.accounts.length).toBeGreaterThanOrEqual(3);
    expect(state.totalSummary.totalAssets).toBe(4_880_000);
    expect(state.totalSummary.digitalBalance).toBe(5_000_000);
    expect(state.totalSummary.cashBalance).toBe(-120_000);
    expect(state.cfoInsight?.monthKey).toBe(getTodayIsoDate().slice(0, 7));
    expect(state.ceoReportCard?.totalIncome).toBe(5_000_000);
    expect(state.ceoReportCard?.totalExpense).toBe(120_000);
    expect(state.quests.some((q) => q.key === 'daily_tx_1' && q.completed)).toBe(true);
    expect(state.achievements.some((a) => a.id === 'ach_first_tx' && a.unlocked)).toBe(true);
    expect(state.officeModifiers.effectiveMaxStaff).toBeGreaterThanOrEqual(5);
  });

  it('skips redundant loadAllData() refreshes on repeat visits to REPORTS in the same month', async () => {
    // First visit rewards monthly view once and refreshes
    await useAppStore.getState().setActiveTab('REPORTS');
    await useAppStore.getState().setActiveTab('OFFICE');

    const querySpy = vi.spyOn(SqlJsDriver.prototype, 'query');
    querySpy.mockClear();

    // Repeat visit in same month awards 0 XP/Coins -> 0 refresh queries
    await useAppStore.getState().setActiveTab('REPORTS');
    expect(querySpy).toHaveBeenCalledTimes(0);
  });

  it('keeps 3D stage non-collapsed with frameloop="never" off-tab and avoids rebuilding layout on normal transactions', async () => {
    const setModifiersSpy = vi.spyOn(OfficeSimulationWorld.prototype, 'setModifiers');

    render(<App />);

    const canvas = await screen.findByTestId('mock-r3f-canvas', {}, { timeout: 4000 });
    const stage = screen.getByTestId('office-3d-stage');

    expect(stage).toHaveClass('visible');
    expect(stage).not.toHaveClass('hidden');
    expect(canvas).toHaveAttribute('data-frameloop', 'demand');

    await waitFor(() => {
      expect(setModifiersSpy).toHaveBeenCalledTimes(1);
    });
    const initialModifierCalls = setModifiersSpy.mock.calls.length;

    // Switch to SETTINGS -> stage stays mounted without display:none and freezes frameloop
    await act(async () => {
      await useAppStore.getState().setActiveTab('SETTINGS');
    });
    expect(stage).toHaveClass('invisible');
    expect(stage).not.toHaveClass('hidden');
    expect(canvas).toHaveAttribute('data-frameloop', 'never');

    // Open QuickAdd and record normal expense -> no layout rebuild triggered
    act(() => {
      useAppStore.getState().openQuickAdd(null);
    });
    expect(canvas).toHaveAttribute('data-frameloop', 'never');

    await act(async () => {
      await useAppStore.getState().saveTransaction({
        type: 'EXPENSE',
        amount: 50_000,
        categoryId: 'cat_exp_food',
        accountId: 'acc_cash',
        txDate: getTodayIsoDate(),
        note: 'Cà phê sáng',
      });
    });

    expect(useAppStore.getState().totalSummary.cashBalance).toBe(-50_000);
    expect(setModifiersSpy.mock.calls.length).toBe(initialModifierCalls);

    // Switch back to OFFICE -> resumes immediately without 0x0 remount
    await act(async () => {
      await useAppStore.getState().setActiveTab('OFFICE');
    });
    expect(stage).toHaveClass('visible');
    expect(canvas).toHaveAttribute('data-frameloop', 'demand');
  });
});
