import type { ISqliteDriver } from '../db/types';
import { t, type TranslationKey } from '../i18n';
import type { CompanyProgressionService } from './companyProgressionService';
import { getIsoWeekInfo, getTodayIsoDate, isValidIsoDate } from './formatters';
import type { QuestFrequency, QuestItemView, RewardOutcome } from './types';

interface QuestDefinition {
  key: string;
  frequency: QuestFrequency;
  title: string;
  description: string;
  target: number;
  rewardXp: number;
  rewardCoins: number;
}

export const QUEST_DEFINITIONS: readonly QuestDefinition[] = [
  {
    key: 'daily_tx_1',
    frequency: 'DAILY',
    title: 'Khởi động sổ sách',
    description: 'Ghi nhận ít nhất 1 giao dịch trong ngày hôm nay.',
    target: 1,
    rewardXp: 15,
    rewardCoins: 15,
  },
  {
    key: 'daily_tx_3',
    frequency: 'DAILY',
    title: 'Ghi chép đều tay',
    description: 'Ghi nhận đủ 3 giao dịch trong ngày hôm nay.',
    target: 3,
    rewardXp: 25,
    rewardCoins: 30,
  },
  {
    key: 'daily_note',
    frequency: 'DAILY',
    title: 'Sổ sách rõ ràng',
    description: 'Ghi ít nhất 1 giao dịch có kèm ghi chú hôm nay.',
    target: 1,
    rewardXp: 15,
    rewardCoins: 20,
  },
  {
    key: 'weekly_tx_10',
    frequency: 'WEEKLY',
    title: 'Chủ công ty chăm chỉ',
    description: 'Ghi nhận tổng cộng 10 giao dịch trong tuần này.',
    target: 10,
    rewardXp: 60,
    rewardCoins: 80,
  },
  {
    key: 'weekly_streak_3',
    frequency: 'WEEKLY',
    title: 'Thói quen vững vàng',
    description: 'Duy trì chuỗi ghi chép liên tiếp tối thiểu 3 ngày.',
    target: 3,
    rewardXp: 50,
    rewardCoins: 70,
  },
  {
    key: 'weekly_budget_ok',
    frequency: 'WEEKLY',
    title: 'Kỷ luật ngân sách',
    description: 'Đặt ít nhất 1 ngân sách tháng và giữ mọi mục không vượt mức.',
    target: 1,
    rewardXp: 40,
    rewardCoins: 60,
  },
];

interface ClaimedRow {
  quest_key: string;
  period_key: string;
  claimed: number;
}

export class QuestService {
  constructor(
    private driver: ISqliteDriver,
    private progression: CompanyProgressionService
  ) {}

  async listQuests(todayIso: string = getTodayIsoDate()): Promise<QuestItemView[]> {
    if (!isValidIsoDate(todayIso)) {
      throw new Error(`Ngày nhiệm vụ không hợp lệ: ${todayIso}`);
    }

    const weekInfo = getIsoWeekInfo(todayIso);
    const monthKey = todayIso.slice(0, 7);

    const [
      dailyRows,
      dailyNoteRows,
      weeklyTxRows,
      companyState,
      budgetRows,
      claimedRows,
    ] = await Promise.all([
      this.driver.query<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM transactions WHERE tx_date = ?',
        [todayIso]
      ),
      this.driver.query<{ cnt: number }>(
        "SELECT COUNT(*) AS cnt FROM transactions WHERE tx_date = ? AND TRIM(note) != ''",
        [todayIso]
      ),
      this.driver.query<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM transactions WHERE tx_date >= ? AND tx_date <= ?',
        [weekInfo.startDate, weekInfo.endDate]
      ),
      this.progression.getState(),
      this.driver.query<{
        limit_amount: number;
        spent_amount: number;
      }>(
        `SELECT b.limit_amount,
          COALESCE((
            SELECT SUM(t.amount) FROM transactions t
            WHERE t.category_id = b.category_id AND t.type = 'EXPENSE' AND substr(t.tx_date, 1, 7) = b.month_key
          ), 0) AS spent_amount
         FROM budgets b
         WHERE b.month_key = ?`,
        [monthKey]
      ),
      this.driver.query<ClaimedRow>(
        'SELECT quest_key, period_key, claimed FROM quests_progress WHERE period_key IN (?, ?)',
        [todayIso, weekInfo.weekKey]
      ),
    ]);

    const dailyTxCount = Number(dailyRows[0]?.cnt ?? 0);
    const dailyNoteCount = Number(dailyNoteRows[0]?.cnt ?? 0);
    const weeklyTxCount = Number(weeklyTxRows[0]?.cnt ?? 0);
    const streakDays = companyState.streakDays;
    const budgetOk =
      budgetRows.length > 0 &&
      budgetRows.every((b) => Number(b.spent_amount) <= Number(b.limit_amount))
        ? 1
        : 0;

    const claimedMap = new Map(
      claimedRows.map((r) => [`${r.quest_key}::${r.period_key}`, Number(r.claimed) === 1])
    );

    const progressByKey: Record<string, number> = {
      daily_tx_1: dailyTxCount,
      daily_tx_3: dailyTxCount,
      daily_note: dailyNoteCount,
      weekly_tx_10: weeklyTxCount,
      weekly_streak_3: streakDays,
      weekly_budget_ok: budgetOk,
    };

    return QUEST_DEFINITIONS.map((def) => {
      const periodKey = def.frequency === 'DAILY' ? todayIso : weekInfo.weekKey;
      const rawProgress = progressByKey[def.key] ?? 0;
      const progress = Math.min(def.target, rawProgress);
      const completed = progress >= def.target;
      const claimed = claimedMap.get(`${def.key}::${periodKey}`) ?? false;

      return {
        ...def,
        title: t(`quest.${def.key}.title` as TranslationKey),
        description: t(`quest.${def.key}.desc` as TranslationKey),
        periodKey,
        progress,
        completed,
        claimed,
        claimable: completed && !claimed,
      };
    });
  }

  async claimQuest(
    questKey: string,
    todayIso: string = getTodayIsoDate()
  ): Promise<RewardOutcome> {
    const quests = await this.listQuests(todayIso);
    const targetQuest = quests.find((q) => q.key === questKey);
    if (!targetQuest) {
      throw new Error('Không tìm thấy nhiệm vụ');
    }
    if (targetQuest.claimed) {
      throw new Error('Nhiệm vụ này đã được nhận thưởng rồi');
    }
    if (!targetQuest.claimable) {
      throw new Error('Nhiệm vụ chưa hoàn thành để nhận thưởng');
    }

    return this.driver.transaction(async () => {
      await this.driver.run(
        `INSERT OR REPLACE INTO quests_progress (quest_key, period_key, progress, target, claimed)
         VALUES (?, ?, ?, ?, 1)`,
        [targetQuest.key, targetQuest.periodKey, targetQuest.progress, targetQuest.target]
      );
      return this.progression.grantBonusReward(
        targetQuest.rewardXp,
        targetQuest.rewardCoins
      );
    });
  }
}
