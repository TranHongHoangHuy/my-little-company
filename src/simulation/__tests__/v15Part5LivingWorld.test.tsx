// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { CompanyProgressionService } from '../../domain/companyProgressionService';
import { getTodayIsoDate } from '../../domain/formatters';
import { SHOP_CATALOG, ShopService } from '../../domain/shopService';
import { mapTransactionToOfficeJob } from '../../domain/simulationMapper';
import { useAppStore } from '../../store/useAppStore';
import {
  findPathToPoint,
  pathCrossesAnyObstacle,
  pathCrossesAnyWall,
} from '../navigation';
import { buildOfficeTierLayout, chairObstacleId } from '../officeLayout';
import { buildSmartHuddleQuotes, OfficeSimulationWorld } from '../officeWorld';

vi.mock('@react-three/fiber', () => ({
  Canvas: () => <div data-testid="mock-r3f-canvas" />,
  useFrame: () => {},
  useThree: () => ({
    camera: {},
    size: { width: 390, height: 844 },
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

describe('v1.5 Part 5 — Living Company 2.0 (3D Breakthrough)', () => {
  beforeEach(async () => {
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    cleanup();
    await useAppStore.getState().closeAppDb();
  });

  it('provides 20 shop items including Level 5-7 luxury props and keeps A* paths clear across all tiers', async () => {
    expect(SHOP_CATALOG).toHaveLength(20);
    const ids = SHOP_CATALOG.map((i) => i.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'item_vip_red_carpet',
        'item_koi_pond',
        'item_entrepreneur_trophy',
        'item_cyber_neon_treasury',
      ])
    );

    const allEquipped = new Set(ids);
    for (const [level, staffCount] of [
      [1, 5],
      [3, 8],
      [7, 10],
    ] as const) {
      const layout = buildOfficeTierLayout(level, staffCount, allEquipped);
      const destinations = [
        layout.breakFacilities[0].primarySlot,
        layout.breakFacilities[1].primarySlot,
        layout.jobStationSlots.RECEPTION_DESK[0],
        layout.jobStationSlots.ACCOUNTING_DESK[0],
        layout.jobStationSlots.TREASURY_SERVER[0],
        layout.jobStationSlots.VAULT_SHELF[0],
      ];

      for (const ws of layout.workstations) {
        for (const dest of destinations) {
          const path = [ws.seatPos, ...findPathToPoint(ws.seatPos, dest, layout)];
          expect(path.length).toBeGreaterThanOrEqual(2);
          expect(
            pathCrossesAnyObstacle(path, layout.obstacles, 0.05, chairObstacleId(ws.stationId))
          ).toBe(false);
          expect(pathCrossesAnyWall(path, layout.interiorWalls)).toBe(false);
        }
      }
    }

    // Verify Level 7 item purchase works via domain services once Level 7 + coins unlocked
    const { createAppDatabase } = await import('../../db/database');
    const localDb = await createAppDatabase({ inMemory: true });
    try {
      const progression = new CompanyProgressionService(localDb.driver);
      const shop = new ShopService(localDb.driver, progression);
      await expect(shop.purchaseItem('item_cyber_neon_treasury')).rejects.toThrow(/Cấp 7/);

      await progression.grantBonusReward(5_000, 1_500);
      const bought = await shop.purchaseItem('item_cyber_neon_treasury');
      expect(bought.owned).toBe(true);
      expect(bought.equipped).toBe(true);
    } finally {
      await localDb.close();
    }
  });

  it('spawns Visitor NPCs for INCOME (CLIENT) and Debt (PARTNER), walks EXIT -> Reception -> EXIT, and cleans up', () => {
    const incomeJob = mapTransactionToOfficeJob({
      id: 'tx_inc_1',
      type: 'INCOME',
      amount: 3_500_000,
      categoryId: 'cat_inc_salary',
      categoryName: 'Lương',
      categoryIcon: 'briefcase',
      categoryColor: '#10B981',
      accountId: 'acc_bank',
      accountName: 'Ngân hàng',
      accountType: 'BANK',
      toAccountId: null,
      toAccountName: null,
      toAccountType: null,
      txDate: getTodayIsoDate(),
      note: 'Thanh toán hợp đồng',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    expect(incomeJob.visitorKind).toBe('CLIENT');

    const world = new OfficeSimulationWorld(5, 3);
    world.enqueueJob(incomeJob);
    world.enqueueJob({
      ...incomeJob,
      jobId: 'job_partner_1',
      visitorKind: 'PARTNER',
    });
    // Capped at 2 concurrent visitors so corridor stays clear
    world.enqueueJob({
      ...incomeJob,
      jobId: 'job_extra_ignored',
      visitorKind: 'CLIENT',
    });

    expect(world.visitors).toHaveLength(2);
    expect(world.visitors[0].visitorKind).toBe('CLIENT');
    expect(world.visitors[1].visitorKind).toBe('PARTNER');
    expect(world.isAllIdle).toBe(false);

    // Step simulation until both visitors finish Reception greeting & exit cleanly
    for (let i = 0; i < 400; i++) {
      world.step(0.05);
      if (world.visitors.length === 0 && world.activeJobCount === 0) break;
    }
    expect(world.visitors).toHaveLength(0);

    // skipAll clears any active visitors immediately
    world.enqueueJob(incomeJob);
    expect(world.visitors).toHaveLength(1);
    world.skipAll();
    expect(world.visitors).toHaveLength(0);
  });

  it('builds real-data smart huddle quotes, gathers idle staff in 3D, and awards daily huddle bonus in UI', async () => {
    const quotes = buildSmartHuddleQuotes({
      cfoInsight: {
        monthKey: '2026-12',
        remainingDays: 10,
        safeToSpendToday: 250_000,
        discretionaryPoolRemaining: 2_500_000,
        dailyBurnRate: 180_000,
        upcomingRecurringExpense: 0,
        upcomingRecurringIncome: 0,
        projectedMonthEndNet: 4_000_000,
        spikingCategories: [
          {
            categoryId: 'cat_exp_food',
            categoryName: 'Ăn uống',
            currentAmount: 3_000_000,
            prev3MonthAvg: 1_800_000,
            increasePct: 67,
          },
        ],
        advisories: [],
      },
      currentMonthReport: {
        monthKey: '2026-12',
        totalIncome: 15_000_000,
        totalExpense: 6_000_000,
        netSavings: 9_000_000,
        prevMonthExpense: 5_000_000,
        expenseChangePct: 20,
        categoryBreakdown: [],
      },
      debtSummary: {
        totalReceivable: 1_000_000,
        totalPayable: 0,
        activeLendCount: 1,
        activeBorrowCount: 0,
        overdueCount: 1,
      },
      savingGoals: [
        {
          id: 'g1',
          name: 'Quỹ Dự Phòng',
          targetAmount: 10_000_000,
          currentAmount: 7_500_000,
          progressPct: 75,
          remainingAmount: 2_500_000,
          icon: 'piggy',
          color: '#10B981',
          accountId: 'acc_bank',
          accountName: 'Ngân hàng',
          completed: false,
          completedAt: null,
          rewardClaimed: false,
          isArchived: false,
          createdAt: '',
          updatedAt: '',
        },
      ],
    });

    expect(quotes.some((q) => q.includes('Ăn uống tăng +67%'))).toBe(true);
    expect(quotes.some((q) => q.includes('1 khoản nợ quá hạn'))).toBe(true);
    expect(quotes.some((q) => q.includes('tiết kiệm dương'))).toBe(true);
    expect(quotes.some((q) => q.includes('Quỹ Dự Phòng đạt 75%'))).toBe(true);

    const world = new OfficeSimulationWorld(5, 2);
    world.triggerTeamHuddle(quotes);
    expect(world.sparkleBursts.length).toBeGreaterThanOrEqual(1);
    expect(world.agents.some((a) => a.idleMode === 'GO_HUDDLE')).toBe(true);
    expect(world.agents.every((a) => a.chatBubble !== null)).toBe(true);

    // Step until huddle completes and staff return to desks
    for (let i = 0; i < 450; i++) {
      world.step(0.05);
    }
    expect(world.agents.every((a) => a.idleMode === 'AT_DESK')).toBe(true);

    // Render full App and verify streamlined v1.5.1 3D HUD + TopHud Quests link
    await useAppStore.getState().saveTransaction({
      type: 'INCOME',
      amount: 10_220_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: getTodayIsoDate(),
    });

    const beforeXp = useAppStore.getState().companyState?.xp ?? 0;
    const beforeCoins = useAppStore.getState().companyState?.coins ?? 0;

    render(<App />);

    const huddleBtn = await screen.findByRole(
      'button',
      { name: 'Họp giao ban hàng ngày' },
      { timeout: 4000 }
    );

    // Removed clutter buttons must not exist on 3D stage
    expect(screen.queryByRole('button', { name: 'Mở nhiệm vụ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Căn giữa văn phòng' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^1x$|^2x$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Skip/i })).not.toBeInTheDocument();

    // Daily Huddle button works
    fireEvent.click(huddleBtn);
    await waitFor(() => {
      expect(useAppStore.getState().companyState?.xp).toBe(beforeXp + 20);
      expect(useAppStore.getState().companyState?.coins).toBe(beforeCoins + 25);
    });
    expect(screen.getByText(/Họp giao ban: \+20 XP/i)).toBeInTheDocument();

    // Lighting toggle shows mode feedback toast
    fireEvent.click(screen.getByRole('button', { name: 'Đổi ánh sáng ngày đêm' }));
    await waitFor(() => {
      expect(screen.getByText(/Ánh sáng:/i)).toBeInTheDocument();
    });

    // Clean Photo Mode hides TopHud and BottomNav, leaving only "Thoát chụp ảnh"
    expect(screen.getByRole('button', { name: 'Mở ngăn kéo ví nhanh' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm giao dịch' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Chế độ chụp ảnh 3D' }));
    expect(useAppStore.getState().photoMode).toBe(true);
    expect(screen.queryByRole('button', { name: 'Mở ngăn kéo ví nhanh' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thêm giao dịch' })).not.toBeInTheDocument();

    const exitPhotoBtn = screen.getByRole('button', { name: 'Thoát chế độ chụp ảnh' });
    fireEvent.click(exitPhotoBtn);
    expect(useAppStore.getState().photoMode).toBe(false);
    expect(screen.getByRole('button', { name: 'Mở ngăn kéo ví nhanh' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm giao dịch' })).toBeInTheDocument();

    // TopHud orange Level/Coins pill shows reward dot & opens Quests sub-tab directly
    expect(screen.getByLabelText('Có thưởng chờ nhận')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mở nhiệm vụ và cấp độ công ty' }));
    await waitFor(() => {
      expect(useAppStore.getState().activeTab).toBe('SHOP');
      expect(['QUESTS', 'ACHIEVEMENTS']).toContain(useAppStore.getState().shopSubTab);
    });
  });
});
