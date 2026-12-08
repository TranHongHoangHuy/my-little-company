import type { ISqliteDriver } from '../db/types';
import { t, type TranslationKey } from '../i18n';
import type { CompanyProgressionService } from './companyProgressionService';
import type { AchievementView, CompanyState, RewardOutcome } from './types';

interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  badgeIcon: string;
  target: number;
  rewardXp: number;
  rewardCoins: number;
}

export const ACHIEVEMENT_CATALOG: readonly AchievementDefinition[] = [
  {
    id: 'ach_first_tx',
    title: 'Khởi Đầu Vững Chắc',
    description: 'Ghi nhận giao dịch đầu tiên trong sổ sách công ty.',
    badgeIcon: '🌱',
    target: 1,
    rewardXp: 20,
    rewardCoins: 25,
  },
  {
    id: 'ach_tx_25',
    title: 'Sổ Sách Chuyên Nghiệp',
    description: 'Đạt mốc 25 giao dịch được ghi nhận.',
    badgeIcon: '📘',
    target: 25,
    rewardXp: 45,
    rewardCoins: 60,
  },
  {
    id: 'ach_streak_3',
    title: 'Thói Quen Đều Đặn',
    description: 'Duy trì chuỗi ghi chép 3 ngày liên tiếp.',
    badgeIcon: '🔥',
    target: 3,
    rewardXp: 30,
    rewardCoins: 35,
  },
  {
    id: 'ach_streak_7',
    title: 'Kỷ Luật Thép',
    description: 'Duy trì chuỗi ghi chép 7 ngày liên tiếp.',
    badgeIcon: '⚡',
    target: 7,
    rewardXp: 60,
    rewardCoins: 80,
  },
  {
    id: 'ach_first_budget',
    title: 'Nhà Hoạch Định',
    description: 'Thiết lập hạn mức ngân sách chi tiêu đầu tiên.',
    badgeIcon: '🛡️',
    target: 1,
    rewardXp: 25,
    rewardCoins: 30,
  },
  {
    id: 'ach_first_goal',
    title: 'Ươm Mầm Tích Lũy',
    description: 'Tạo Hũ Mục Tiêu Tiết Kiệm đầu tiên.',
    badgeIcon: '🐷',
    target: 1,
    rewardXp: 25,
    rewardCoins: 30,
  },
  {
    id: 'ach_goal_100',
    title: 'Chạm Đích Mục Tiêu',
    description: 'Hoàn thành 100% một Hũ Mục Tiêu Tiết Kiệm.',
    badgeIcon: '🏆',
    target: 1,
    rewardXp: 55,
    rewardCoins: 75,
  },
  {
    id: 'ach_recurring_1',
    title: 'Tự Động Hóa Dòng Tiền',
    description: 'Tạo 1 lịch giao dịch định kỳ tự động hoặc nhắc nhở.',
    badgeIcon: '🔁',
    target: 1,
    rewardXp: 25,
    rewardCoins: 30,
  },
  {
    id: 'ach_shop_3',
    title: 'Kiến Trúc Sư Văn Phòng',
    description: 'Sở hữu ít nhất 3 vật phẩm trong Cửa hàng 3D.',
    badgeIcon: '🏛️',
    target: 3,
    rewardXp: 40,
    rewardCoins: 50,
  },
  {
    id: 'ach_level_5',
    title: 'Tập Đoàn Vững Mạnh',
    description: 'Đưa công ty đạt Cấp độ 5 (Headquarters).',
    badgeIcon: '👑',
    target: 5,
    rewardXp: 100,
    rewardCoins: 150,
  },
];

interface UnlockedAchievementRow {
  achievement_id: string;
  unlocked_at: string;
  claimed: number;
}

export class AchievementService {
  constructor(
    private driver: ISqliteDriver,
    private progression: CompanyProgressionService
  ) {}

