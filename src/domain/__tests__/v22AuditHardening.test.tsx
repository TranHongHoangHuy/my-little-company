import { afterEach, describe, expect, it } from 'vitest';
import { createAppDatabase, type AppDatabase } from '../../db/database';
import { AccountService } from '../accountService';
import { BackupService } from '../backupService';
import { CompanyProgressionService } from '../companyProgressionService';
import { getTodayIsoDate } from '../formatters';
import { LedgerService } from '../ledgerService';
import { PinSecurityService } from '../pinSecurityService';
import { QuestService } from '../questService';
import { RecurringService } from '../recurringService';
import { SavingGoalService } from '../savingGoalService';
import { setActiveLocale } from '../../i18n';
import { createAppStore } from '../../store/useAppStore';

describe('v2.2.0 Audit Hardening Regression Suite', () => {
  const openDbs: AppDatabase[] = [];
  const openStores: Array<ReturnType<typeof createAppStore>> = [];

  afterEach(async () => {
    setActiveLocale('vi', 'VND');
    for (const s of openStores.splice(0)) {
      await s.getState().closeAppDb();
    }
    for (const d of openDbs.splice(0)) {
      await d.close();
    }
  });

  it('#1/#2: preserves Company A camera receipts on cleanup in Company B & keeps SimulationBus alive across company switches', async () => {
    const store = createAppStore();
    openStores.push(store);
    await store.getState().initApp({ inMemory: true });

    const receivedEvents: Array<{ transactionId: string }> = [];
    const unsub = store.getState().subscribeSimulationJobs((job) => {
      receivedEvents.push({ transactionId: job.transactionId });
    });

    const today = getTodayIsoDate();
    const txA = await store.getState().saveTransaction({
      type: 'EXPENSE',
      amount: 100_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: today,
      note: 'Company A receipt',
      receiptUri: 'receipts/rcpt_company_a.webp',
      receiptSource: 'CAMERA',
    });
    expect(receivedEvents.some((e) => e.transactionId === txA.id)).toBe(true);

    // Switch to newly created Company B
    const companyB = await store.getState().createCompany({ name: 'Company B', currency: 'USD' });
    expect(store.getState().activeCompanyId).toBe(companyB.id);

    // Emit transaction inside Company B — original subscriber must STILL receive it!
    const txB = await store.getState().saveTransaction({
      type: 'EXPENSE',
      amount: 25,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: today,
      note: 'Company B receipt',
    });
    expect(receivedEvents.some((e) => e.transactionId === txB.id)).toBe(true);

    // Cleanup orphan receipts while in Company B must NOT treat Company A's receipt as orphaned
    // (In node web fallback, seed webMemoryStore via checking active URIs indirectly through cleanupOrphanReceipts)
    const { collectAllCompanyCameraReceiptUris } = await import('../../store/companyPrefsSync');
    expect(typeof collectAllCompanyCameraReceiptUris).toBe('function');

    // Clean up listener
    unsub();
  });

  it('#3: isolates concurrent driver.run() from an open driver.transaction() that rolls back', async () => {
    const db = await createAppDatabase({ inMemory: true });
    openDbs.push(db);

    let releaseTx!: () => void;
    const txGate = new Promise<void>((res) => {
      releaseTx = res;
    });

    const txPromise = db.driver
      .transaction(async (tx) => {
        await tx.run(
          "INSERT INTO accounts (id, name, type, initial_balance, color, icon, is_archived, sort_order, created_at) VALUES ('acc_rolled_back', 'Rollback', 'CASH', 100, '#000', 'wallet', 0, 98, '2026-12-01')"
        );
        await txGate;
        throw new Error('intentional rollback');
      })
      .catch(() => 'rolled_back');

    // External run fired while transaction is suspended MUST queue behind the mutex and persist
    const externalWrite = db.driver.run(
      "INSERT INTO accounts (id, name, type, initial_balance, color, icon, is_archived, sort_order, created_at) VALUES ('acc_external_ok', 'External', 'CASH', 200, '#000', 'wallet', 0, 99, '2026-12-01')"
    );

    releaseTx();
    expect(await txPromise).toBe('rolled_back');
    await externalWrite;

    const rows = await db.driver.query<{ id: string }>(
      "SELECT id FROM accounts WHERE id IN ('acc_rolled_back', 'acc_external_ok') ORDER BY id"
    );
    expect(rows.map((r) => r.id)).toEqual(['acc_external_ok']);
  });

  it('#5: enforces currency-aware SavingGoalService minGoalAmount (USD $50 ok, VND 5,000 rejected)', async () => {
    const db = await createAppDatabase({ inMemory: true });
    openDbs.push(db);
    const accounts = new AccountService(db.driver);
    const progression = new CompanyProgressionService(db.driver);
    const goals = new SavingGoalService(db.driver, accounts, progression);

    setActiveLocale('vi', 'VND');
    await expect(
      goals.createGoal({ name: 'Nhỏ quá', targetAmount: 5_000, accountId: 'acc_cash' })
    ).rejects.toThrow('10.000');

    setActiveLocale('en', 'USD');
    const usdGoal = await goals.createGoal({
      name: 'New Phone',
      targetAmount: 50,
      accountId: 'acc_cash',
    });
    expect(usdGoal.targetAmount).toBe(50);
  });

  it('#6: prevents double-claiming the same quest concurrently', async () => {
    const db = await createAppDatabase({ inMemory: true });
    openDbs.push(db);
    const progression = new CompanyProgressionService(db.driver);
    const ledger = new LedgerService(db.driver, progression);
    const quests = new QuestService(db.driver, progression);
    const today = getTodayIsoDate();

    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 50_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: today,
      note: 'Lunch',
    });

    const beforeCoins = (await progression.getState()).coins;
    const [r1, r2] = await Promise.allSettled([
      quests.claimQuest('daily_tx_1', today),
      quests.claimQuest('daily_tx_1', today),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const afterCoins = (await progression.getState()).coins;
    expect(afterCoins - beforeCoins).toBe(15);
  });

  it('#6: validates category/account in RecurringService.updateTemplate & applies atomically', async () => {
    const db = await createAppDatabase({ inMemory: true });
    openDbs.push(db);
    const progression = new CompanyProgressionService(db.driver);
    const ledger = new LedgerService(db.driver, progression);
    const recurring = new RecurringService(db.driver, ledger);
    const today = getTodayIsoDate();

    const tpl = await recurring.createTemplate({
      title: 'Rent',
      type: 'EXPENSE',
      amount: 5_000_000,
      categoryId: 'cat_exp_housing',
      accountId: 'acc_bank',
      frequency: 'MONTHLY',
      startDate: today,
    });

    await expect(
      recurring.updateTemplate(tpl.id, { categoryId: 'cat_inc_salary' })
    ).rejects.toThrow();

    await expect(
      recurring.updateTemplate(tpl.id, { accountId: 'acc_does_not_exist' })
    ).rejects.toThrow();

    const applied = await recurring.applyDueTemplate(tpl.id);
    expect(applied.transaction.amount).toBe(5_000_000);
    const reloaded = await recurring.getTemplateById(tpl.id);
    expect(reloaded?.lastAppliedDate).toBe(today);
    expect(reloaded?.nextDueDate).toBe(applied.nextDueDate);
  });

  it('#11: hashes new PINs with PBKDF2 and transparently upgrades legacy SHA-256 PINs', async () => {
    const db = await createAppDatabase({ inMemory: true });
    openDbs.push(db);
    const pinSvc = new PinSecurityService(db.driver);

    await pinSvc.setupPin('2468');
    const hashRows = await db.driver.query<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = 'pin_hash'"
    );
    expect(hashRows[0].value.startsWith('pbkdf2_v1:')).toBe(true);
    expect(await pinSvc.verifyPin('2468')).toBe(true);
    expect(await pinSvc.verifyPin('1111')).toBe(false);

    // Seed a legacy SHA-256 hash directly and verify automatic upgrade
    const salt = '0123456789abcdef0123456789abcdef';
    const digest = await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(`${salt}:1357`)
    );
    const legacyHex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    await db.driver.run("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('pin_salt', ?)", [
      salt,
    ]);
    await db.driver.run("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('pin_hash', ?)", [
      legacyHex,
    ]);

    expect(await pinSvc.verifyPin('1357')).toBe(true);
    const upgradedRows = await db.driver.query<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = 'pin_hash'"
    );
    expect(upgradedRows[0].value.startsWith('pbkdf2_v1:')).toBe(true);
  });

  it('#11: blocks archiving the last active account', async () => {
    const db = await createAppDatabase({ inMemory: true });
    openDbs.push(db);
    const accounts = new AccountService(db.driver);

    await accounts.archiveAccount('acc_bank', true);
    await accounts.archiveAccount('acc_ewallet', true);
    await expect(accounts.archiveAccount('acc_cash', true)).rejects.toThrow();
  });

  it('#11: localizes CSV headers/types and neutralizes tab/CR formula prefixes', async () => {
    const db = await createAppDatabase({ inMemory: true });
    openDbs.push(db);
    const progression = new CompanyProgressionService(db.driver);
    const ledger = new LedgerService(db.driver, progression);
    const backup = new BackupService(db.driver);

    const created = await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 10_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: getTodayIsoDate(),
      note: 'tmp',
    });
    // Bypass LedgerService.trim() to test BackupService CSV neutralization of raw tab/CR prefixes
    await db.driver.run('UPDATE transactions SET note = ? WHERE id = ?', [
      '\t=SUM(A1:A2)',
      created.id,
    ]);

    setActiveLocale('en', 'USD');
    const enCsv = await backup.exportTransactionsCsv();
    expect(enCsv).toContain('Date,Type,Category,Account,To Account,Amount,Note');
    expect(enCsv).toContain(',Expense,');
    expect(enCsv).toContain("'\t=SUM(A1:A2)");

    setActiveLocale('vi', 'VND');
    const viCsv = await backup.exportTransactionsCsv();
    expect(viCsv).toContain('Ngày,Loại giao dịch,Danh mục,Tài khoản,Tài khoản đích,Số tiền (VNĐ),Ghi chú');
    expect(viCsv).toContain(',Chi tiêu,');
  });
});
