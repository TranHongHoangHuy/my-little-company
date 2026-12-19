import type { ISqliteDriver } from '../db/types';
import { addDaysIso, isValidIsoDate, isValidMonthKey } from './formatters';
import type { CompanyLevelInfo, CompanyState, RewardOutcome } from './types';

export const COMPANY_LEVELS: readonly CompanyLevelInfo[] = [
  { level: 1, title: 'Small Office', minXp: 0, maxStaff: 5 },
  { level: 2, title: 'Growing Office', minXp: 150, maxStaff: 7 },
  { level: 3, title: 'Medium Office', minXp: 400, maxStaff: 8 },
  { level: 4, title: 'Modern Office', minXp: 800, maxStaff: 10 },
  { level: 5, title: 'Headquarters', minXp: 1500, maxStaff: 10 },
  { level: 6, title: 'Regional Tower', minXp: 2600, maxStaff: 10 },
  { level: 7, title: 'Financial Empire', minXp: 4000, maxStaff: 10 },
];

export const DAILY_TX_REWARD_CAP = 5;
export const TX_REWARD_XP = 15;
export const TX_REWARD_COINS = 10;
export const STREAK_BONUS_XP = 10;
export const STREAK_BONUS_COINS = 5;
export const REPORT_REWARD_XP = 25;
export const REPORT_REWARD_COINS = 20;
export const HUDDLE_REWARD_XP = 20;
export const HUDDLE_REWARD_COINS = 25;

interface CompanyStateRow {
  level: number;
  xp: number;
  coins: number;
  streak_days: number;
  last_reward_date: string | null;
  daily_tx_reward_count: number;
  last_report_reward_month: string | null;
  last_huddle_date: string | null;
}

export function resolveLevelFromXp(xp: number): CompanyLevelInfo {
  let matched = COMPANY_LEVELS[0];
  for (const info of COMPANY_LEVELS) {
    if (xp >= info.minXp) {
      matched = info;
    }
  }
  return matched;
}

export class CompanyProgressionService {
  constructor(private driver: ISqliteDriver) {}

  private async getRow(db: ISqliteDriver = this.driver): Promise<CompanyStateRow> {
    const rows = await db.query<CompanyStateRow>(
      `SELECT level, xp, coins, streak_days, last_reward_date, daily_tx_reward_count, last_report_reward_month, last_huddle_date
       FROM company_state WHERE id = 1`
    );
    if (rows.length === 0) {
      throw new Error('company_state chưa được khởi tạo');
    }
    return rows[0];
  }

  async getState(): Promise<CompanyState> {
    const row = await this.getRow();
    const xp = Number(row.xp);
    const levelInfo = resolveLevelFromXp(xp);
    const nextInfo = COMPANY_LEVELS.find((l) => l.level === levelInfo.level + 1);

    return {
      level: levelInfo.level,
      levelTitle: levelInfo.title,
      maxStaff: levelInfo.maxStaff,
      nextLevelXp: nextInfo ? nextInfo.minXp : null,
      xp,
      coins: Number(row.coins),
      streakDays: Number(row.streak_days),
      lastRewardDate: row.last_reward_date,
      dailyTxRewardCount: Number(row.daily_tx_reward_count),
      lastReportRewardMonth: row.last_report_reward_month,
      lastHuddleDate: row.last_huddle_date ?? null,
    };
  }

  async rewardTransactionRecorded(
    activityDateIso: string,
    txDriver?: ISqliteDriver
  ): Promise<RewardOutcome> {
    if (!isValidIsoDate(activityDateIso)) {
      throw new Error(`Ngày ghi nhận không hợp lệ: ${activityDateIso}`);
    }

    const execute = async (tx: ISqliteDriver): Promise<RewardOutcome> => {
      const row = await this.getRow(tx);
      const prevLevel = Number(row.level);
      const prevXp = Number(row.xp);
      const prevCoins = Number(row.coins);
      const prevStreak = Number(row.streak_days);
      const lastDate = row.last_reward_date;

      if (lastDate === activityDateIso) {
        const count = Number(row.daily_tx_reward_count);
        if (count >= DAILY_TX_REWARD_CAP) {
          return {
            awardedXp: 0,
            awardedCoins: 0,
            dailyCapReached: true,
            leveledUp: false,
            newLevel: prevLevel,
            streakBonusAwarded: false,
          };
        }

        const nextXp = prevXp + TX_REWARD_XP;
        const nextCoins = prevCoins + TX_REWARD_COINS;
        const nextLevel = resolveLevelFromXp(nextXp).level;

        await tx.run(
          `UPDATE company_state
           SET level = ?, xp = ?, coins = ?, daily_tx_reward_count = ?
           WHERE id = 1`,
          [nextLevel, nextXp, nextCoins, count + 1]
        );

        return {
          awardedXp: TX_REWARD_XP,
          awardedCoins: TX_REWARD_COINS,
          dailyCapReached: false,
          leveledUp: nextLevel > prevLevel,
          newLevel: nextLevel,
          streakBonusAwarded: false,
        };
      }

      const isConsecutive =
        lastDate !== null && addDaysIso(lastDate, 1) === activityDateIso;
      const nextStreak = isConsecutive ? prevStreak + 1 : 1;
      const streakBonusAwarded = isConsecutive;

      const awardedXp = TX_REWARD_XP + (streakBonusAwarded ? STREAK_BONUS_XP : 0);
      const awardedCoins = TX_REWARD_COINS + (streakBonusAwarded ? STREAK_BONUS_COINS : 0);
      const nextXp = prevXp + awardedXp;
      const nextCoins = prevCoins + awardedCoins;
      const nextLevel = resolveLevelFromXp(nextXp).level;

      // Never deduct XP, Coins, or Level when streak resets after a multi-day gap
      await tx.run(
        `UPDATE company_state
         SET level = ?, xp = ?, coins = ?, streak_days = ?, last_reward_date = ?, daily_tx_reward_count = 1
         WHERE id = 1`,
        [nextLevel, nextXp, nextCoins, nextStreak, activityDateIso]
      );

      return {
        awardedXp,
        awardedCoins,
        dailyCapReached: false,
        leveledUp: nextLevel > prevLevel,
        newLevel: nextLevel,
        streakBonusAwarded,
      };
    };

    return txDriver ? execute(txDriver) : this.driver.transaction(execute);
  }

