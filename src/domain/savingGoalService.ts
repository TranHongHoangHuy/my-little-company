import type { ISqliteDriver } from '../db/types';
import { formatActiveMoney, getActiveCurrencySpec, t } from '../i18n';
import type { AccountService } from './accountService';
import type { CompanyProgressionService } from './companyProgressionService';
import type { SimulationBus } from './simulationBus';
import type { OfficeJobEvent, RewardOutcome, SavingGoalView } from './types';

export const GOAL_COMPLETE_XP = 40;
export const GOAL_COMPLETE_COINS = 35;

interface SavingGoalRow {
  id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  icon: string;
  color: string;
  account_id: string;
  account_name: string;
  completed_at: string | null;
  reward_claimed: number;
  is_archived: number;
  created_at: string;
  updated_at: string;
}

const GOAL_SELECT_SQL = `
  SELECT
    g.id, g.name, g.target_amount, g.current_amount, g.icon, g.color,
    g.account_id, a.name AS account_name,
    g.completed_at, g.reward_claimed, g.is_archived, g.created_at, g.updated_at
  FROM saving_goals g
  JOIN accounts a ON a.id = g.account_id
`;

function mapGoalRow(row: SavingGoalRow): SavingGoalView {
  const targetAmount = Number(row.target_amount);
  const currentAmount = Number(row.current_amount);
  const progressPct =
    targetAmount > 0 ? Math.min(100, Math.round((currentAmount / targetAmount) * 1000) / 10) : 0;
  return {
    id: row.id,
    name: row.name,
    targetAmount,
    currentAmount,
    progressPct,
    remainingAmount: Math.max(0, targetAmount - currentAmount),
    icon: row.icon,
    color: row.color,
    accountId: row.account_id,
    accountName: row.account_name,
    completed: currentAmount >= targetAmount,
    completedAt: row.completed_at,
    rewardClaimed: Number(row.reward_claimed) === 1,
    isArchived: Number(row.is_archived) === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SavingGoalService {
  constructor(
    private driver: ISqliteDriver,
    private accounts: AccountService,
    private progression: CompanyProgressionService,
    private bus?: SimulationBus
  ) {}

  async listGoals(includeArchived = false): Promise<SavingGoalView[]> {
    const whereSql = includeArchived ? '' : 'WHERE g.is_archived = 0';
    const rows = await this.driver.query<SavingGoalRow>(
      `${GOAL_SELECT_SQL} ${whereSql} ORDER BY (g.current_amount >= g.target_amount) ASC, g.created_at DESC`
    );
    return rows.map(mapGoalRow);
  }

  async getGoalById(id: string, db: ISqliteDriver = this.driver): Promise<SavingGoalView | null> {
    const rows = await db.query<SavingGoalRow>(
      `${GOAL_SELECT_SQL} WHERE g.id = ?`,
      [id]
    );
    return rows.length > 0 ? mapGoalRow(rows[0]) : null;
  }

  async createGoal(input: {
    name: string;
    targetAmount: number;
    accountId: string;
    icon?: string;
    color?: string;
    initialAmount?: number;
  }): Promise<SavingGoalView> {
    const name = input.name.trim();
    if (!name || name.length > 50) {
      throw new Error('Tên mục tiêu tiết kiệm phải từ 1 đến 50 ký tự');
    }
    const minGoalAmount = getActiveCurrencySpec().minGoalAmount;
    if (!Number.isSafeInteger(input.targetAmount) || input.targetAmount < minGoalAmount) {
      throw new Error(`Số tiền mục tiêu tối thiểu là ${formatActiveMoney(minGoalAmount)}`);
    }

    const account = await this.accounts.getAccountById(input.accountId);
    if (!account) {
      throw new Error('Ví liên kết không tồn tại');
    }

    const initialAmount = input.initialAmount ?? 0;
    if (!Number.isSafeInteger(initialAmount) || initialAmount < 0) {
      throw new Error('Số tiền ban đầu không hợp lệ');
    }
    const available = account.availableBalance ?? account.balance;
    if (initialAmount > available) {
      throw new Error('Số dư khả dụng trong ví không đủ để nạp vào hũ tiết kiệm');
    }

    const color = (input.color ?? '#F59E0B').trim();
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) {
      throw new Error('Mã màu mục tiêu không hợp lệ');
    }
    const icon = (input.icon ?? 'piggy-bank').trim() || 'piggy-bank';
    const now = new Date().toISOString();
    const isCompleted = initialAmount >= input.targetAmount;
    const id = `goal_${crypto.randomUUID()}`;

    await this.driver.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO saving_goals
         (id, name, target_amount, current_amount, icon, color, account_id, completed_at, reward_claimed, is_archived, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          id,
          name,
          input.targetAmount,
          initialAmount,
          icon,
          color,
          input.accountId,
          isCompleted ? now : null,
          isCompleted ? 1 : 0,
          now,
          now,
        ]
      );

      if (isCompleted) {
        await this.progression.grantBonusReward(GOAL_COMPLETE_XP, GOAL_COMPLETE_COINS, tx);
      }
    });

    const created = await this.getGoalById(id);
    if (!created) throw new Error('Không thể tạo mục tiêu tiết kiệm');
    return created;
  }

  async updateGoal(
    id: string,
    input: {
      name?: string;
      targetAmount?: number;
      icon?: string;
      color?: string;
      accountId?: string;
    }
  ): Promise<SavingGoalView> {
    const existing = await this.getGoalById(id);
    if (!existing) {
      throw new Error('Không tìm thấy mục tiêu tiết kiệm');
    }

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName || nextName.length > 50) {
      throw new Error('Tên mục tiêu tiết kiệm phải từ 1 đến 50 ký tự');
    }

    const minGoalAmount = getActiveCurrencySpec().minGoalAmount;
    const nextTarget =
      input.targetAmount !== undefined ? input.targetAmount : existing.targetAmount;
    if (!Number.isSafeInteger(nextTarget) || nextTarget < minGoalAmount) {
      throw new Error(`Số tiền mục tiêu tối thiểu là ${formatActiveMoney(minGoalAmount)}`);
    }

    const nextAccountId = input.accountId ?? existing.accountId;
    if (nextAccountId !== existing.accountId) {
      const targetAcc = await this.accounts.getAccountById(nextAccountId);
      if (!targetAcc) {
        throw new Error('Ví liên kết không tồn tại');
      }
      const available = targetAcc.availableBalance ?? targetAcc.balance;
      if (existing.currentAmount > available) {
        throw new Error('Số dư khả dụng ở ví mới không đủ để chuyển hũ tiết kiệm');
      }
    }

    const nextColor = input.color !== undefined ? input.color.trim() : existing.color;
    if (!/^#[0-9A-Fa-f]{6}$/.test(nextColor)) {
      throw new Error('Mã màu mục tiêu không hợp lệ');
    }
    const nextIcon = input.icon !== undefined ? input.icon.trim() || existing.icon : existing.icon;
    const now = new Date().toISOString();
    const nextCompletedAt =
      existing.currentAmount >= nextTarget ? existing.completedAt ?? now : null;

    await this.driver.run(
      `UPDATE saving_goals
       SET name = ?, target_amount = ?, icon = ?, color = ?, account_id = ?, completed_at = ?, updated_at = ?
       WHERE id = ?`,
      [nextName, nextTarget, nextIcon, nextColor, nextAccountId, nextCompletedAt, now, id]
    );

    const updated = await this.getGoalById(id);
    if (!updated) throw new Error('Không thể cập nhật mục tiêu tiết kiệm');
    return updated;
  }

  async allocateToGoal(
    id: string,
    amount: number
  ): Promise<{ goal: SavingGoalView; justCompleted: boolean; reward: RewardOutcome | null }> {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error('Số tiền nạp vào hũ phải là số nguyên dương');
    }

    const txResult = await this.driver.transaction(async (tx) => {
      const goal = await this.getGoalById(id, tx);
      if (!goal || goal.isArchived) {
        throw new Error('Không tìm thấy mục tiêu tiết kiệm');
      }

      const account = await this.accounts.getAccountById(goal.accountId, tx);
      if (!account) {
        throw new Error('Ví liên kết không tồn tại');
      }

      const available = account.availableBalance ?? account.balance;
      if (amount > available) {
        throw new Error('Số dư khả dụng trong ví không đủ để nạp vào hũ tiết kiệm');
      }

      const nextAmount = goal.currentAmount + amount;
      const reachedTarget = nextAmount >= goal.targetAmount;
      const justCompleted = reachedTarget && !goal.rewardClaimed;
      const now = new Date().toISOString();

      await tx.run(
        `UPDATE saving_goals
         SET current_amount = ?,
             completed_at = ?,
             reward_claimed = ?,
             updated_at = ?
         WHERE id = ?`,
        [
          nextAmount,
          reachedTarget ? goal.completedAt ?? now : null,
          justCompleted || goal.rewardClaimed ? 1 : 0,
          now,
          id,
        ]
      );

      let reward: RewardOutcome | null = null;
      if (justCompleted) {
        reward = await this.progression.grantBonusReward(GOAL_COMPLETE_XP, GOAL_COMPLETE_COINS, tx);
      }

      const updated = await this.getGoalById(id, tx);
      if (!updated) throw new Error('Không thể đọc lại hũ tiết kiệm');
      return { updated, accountType: account.type, justCompleted, reward };
    });

    const spec = getActiveCurrencySpec();
    const evt: OfficeJobEvent = {
      jobId: `job_goal_${crypto.randomUUID()}`,
      transactionId: id,
      txType: 'TRANSFER',
      amount,
      tier: txResult.justCompleted
        ? 'LARGE'
        : amount >= spec.tierLargeThreshold
          ? 'MEDIUM'
          : 'SMALL',
      carryVisual: txResult.justCompleted ? 'SUITCASE_CASH' : 'CASH_STACK',
      route: txResult.accountType === 'CASH' ? ['RECEPTION', 'VAULT'] : ['TREASURY', 'VAULT'],
      floatingText: {
        text: txResult.justCompleted
          ? t('sim.goalCompletedFloating')
          : t('sim.goalAllocateFloating', { amount: formatActiveMoney(amount) }),
        tone: 'INCOME',
      },
      createdAt: Date.now(),
    };
    this.bus?.emit(evt);

    return { goal: txResult.updated, justCompleted: txResult.justCompleted, reward: txResult.reward };
  }

  async withdrawFromGoal(id: string, amount: number): Promise<SavingGoalView> {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error('Số tiền rút từ hũ phải là số nguyên dương');
    }

    const goal = await this.getGoalById(id);
    if (!goal || goal.isArchived) {
      throw new Error('Không tìm thấy mục tiêu tiết kiệm');
    }
    if (amount > goal.currentAmount) {
      throw new Error('Số tiền rút vượt quá số dư hiện có trong hũ');
    }

    const nextAmount = goal.currentAmount - amount;
    const now = new Date().toISOString();
    const nextCompletedAt =
      nextAmount >= goal.targetAmount ? goal.completedAt ?? now : null;

    // Keep reward_claimed intact to prevent allocate/withdraw reward farming
    await this.driver.run(
      `UPDATE saving_goals
       SET current_amount = ?, completed_at = ?, updated_at = ?
       WHERE id = ?`,
      [nextAmount, nextCompletedAt, now, id]
    );

    const updated = await this.getGoalById(id);
    if (!updated) throw new Error('Không thể đọc lại hũ tiết kiệm');
    return updated;
  }

  async archiveOrDeleteGoal(id: string): Promise<void> {
    const res = await this.driver.run('DELETE FROM saving_goals WHERE id = ?', [id]);
    if (res.changes === 0) {
      throw new Error('Không tìm thấy mục tiêu tiết kiệm để xóa');
    }
  }
}
