import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppDatabase, type AppDatabase } from '../database';

describe('AppDatabase migrations & seed', () => {
  let db: AppDatabase;

  beforeEach(async () => {
    db = await createAppDatabase({ inMemory: true });
  });

  afterEach(async () => {
    await db.close();
  });

  it('seeds 3 default accounts, 6 income categories, 9 expense categories, and level 1 company state', async () => {
    const accounts = await db.driver.query<{ id: string; name: string; type: string }>(
      'SELECT id, name, type FROM accounts ORDER BY sort_order'
    );
    expect(accounts).toEqual([
      { id: 'acc_cash', name: 'Tiền mặt', type: 'CASH' },
      { id: 'acc_bank', name: 'Ngân hàng', type: 'BANK' },
      { id: 'acc_ewallet', name: 'Ví điện tử', type: 'EWALLET' },
    ]);

    const incCats = await db.driver.query<{ name: string }>(
      "SELECT name FROM categories WHERE type = 'INCOME' ORDER BY sort_order"
    );
    expect(incCats.map((c) => c.name)).toEqual([
      'Lương',
      'Thưởng',
      'Kinh doanh',
      'Đầu tư',
      'Tiền được tặng',
      'Thu nhập khác',
    ]);

    const expCats = await db.driver.query<{ name: string }>(
      "SELECT name FROM categories WHERE type = 'EXPENSE' ORDER BY sort_order"
    );
    expect(expCats.map((c) => c.name)).toEqual([
      'Ăn uống',
      'Mua sắm',
      'Đi lại',
      'Hóa đơn',
      'Giải trí',
      'Nhà cửa',
      'Giáo dục',
      'Y tế',
      'Chi tiêu khác',
    ]);

    const company = await db.driver.query<{ level: number; xp: number; coins: number }>(
      'SELECT level, xp, coins FROM company_state WHERE id = 1'
    );
    expect(company).toEqual([{ level: 1, xp: 0, coins: 100 }]);
  });

  it('rolls back failed transactions cleanly', async () => {
    await expect(
      db.driver.transaction(async () => {
        await db.driver.run(
          "INSERT INTO accounts (id, name, type, initial_balance, color, icon, is_archived, sort_order, created_at) VALUES ('acc_tmp', 'Tạm', 'CASH', 50000, '#000', 'wallet', 0, 99, '2026-12-02')"
        );
        throw new Error('force rollback');
      })
    ).rejects.toThrow('force rollback');

    const rows = await db.driver.query<{ id: string }>(
      "SELECT id FROM accounts WHERE id = 'acc_tmp'"
    );
    expect(rows).toHaveLength(0);
  });
});