  async rewardMonthlyReportView(monthKey: string): Promise<RewardOutcome> {
    if (!isValidMonthKey(monthKey)) {
      throw new Error(`Tháng không hợp lệ: ${monthKey}`);
    }

    return this.driver.transaction(async (tx) => {
      const row = await this.getRow(tx);
      const prevLevel = Number(row.level);

      if (row.last_report_reward_month === monthKey) {
        return {
          awardedXp: 0,
          awardedCoins: 0,
          dailyCapReached: false,
          leveledUp: false,
          newLevel: prevLevel,
          streakBonusAwarded: false,
        };
      }

      const nextXp = Number(row.xp) + REPORT_REWARD_XP;
      const nextCoins = Number(row.coins) + REPORT_REWARD_COINS;
      const nextLevel = resolveLevelFromXp(nextXp).level;

      await tx.run(
        `UPDATE company_state
         SET level = ?, xp = ?, coins = ?, last_report_reward_month = ?
         WHERE id = 1`,
        [nextLevel, nextXp, nextCoins, monthKey]
      );

      return {
        awardedXp: REPORT_REWARD_XP,
        awardedCoins: REPORT_REWARD_COINS,
        dailyCapReached: false,
        leveledUp: nextLevel > prevLevel,
        newLevel: nextLevel,
        streakBonusAwarded: false,
      };
    });
  }

  async rewardDailyHuddle(todayIso: string): Promise<RewardOutcome> {
    if (!isValidIsoDate(todayIso)) {
      throw new Error(`Ngày họp nhanh không hợp lệ: ${todayIso}`);
    }

    return this.driver.transaction(async (tx) => {
      const row = await this.getRow(tx);
      const prevLevel = Number(row.level);

      if (row.last_huddle_date === todayIso) {
        return {
          awardedXp: 0,
          awardedCoins: 0,
          dailyCapReached: true,
          leveledUp: false,
          newLevel: prevLevel,
          streakBonusAwarded: false,
        };
      }

      const nextXp = Number(row.xp) + HUDDLE_REWARD_XP;
      const nextCoins = Number(row.coins) + HUDDLE_REWARD_COINS;
      const nextLevel = resolveLevelFromXp(nextXp).level;

      await tx.run(
        `UPDATE company_state
         SET level = ?, xp = ?, coins = ?, last_huddle_date = ?
         WHERE id = 1`,
        [nextLevel, nextXp, nextCoins, todayIso]
      );

      return {
        awardedXp: HUDDLE_REWARD_XP,
        awardedCoins: HUDDLE_REWARD_COINS,
        dailyCapReached: false,
        leveledUp: nextLevel > prevLevel,
        newLevel: nextLevel,
        streakBonusAwarded: false,
      };
    });
  }

  async grantBonusReward(
    xpAmount: number,
    coinAmount: number,
    txDriver?: ISqliteDriver
  ): Promise<RewardOutcome> {
    if (!Number.isSafeInteger(xpAmount) || xpAmount < 0 || !Number.isSafeInteger(coinAmount) || coinAmount < 0) {
      throw new Error('Giá trị thưởng XP/Xu không hợp lệ');
    }

    const execute = async (tx: ISqliteDriver): Promise<RewardOutcome> => {
      const row = await this.getRow(tx);
      const prevLevel = Number(row.level);
      const nextXp = Number(row.xp) + xpAmount;
      const nextCoins = Number(row.coins) + coinAmount;
      const nextLevel = resolveLevelFromXp(nextXp).level;

      await tx.run(
        'UPDATE company_state SET level = ?, xp = ?, coins = ? WHERE id = 1',
        [nextLevel, nextXp, nextCoins]
      );

      return {
        awardedXp: xpAmount,
        awardedCoins: coinAmount,
        dailyCapReached: false,
        leveledUp: nextLevel > prevLevel,
        newLevel: nextLevel,
        streakBonusAwarded: false,
      };
    };

    return txDriver ? execute(txDriver) : this.driver.transaction(execute);
  }

  async spendCoins(cost: number, txDriver?: ISqliteDriver): Promise<{ remainingCoins: number }> {
    if (!Number.isSafeInteger(cost) || cost <= 0) {
      throw new Error('Số Xu thanh toán không hợp lệ');
    }

    const execute = async (tx: ISqliteDriver): Promise<{ remainingCoins: number }> => {
      const row = await this.getRow(tx);
      const currentCoins = Number(row.coins);
      if (currentCoins < cost) {
        throw new Error('Bạn chưa đủ Xu Công Ty để mua vật phẩm này');
      }
      const remainingCoins = currentCoins - cost;
      await tx.run('UPDATE company_state SET coins = ? WHERE id = 1', [remainingCoins]);
      return { remainingCoins };
    };

    return txDriver ? execute(txDriver) : this.driver.transaction(execute);
  }
}