  async listAchievements(preloadedCompanyState?: CompanyState): Promise<AchievementView[]> {
    const [scalarRows, companyState, unlockedRows] = await Promise.all([
      this.driver.query<{
        tx_cnt: number;
        budget_cnt: number;
        goal_cnt: number;
        goal_done_cnt: number;
        recurring_cnt: number;
        shop_cnt: number;
      }>(
        `SELECT
          (SELECT COUNT(*) FROM transactions) AS tx_cnt,
          (SELECT COUNT(*) FROM budgets) AS budget_cnt,
          (SELECT COUNT(*) FROM saving_goals) AS goal_cnt,
          (SELECT COUNT(*) FROM saving_goals WHERE completed_at IS NOT NULL OR current_amount >= target_amount) AS goal_done_cnt,
          (SELECT COUNT(*) FROM recurring_templates) AS recurring_cnt,
          (SELECT COUNT(*) FROM unlocked_items) AS shop_cnt`
      ),
      preloadedCompanyState ? Promise.resolve(preloadedCompanyState) : this.progression.getState(),
      this.driver.query<UnlockedAchievementRow>(
        'SELECT achievement_id, unlocked_at, claimed FROM achievements_unlocked'
      ),
    ]);

    const counts = scalarRows[0];
    const txCount = Number(counts?.tx_cnt ?? 0);
    const liveProgressById: Record<string, number> = {
      ach_first_tx: txCount,
      ach_tx_25: txCount,
      ach_streak_3: companyState.streakDays,
      ach_streak_7: companyState.streakDays,
      ach_first_budget: Number(counts?.budget_cnt ?? 0),
      ach_first_goal: Number(counts?.goal_cnt ?? 0),
      ach_goal_100: Number(counts?.goal_done_cnt ?? 0),
      ach_recurring_1: Number(counts?.recurring_cnt ?? 0),
      ach_shop_3: Number(counts?.shop_cnt ?? 0),
      ach_level_5: companyState.level,
    };

    const unlockedMap = new Map(unlockedRows.map((r) => [r.achievement_id, r]));
    const nowIso = new Date().toISOString();

    for (const def of ACHIEVEMENT_CATALOG) {
      const liveVal = liveProgressById[def.id] ?? 0;
      if (liveVal >= def.target && !unlockedMap.has(def.id)) {
        await this.driver.run(
          'INSERT OR IGNORE INTO achievements_unlocked (achievement_id, unlocked_at, claimed) VALUES (?, ?, 0)',
          [def.id, nowIso]
        );
        unlockedMap.set(def.id, {
          achievement_id: def.id,
          unlocked_at: nowIso,
          claimed: 0,
        });
      }
    }

    return ACHIEVEMENT_CATALOG.map((def) => {
      const row = unlockedMap.get(def.id);
      const unlocked = Boolean(row);
      const claimed = row ? Number(row.claimed) === 1 : false;
      const rawProgress = liveProgressById[def.id] ?? 0;
      const progress = unlocked ? def.target : Math.min(def.target, rawProgress);

      return {
        ...def,
        title: t(`ach.${def.id}.title` as TranslationKey),
        description: t(`ach.${def.id}.desc` as TranslationKey),
        progress,
        unlocked,
        unlockedAt: row?.unlocked_at ?? null,
        claimed,
        claimable: unlocked && !claimed,
      };
    });
  }

  async claimAchievement(achievementId: string): Promise<RewardOutcome> {
    const achievements = await this.listAchievements();
    const target = achievements.find((a) => a.id === achievementId);
    if (!target) {
      throw new Error('Không tìm thấy thành tựu này');
    }
    if (!target.unlocked) {
      throw new Error('Thành tựu chưa đạt điều kiện để nhận thưởng');
    }
    if (target.claimed) {
      throw new Error('Bạn đã nhận thưởng thành tựu này rồi');
    }

    return this.driver.transaction(async () => {
      const res = await this.driver.run(
        'UPDATE achievements_unlocked SET claimed = 1 WHERE achievement_id = ? AND claimed = 0',
        [achievementId]
      );
      if (res.changes === 0) {
        throw new Error('Thành tựu đã được nhận thưởng trước đó');
      }
      return this.progression.grantBonusReward(target.rewardXp, target.rewardCoins);
    });
  }
}
