import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppDatabase, type AppDatabase } from '../../db/database';
import { setActiveLocale } from '../../i18n';
import { sampleCharacterPose } from '../../simulation/animator';
import { BOSS_CAMERA_YAW, OfficeSimulationWorld } from '../../simulation/officeWorld';
import { createAppStore } from '../../store/useAppStore';
import type { GeminiAiConfig } from '../../utils/receiptMedia';
import { AccountService } from '../accountService';
import { BudgetService } from '../budgetService';
import { CategoryService } from '../categoryService';
import { CompanyProgressionService } from '../companyProgressionService';
import { DebtService } from '../debtService';
import { getTodayIsoDate } from '../formatters';
import { LedgerService } from '../ledgerService';
import { RecurringService } from '../recurringService';
import { SavingGoalService } from '../savingGoalService';
import {
  askStaffAssistantAi,
  buildInstantDismissalReply,
  classifyMessageRouting,
  clearMoodCacheForTests,
  isPureDismissalMessage,
  rollStaffMood,
  shouldAllowPlayfulRefusal,
} from '../staffAssistantAiService';
import {
  analyzeQuestionScope,
  parseVietnameseMoneyToken,
  StaffAssistantDataService,
  suggestInvestigationRooms,
} from '../staffAssistantDataService';
import { StaffStatsService } from '../staffStatsService';

const EMOJI_RE = /\p{Extended_Pictographic}/u;

const BASE_AI_CONFIG: GeminiAiConfig = {
  activeProvider: 'gemini',
  crossProviderFallback: false,
  apiKey: 'test-gemini-key',
  model: 'gemini-3.5-flash-lite',
  compressionMode: 'compact',
  autoFallback: false,
  autoScanOnAttach: true,
  syncedModels: [],
  modelCooldowns: {},
  deepseekApiKey: 'test-deepseek-key',
  deepseekModel: 'deepseek-v4-pro',
  deepseekSyncedModels: [],
  deepseekModelCooldowns: {},
};

function makeMockFetch(body: unknown, ok = true, status = 200): typeof fetch {
  return vi.fn(async () => ({
    ok,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
  })) as unknown as typeof fetch;
}

