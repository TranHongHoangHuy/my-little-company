import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppDatabase, type AppDatabase } from '../../db/database';
import {
  COMPANY_LEVELS,
  CompanyProgressionService,
  resolveLevelFromXp,
} from '../companyProgressionService';
import { SimulationBus } from '../simulationBus';
import { getAnimationTier, mapTransactionToOfficeJob } from '../simulationMapper';
import type { OfficeJobEvent, TransactionRecord } from '../types';

function makeTx(overrides: Partial<TransactionRecord>): TransactionRecord {
  return {
    id: 'tx_1',
    type: 'EXPENSE',
    amount: 50_000,
    categoryId: 'cat_exp_food',
    categoryName: 'Ăn uống',
    categoryIcon: 'utensils',
    categoryColor: '#F43F5E',
    accountId: 'acc_cash',
    accountName: 'Tiền mặt',
    accountType: 'CASH',
    toAccountId: null,
    toAccountName: null,
    toAccountType: null,
    txDate: '2026-12-02',
    note: '',
    createdAt: '2026-12-02T00:00:00Z',
    updatedAt: '2026-12-02T00:00:00Z',
    ...overrides,
  };
}

describe('SimulationMapper & SimulationBus', () => {
  it('classifies animation tiers at exact boundaries', () => {
    expect(getAnimationTier(99_999)).toBe('SMALL');
    expect(getAnimationTier(100_000)).toBe('MEDIUM');
    expect(getAnimationTier(999_999)).toBe('MEDIUM');
    expect(getAnimationTier(1_000_000)).toBe('LARGE');
  });

  it('maps Cash Income, Digital Expense, Cash->Bank Transfer, and Digital->Digital Transfer routes', () => {
    const cashIncome = mapTransactionToOfficeJob(
      makeTx({ type: 'INCOME', amount: 500_000, accountType: 'CASH' })
    );
    expect(cashIncome.route).toEqual(['RECEPTION', 'ACCOUNTING', 'VAULT']);
    expect(cashIncome.carryVisual).toBe('CASH_STACK');
    expect(cashIncome.floatingText).toEqual({ text: '+500.000 đ', tone: 'INCOME' });

    const bankExpense = mapTransactionToOfficeJob(
      makeTx({ type: 'EXPENSE', amount: 250_000, accountType: 'BANK' })
    );
    expect(bankExpense.route).toEqual(['TREASURY', 'ACCOUNTING', 'RECEPTION', 'EXIT']);
    expect(bankExpense.carryVisual).toBe('DIGITAL_DOC');

    const cashToBank = mapTransactionToOfficeJob(
      makeTx({
        type: 'TRANSFER',
        amount: 2_000_000,
        accountType: 'CASH',
        toAccountType: 'BANK',
      })
    );
    expect(cashToBank.route).toEqual(['VAULT', 'TREASURY']);
    expect(cashToBank.carryVisual).toBe('SUITCASE_CASH');

    const bankToEwallet = mapTransactionToOfficeJob(
      makeTx({
        type: 'TRANSFER',
        amount: 300_000,
        accountType: 'BANK',
        toAccountType: 'EWALLET',
      })
    );
    expect(bankToEwallet.route).toEqual(['ACCOUNTING', 'TREASURY']);
    expect(bankToEwallet.carryVisual).toBe('DIGITAL_DOC');
  });

  it('supports subscribe and unsubscribe synchronously on SimulationBus', () => {
    const bus = new SimulationBus();
    const received: OfficeJobEvent[] = [];
    const unsub = bus.subscribe((evt) => received.push(evt));

    const job = mapTransactionToOfficeJob(makeTx({ amount: 35_000 }));
    bus.emit(job);
    expect(received).toHaveLength(1);

    unsub();
    bus.emit(job);
    expect(received).toHaveLength(1);
  });
});

describe('CompanyProgressionService levels & rewards', () => {
  let db: AppDatabase;
  let progression: CompanyProgressionService;

  beforeEach(async () => {
    db = await createAppDatabase({ inMemory: true });
    progression = new CompanyProgressionService(db.driver);
  });

  afterEach(async () => {
    await db.close();
  });

  it('resolves all 7 company levels at exact XP thresholds', () => {
    expect(resolveLevelFromXp(0)).toEqual(COMPANY_LEVELS[0]);
    expect(resolveLevelFromXp(149).level).toBe(1);
    expect(resolveLevelFromXp(150).level).toBe(2);
    expect(resolveLevelFromXp(400).level).toBe(3);
    expect(resolveLevelFromXp(800).level).toBe(4);
    expect(resolveLevelFromXp(1500).level).toBe(5);
    expect(resolveLevelFromXp(2600).level).toBe(6);
    expect(resolveLevelFromXp(4000).level).toBe(7);
  });

  it('rejects invalid date or monthKey formats', async () => {
    await expect(progression.rewardTransactionRecorded('2026-02-30')).rejects.toThrow();
    await expect(progression.rewardMonthlyReportView('2026-13')).rejects.toThrow();
  });

  it('sets nextLevelXp at Level 5 and sets nextLevelXp to null at Level 7 Financial Empire', async () => {
    await db.driver.run('UPDATE company_state SET level = 5, xp = 1600 WHERE id = 1');
    const state5 = await progression.getState();
    expect(state5.level).toBe(5);
    expect(state5.levelTitle).toBe('Headquarters');
    expect(state5.nextLevelXp).toBe(2600);
    expect(state5.maxStaff).toBe(10);

    await db.driver.run('UPDATE company_state SET level = 7, xp = 4200 WHERE id = 1');
    const state7 = await progression.getState();
    expect(state7.level).toBe(7);
    expect(state7.levelTitle).toBe('Financial Empire');
    expect(state7.nextLevelXp).toBeNull();
    expect(state7.maxStaff).toBe(10);
  });
});