describe('v2.3 AI Staff Assistant Suite', () => {
  const openDbs: AppDatabase[] = [];
  const openStores: Array<ReturnType<typeof createAppStore>> = [];

  afterEach(async () => {
    clearMoodCacheForTests();
    setActiveLocale('vi', 'VND');
    for (const s of openStores.splice(0)) {
      await s.getState().closeAppDb();
    }
    for (const d of openDbs.splice(0)) {
      await d.close();
    }
  });

  it('parses Vietnamese money shorthand and question scopes accurately', () => {
    expect(parseVietnameseMoneyToken('139K')).toBe(139_000);
    expect(parseVietnameseMoneyToken('139 cành')).toBe(139_000);
    expect(parseVietnameseMoneyToken('1tr5')).toBe(1_500_000);
    expect(parseVietnameseMoneyToken('1.5 triệu')).toBe(1_500_000);
    expect(parseVietnameseMoneyToken('500 nghìn')).toBe(500_000);
    expect(parseVietnameseMoneyToken('250.000đ')).toBe(250_000);
    expect(parseVietnameseMoneyToken('không có số')).toBeNull();

    const today = '2026-12-20';
    const q1 = analyzeQuestionScope('Hôm qua tôi uống hết bao nhiêu tiền cà phê?', today);
    expect(q1.range.startDate).toBe('2026-12-19');
    expect(q1.range.endDate).toBe('2026-12-19');
    expect(q1.keyword).toBe('ca phe');

    const q2 = analyzeQuestionScope('So sánh chi tiêu tháng này với tháng trước và ngân sách', today);
    expect(q2.wantsComparison).toBe(true);
    expect(q2.wantsBudgets).toBe(true);

    expect(suggestInvestigationRooms('Tiền mặt trong két còn bao nhiêu?')[0]).toBe('VAULT');
    expect(suggestInvestigationRooms('Số dư ngân hàng còn mấy?')[0]).toBe('TREASURY');
    expect(suggestInvestigationRooms('Ai đang nợ tôi?')[0]).toBe('RECEPTION');
  });

  it('executes all 24 SQL query paths across 8 groups against real SQLite data', async () => {
    const db = await createAppDatabase({ inMemory: true });
    openDbs.push(db);

    const accounts = new AccountService(db.driver);
    const categories = new CategoryService(db.driver);
    const progression = new CompanyProgressionService(db.driver);
    const budgets = new BudgetService(db.driver);
    const goals = new SavingGoalService(db.driver, accounts, progression);
    const debts = new DebtService(db.driver, progression);
    const staffStats = new StaffStatsService(db.driver);
    const ledger = new LedgerService(db.driver, progression, undefined, staffStats);
    const recurring = new RecurringService(db.driver, ledger);

    const today = getTodayIsoDate();
    const monthKey = today.slice(0, 7);

    await ledger.createTransaction({
      type: 'INCOME',
      amount: 10_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: today,
      note: 'Lương tháng',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 65_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: today,
      note: 'Cà phê sáng Highland',
      receiptUri: 'receipts/cf.webp',
      receiptSource: 'CAMERA',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 1_500_000,
      categoryId: 'cat_exp_shopping',
      accountId: 'acc_bank',
      txDate: today,
      note: 'Mua giày thể thao',
    });
    await budgets.upsertBudget('cat_exp_food', monthKey, 2_000_000);
    await goals.createGoal({
      name: 'Du lịch Nhật',
      targetAmount: 20_000_000,
      accountId: 'acc_bank',
      initialAmount: 5_000_000,
    });
    const debt = await debts.createDebt({
      type: 'LEND',
      personName: 'Nam',
      principalAmount: 500_000,
      accountId: 'acc_cash',
      openedDate: today,
      dueDate: '2020-01-01',
    });
    await debts.recordRepayment({
      debtId: debt.id,
      amount: 100_000,
      accountId: 'acc_cash',
      repayDate: today,
    });
    await recurring.createTemplate({
      title: 'Internet FPT',
      type: 'EXPENSE',
      amount: 220_000,
      categoryId: 'cat_exp_bills',
      accountId: 'acc_bank',
      frequency: 'MONTHLY',
      startDate: today,
    });

    const dataSvc = new StaffAssistantDataService({
      driver: db.driver,
      accounts,
      debts,
      categories,
    });

    const snapshot = await dataSvc.buildContextSnapshot(
      'So sánh xu hướng cuối tuần tiền cà phê trên 1 triệu hóa đơn ngân sách mục tiêu thằng Nam còn nợ định kỳ công ty nhân viên nào chăm nhất?',
      today
    );

    expect(snapshot.core.today.totalExpense).toBe(1_565_000);
    expect(snapshot.core.today.totalIncome).toBe(10_000_000);
    expect(snapshot.core.overdueDebtCount).toBe(1);
    expect(snapshot.onDemand.rangeTransactions?.length).toBeGreaterThanOrEqual(3);
    expect(snapshot.onDemand.topExpenseCategories?.length).toBeGreaterThanOrEqual(2);
    expect(snapshot.onDemand.keywordMatches?.totalAmount).toBe(65_000);
    expect(snapshot.onDemand.amountRangeMatches?.some((r) => r.amount === 1_500_000)).toBe(true);
    expect(snapshot.onDemand.amountRangeMatches?.some((r) => r.amount === 10_000_000)).toBe(true);
    expect(snapshot.onDemand.receiptsSummary?.receiptCount).toBe(1);
    expect(snapshot.onDemand.budgets?.[0]?.spentAmount).toBe(65_000);
    expect(snapshot.onDemand.goals?.[0]?.name).toBe('Du lịch Nhật');
    expect(snapshot.onDemand.personDebts?.[0]?.remainingAmount).toBe(400_000);
    expect(snapshot.onDemand.recentDebtRepayments?.length).toBe(1);
    expect(snapshot.onDemand.recurringTemplates?.[0]?.title).toBe('Internet FPT');
    expect(snapshot.onDemand.companyState?.level).toBe(1);
    expect(snapshot.onDemand.staffLeaderboard?.length).toBeGreaterThanOrEqual(1);
    expect(snapshot.onDemand.monthlyTrend?.length).toBeGreaterThanOrEqual(1);
    expect(snapshot.onDemand.weekendVsWeekday?.length).toBeGreaterThanOrEqual(1);
  });

  it('distinguishes pure dismissals from compound commands accurately', () => {
    expect(isPureDismissalMessage('biến đi')).toBe(true);
    expect(isPureDismissalMessage('đi làm tiếp đi')).toBe(true);
    expect(isPureDismissalMessage('quay lại chỗ')).toBe(true);
    expect(isPureDismissalMessage('không còn gì đâu em')).toBe(true);
    expect(isPureDismissalMessage('ok cảm ơn')).toBe(true);
    expect(isPureDismissalMessage('go back to work')).toBe(true);

    expect(
      isPureDismissalMessage('Hôm nay tôi còn 1 đơn hàng mua quần áo, 139K, nhớ ghi sổ, sau đó đi làm đi')
    ).toBe(false);
    expect(isPureDismissalMessage('Hôm nay tiêu bao nhiêu rồi?')).toBe(false);
    expect(isPureDismissalMessage('Ghi giúp 50k tiền cơm rồi về bàn')).toBe(false);
  });

  it('handles personality moods, refusal guardrails, emojis, Gemini/DeepSeek & offline fallback', async () => {
    const db = await createAppDatabase({ inMemory: true });
    openDbs.push(db);
    const accounts = new AccountService(db.driver);
    const categories = new CategoryService(db.driver);
    const progression = new CompanyProgressionService(db.driver);
    const debts = new DebtService(db.driver, progression);
    const dataSvc = new StaffAssistantDataService({
      driver: db.driver,
      accounts,
      debts,
      categories,
    });
    const today = getTodayIsoDate();
    const snapshot = await dataSvc.buildContextSnapshot('Hôm nay tiêu bao nhiêu?', today);

    // Refusal guardrails
    expect(
      shouldAllowPlayfulRefusal({
        staffId: 'staff_tuan',
        mood: 'SLACKING',
        question: 'Hôm nay tôi còn 1 đơn hàng mua quần áo, 139K, nhớ ghi sổ',
        wasRefusedLastTurn: false,
        rng: () => 0,
      })
    ).toBe(false);
    expect(
      shouldAllowPlayfulRefusal({
        staffId: 'staff_tuan',
        mood: 'SLACKING',
        question: 'Hôm nay tiêu bao nhiêu?',
        wasRefusedLastTurn: true,
        rng: () => 0,
      })
    ).toBe(false);
    expect(
      shouldAllowPlayfulRefusal({
        staffId: 'staff_tuan',
        mood: 'SLACKING',
        question: 'Hôm nay tiêu bao nhiêu?',
        wasRefusedLastTurn: false,
        rng: () => 0.1,
      })
    ).toBe(true);

    // Instant dismissal always includes emoji
    const mood = rollStaffMood('staff_hung', () => 0.01);
    const dismiss = buildInstantDismissalReply('staff_hung', mood, 'vi');
    expect(dismiss.dismissAfter).toBe(true);
    expect(EMOJI_RE.test(dismiss.bubbles[0])).toBe(true);

    // Gemini compound tx + dismissal + emoji guarantee (even if AI omits emojis)
    const geminiMock = makeMockFetch({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  intent: 'CREATE_TRANSACTION',
                  dismissAfter: true,
                  refused: false,
                  transactionsToCreate: [
                    {
                      type: 'EXPENSE',
                      amount: 139000,
                      categoryId: 'cat_exp_shopping',
                      accountId: 'acc_cash',
                      toAccountId: null,
                      txDate: today,
                      note: 'Đơn hàng mua quần áo',
                    },
                  ],
                  bubbles: [
                    'Rõ sếp, em ghi 139.000đ mua quần áo rồi.',
                    'Em chạy đi xử lý chứng từ rồi về làm việc ngay.',
                  ],
                  followUp: null,
                }),
              },
            ],
          },
        },
      ],
    });
    const geminiReply = await askStaffAssistantAi(
      {
        config: BASE_AI_CONFIG,
        staffId: 'staff_minh',
        staffName: 'Minh',
        department: 'RECEPTION',
        mood: 'ENERGETIC',
        refuseAllowed: false,
        question: 'Hôm nay tôi còn 1 đơn hàng mua quần áo, 139K, nhớ ghi sổ, sau đó đi làm đi',
        snapshot,
        history: [],
        currency: 'VND',
        language: 'vi',
      },
      geminiMock
    );
    expect(geminiReply.source).toBe('ai');
    expect(geminiReply.dismissAfter).toBe(true);
    expect(geminiReply.transactionsToCreate).toHaveLength(1);
    expect(geminiReply.transactionsToCreate[0].amount).toBe(139_000);
    expect(geminiReply.bubbles.every((b) => EMOJI_RE.test(b))).toBe(true);

    // DeepSeek non-vision model (`deepseek-v4-pro`) works cleanly for text assistant
    const dsMock = makeMockFetch({
      choices: [
        {
          message: {
            content: JSON.stringify({
              intent: 'QUERY',
              dismissAfter: false,
              refused: false,
              transactionsToCreate: [],
              bubbles: ['Báo cáo sếp, hôm nay chưa phát sinh chi tiêu nào! ✅'],
              followUp: 'Sếp còn cần gì nữa không ạ? 😊',
            }),
          },
        },
      ],
    });
    const dsReply = await askStaffAssistantAi(
      {
        config: { ...BASE_AI_CONFIG, activeProvider: 'deepseek' },
        staffId: 'staff_lan',
        staffName: 'Lan',
        department: 'ACCOUNTING',
        mood: 'NORMAL',
        refuseAllowed: false,
        question: 'Hôm nay tiêu bao nhiêu?',
        snapshot,
        history: [],
        currency: 'VND',
        language: 'vi',
      },
      dsMock
    );
    expect(dsReply.source).toBe('ai');
    expect(dsReply.usedModel).toBe('deepseek-v4-pro');
    expect(dsReply.followUp && EMOJI_RE.test(dsReply.followUp)).toBe(true);

    // Offline fallback when no API key is configured (quick tx + compound dismiss)
    const offlineTxReply = await askStaffAssistantAi(
      {
        config: { ...BASE_AI_CONFIG, apiKey: '', deepseekApiKey: '' },
        staffId: 'staff_tuan',
        staffName: 'Tuấn',
        department: 'VAULT',
        mood: 'SLACKING',
        refuseAllowed: false,
        question: 'Hôm nay tôi còn 1 đơn hàng mua quần áo, 139K, nhớ ghi sổ, sau đó đi làm đi',
        snapshot,
        history: [],
        currency: 'VND',
        language: 'vi',
      },
      geminiMock
    );
    expect(offlineTxReply.source).toBe('offline');
    expect(offlineTxReply.dismissAfter).toBe(true);
    expect(offlineTxReply.transactionsToCreate[0]?.amount).toBe(139_000);
    expect(offlineTxReply.bubbles.every((b) => EMOJI_RE.test(b))).toBe(true);
  });

  it('runs OfficeSimulationWorld bossInquiry lifecycle with preferredStaffId job dispatch', () => {
    const world = new OfficeSimulationWorld(5, 1);
    const staffId = 'staff_lan';
    const shownBubbles: string[] = [];
    world.onBossBubbleShown = (_id, text) => shownBubbles.push(text);

    expect(world.summonAgentForBoss(staffId)).toBe(true);
    const agent = world.agents.find((a) => a.profile.id === staffId)!;
    expect(agent.bossInquiry?.phase).toBe('SUMMONED');
    expect(agent.animState).toBe('LOOK_UP_BOSS');
    expect(agent.rotationY).toBeCloseTo(BOSS_CAMERA_YAW, 5);
    expect(agent.dialogueOverlay).toEqual({ text: '???', kind: 'QUESTION_MARK' });
    expect(world.isAllIdle).toBe(false);

    // Check new animation poses
    expect(sampleCharacterPose('LOOK_UP_BOSS', 0.2).headPitch).toBeLessThan(-0.3);
    expect(sampleCharacterPose('RUN_ERRAND', 0.2).bodyTiltX).toBeGreaterThan(0.1);

    // Start fast investigation run
    world.startAgentInvestigation(staffId, ['ACCOUNTING', 'TREASURY']);
    expect(agent.bossInquiry?.phase).toBe('INVESTIGATING');
    expect(agent.animState).toBe('RUN_ERRAND');

    // Deliver report with 2 sequential bubbles and a preferredStaffId job
    const job = {
      jobId: 'job_test_139k',
      transactionId: 'tx_139k',
      txType: 'EXPENSE' as const,
      amount: 139_000,
      tier: 'SMALL' as const,
      carryVisual: 'CASH_STACK' as const,
      route: ['VAULT' as const, 'EXIT' as const],
      floatingText: { text: '-139.000đ', tone: 'EXPENSE' as const },
      preferredStaffId: staffId,
      createdAt: Date.now(),
    };

    // Simulate until stopsCompleted >= 1 or deliver with refused=false directly after running steps
    for (let i = 0; i < 40; i++) world.step(0.05);
    world.deliverAgentReport(staffId, {
      bubbles: ['Ô 1: Đã ghi 139k rồi ạ! ✅', 'Ô 2: Em đi xử lý chứng từ ngay! 💨'],
      followUp: null,
      dismissAfter: true,
      refused: false,
      pendingJobs: [job],
    });

    // Step until REPORTING completes and preferred job is dispatched to the exact same agent
    let sawReporting = false;
    let sawAssignedJob = false;
    for (let i = 0; i < 300; i++) {
      world.step(0.05);
      if (agent.bossInquiry?.phase === 'REPORTING') sawReporting = true;
      if (agent.activeJob?.event.jobId === job.jobId) {
        sawAssignedJob = true;
        break;
      }
    }
    expect(sawReporting).toBe(true);
    expect(sawAssignedJob).toBe(true);
    expect(shownBubbles.length).toBeGreaterThanOrEqual(2);
  });

  it('pauses FOLLOW_UP timer while typing and auto-dismisses after 15s idle', () => {
    const world = new OfficeSimulationWorld(5, 1);
    const staffId = 'staff_minh';
    world.summonAgentForBoss(staffId);
    world.deliverAgentReport(staffId, {
      bubbles: ['Báo cáo xong ạ! 📊'],
      followUp: 'Còn gì nữa không sếp? 🙂',
      dismissAfter: false,
      refused: false,
    });
    // Advance past bubble 1 into FOLLOW_UP
    for (let i = 0; i < 80; i++) world.step(0.05);
    const agent = world.agents.find((a) => a.profile.id === staffId)!;
    expect(agent.bossInquiry?.phase).toBe('FOLLOW_UP');

    // Focus pauses countdown
    world.setBossInputFocused(staffId, true);
    const beforeTimer = agent.bossInquiry!.followUpTimer;
    for (let i = 0; i < 60; i++) world.step(0.05);
    expect(agent.bossInquiry!.followUpTimer).toBe(beforeTimer);

    // Blur resumes countdown -> transitions to FAREWELL -> clears back to GO_HOME
    world.setBossInputFocused(staffId, false);
    for (let i = 0; i < 360; i++) world.step(0.05);
    expect(agent.bossInquiry).toBeNull();
  });

  it('integrates buildStaffAssistantSnapshot and recordTransactionFromStaff in store', async () => {
    const store = createAppStore();
    openStores.push(store);
    await store.getState().initApp({ inMemory: true });

    const { tx, job } = await store.getState().recordTransactionFromStaff(
      {
        type: 'EXPENSE',
        amount: 139_000,
        categoryId: 'cat_exp_shopping',
        accountId: 'acc_cash',
        txDate: getTodayIsoDate(),
        note: 'Đơn hàng mua quần áo',
      },
      'staff_minh'
    );
    expect(tx.amount).toBe(139_000);
    expect(job.preferredStaffId).toBe('staff_minh');

    const snapshot = await store.getState().buildStaffAssistantSnapshot('Hôm nay tiêu bao nhiêu?');
    expect(snapshot.core.today.totalExpense).toBe(139_000);
  });

  it('credits KPI count & volume to the exact staff member who handled a cash expense (and syncs QuickAdd)', async () => {
    const store = createAppStore();
    openStores.push(store);
    await store.getState().initApp({ inMemory: true });

    const { job } = await store.getState().recordTransactionFromStaff(
      {
        type: 'EXPENSE',
        amount: 150_000,
        categoryId: 'cat_exp_food',
        accountId: 'acc_cash',
        txDate: getTodayIsoDate(),
        note: 'Tiêu dùng tiền mặt qua Lan',
      },
      'staff_lan'
    );
    expect(job.preferredStaffId).toBe('staff_lan');

    const lanStat = store.getState().staffStats.find((s) => s.staffId === 'staff_lan');
    const tuanStat = store.getState().staffStats.find((s) => s.staffId === 'staff_tuan');
    expect(lanStat?.handledCount).toBe(1);
    expect(lanStat?.handledVolume).toBe(150_000);
    expect(tuanStat?.handledCount).toBe(0);
    expect(tuanStat?.handledVolume).toBe(0);

    // QuickAdd (+) also tags job.preferredStaffId with the exact KPI recipient
    const emitted: Array<{ preferredStaffId?: string }> = [];
    const unsub = store.getState().subscribeSimulationJobs((evt) => {
      emitted.push({ preferredStaffId: evt.preferredStaffId });
    });
    await store.getState().saveTransaction({
      type: 'EXPENSE',
      amount: 50_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: getTodayIsoDate(),
      note: 'Chi tiền mặt QuickAdd',
    });
    unsub();
    expect(emitted[0]?.preferredStaffId).toBe('staff_tuan');
  });

  it('classifies trailing bye, quick chat, and investigative queries into 3 distinct routes', () => {
    expect(classifyMessageRouting('Ok cảm ơn em nhé, bye')).toBe('INSTANT_DISMISS');
    expect(classifyMessageRouting('Rồi nắm được rồi, bye')).toBe('INSTANT_DISMISS');
    expect(classifyMessageRouting('Giỏi lắm, đi làm tiếp đi')).toBe('INSTANT_DISMISS');
    expect(classifyMessageRouting('Thế thôi nha, bye em')).toBe('INSTANT_DISMISS');
    expect(classifyMessageRouting('Không còn gì đâu, về bàn đi')).toBe('INSTANT_DISMISS');

    expect(classifyMessageRouting('Em ăn cơm chưa?')).toBe('QUICK_CHAT');
    expect(classifyMessageRouting('Làm tốt lắm em ơi!')).toBe('QUICK_CHAT');
    expect(classifyMessageRouting('Em có mệt không?')).toBe('QUICK_CHAT');

    expect(classifyMessageRouting('Hôm nay tiêu bao nhiêu?')).toBe('INVESTIGATE');
    expect(
      classifyMessageRouting('Hôm nay tôi còn 1 đơn hàng mua quần áo, 139K, nhớ ghi sổ, sau đó đi làm đi')
    ).toBe('INVESTIGATE');
    expect(classifyMessageRouting('Số dư các ví?')).toBe('INVESTIGATE');
  });

  it('supports in-place THINKING with hasActiveMotion=false and immediate reporting', () => {
    const world = new OfficeSimulationWorld(5, 1);
    const staffId = 'staff_minh';
    world.summonAgentForBoss(staffId);
    // Boop squash/stretch bounce briefly animates right on tap, then settles to idle
    expect(world.hasActiveMotion).toBe(true);
    for (let i = 0; i < 8; i++) world.step(0.05);
    expect(world.hasActiveMotion).toBe(false);

    world.startAgentThinkingInPlace(staffId);
    const agent = world.agents.find((a) => a.profile.id === staffId)!;
    expect(agent.bossInquiry?.phase).toBe('THINKING');
    expect(agent.dialogueOverlay).toEqual({ text: '💭 ...', kind: 'STATUS' });
    expect(world.hasActiveMotion).toBe(false);

    world.deliverAgentReport(staffId, {
      bubbles: ['Em khỏe lắm sếp ơi! 😄'],
      followUp: 'Sếp còn cần gì nữa không? 🙂',
      dismissAfter: false,
      refused: false,
      immediate: true,
    });
    expect(agent.bossInquiry?.phase).toBe('REPORTING');
    expect(world.hasActiveMotion).toBe(false);

    world.startAgentInvestigation(staffId, ['ACCOUNTING']);
    expect(agent.bossInquiry?.phase).toBe('INVESTIGATING');
    expect(world.hasActiveMotion).toBe(true);
  });

  it('uses smart report anchors: Accounting fast reply stays in Accounting, Vault routes to open corridor', () => {
    const world = new OfficeSimulationWorld(5, 1);

    // Case A: Accounting staff (`staff_lan`) with fast reply inside Accounting reports right there
    world.summonAgentForBoss('staff_lan');
    const lan = world.agents.find((a) => a.profile.id === 'staff_lan')!;
    const accZone = world.layout.roomZones.ACCOUNTING;
    world.startAgentInvestigation('staff_lan', ['ACCOUNTING', 'TREASURY']);
    lan.x = (accZone.minX + accZone.maxX) / 2;
    lan.z = (accZone.minZ + accZone.maxZ) / 2;
    lan.bossInquiry!.stopsCompleted = 1;
    world.deliverAgentReport('staff_lan', {
      bubbles: ['Báo cáo ngay tại Kế toán! 📊'],
      followUp: null,
      dismissAfter: true,
      refused: false,
    });
    expect(lan.bossInquiry?.phase).toBe('REPORTING');
    expect(lan.x).toBeGreaterThanOrEqual(accZone.minX);
    expect(lan.x).toBeLessThanOrEqual(accZone.maxX);

    // Case B: Vault staff (`staff_tuan`) after running to Accounting routes to open corridor spine, NOT Vault chair
    world.summonAgentForBoss('staff_tuan');
    const tuan = world.agents.find((a) => a.profile.id === 'staff_tuan')!;
    const tuanDesk = world.layout.workstations.find((w) => w.stationId === tuan.profile.homeStation)!;
    world.startAgentInvestigation('staff_tuan', ['ACCOUNTING', 'TREASURY']);
    tuan.x = world.layout.nodes.ACCOUNTING_DESK.x;
    tuan.z = world.layout.nodes.ACCOUNTING_DESK.z;
    tuan.bossInquiry!.stopsCompleted = 1;
    world.deliverAgentReport('staff_tuan', {
      bubbles: ['Ra hành lang báo cáo sếp! 🏃'],
      followUp: null,
      dismissAfter: true,
      refused: false,
    });
    expect(tuan.bossInquiry?.phase).toBe('RETURNING_TO_REPORT');
    expect(Math.abs(tuan.bossInquiry!.reportAnchor.x)).toBeLessThan(0.6);
    expect(
      Math.hypot(
        tuan.bossInquiry!.reportAnchor.x - tuanDesk.seatPos.x,
        tuan.bossInquiry!.reportAnchor.z - tuanDesk.seatPos.z
      )
    ).toBeGreaterThan(2.0);
  });
});
