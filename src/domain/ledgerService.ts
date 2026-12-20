import type { ISqliteDriver, SqlParam } from '../db/types';
import type { CompanyProgressionService } from './companyProgressionService';
import {
  getMonthDateBounds,
  getTodayIsoDate,
  isValidIsoDate,
  isValidMonthKey,
  removeVietnameseTones,
} from './formatters';
import type { SimulationBus } from './simulationBus';
import { mapTransactionToOfficeJob } from './simulationMapper';
import type { StaffStatsService } from './staffStatsService';
import { normalizeTags } from './quickTemplateService';
import type {
  AccountType,
  Category,
  CategoryType,
  DailyTransactionGroup,
  ReceiptSource,
  TransactionRecord,
  TransactionType,
} from './types';

export interface TransactionInput {
  type: TransactionType;
  amount: number;
  categoryId?: string | null;
  accountId: string;
  toAccountId?: string | null;
  txDate: string;
  note?: string;
  receiptUri?: string | null;
  receiptSource?: ReceiptSource | null;
  tags?: string[];
  splitGroupId?: string | null;
}

export interface TransactionFilter {
  scope?: 'MONTH' | 'ALL';
  monthKey?: string;
  accountId?: string;
  categoryId?: string;
  txType?: TransactionType;
  tag?: string;
  hasReceiptOnly?: boolean;
  searchQuery?: string;
}

interface CategoryRow {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  is_default: number;
  sort_order: number;
  is_archived?: number;
}

interface TransactionJoinRow {
  id: string;
  type: TransactionType;
  amount: number;
  category_id: string | null;
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
  account_id: string;
  account_name: string;
  account_type: AccountType;
  to_account_id: string | null;
  to_account_name: string | null;
  to_account_type: AccountType | null;
  tx_date: string;
  note: string;
  receipt_uri: string | null;
  receipt_source: ReceiptSource | null;
  tags_json?: string | null;
  split_group_id?: string | null;
  created_at: string;
  updated_at: string;
}

const TX_SELECT_SQL = `
  SELECT
    t.id, t.type, t.amount,
    t.category_id, c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
    t.account_id, a.name AS account_name, a.type AS account_type,
    t.to_account_id, ta.name AS to_account_name, ta.type AS to_account_type,
    t.tx_date, t.note, t.receipt_uri, t.receipt_source, t.tags_json, t.split_group_id, t.created_at, t.updated_at
  FROM transactions t
  JOIN accounts a ON a.id = t.account_id
  LEFT JOIN accounts ta ON ta.id = t.to_account_id
  LEFT JOIN categories c ON c.id = t.category_id
`;

function parseTagsColumn(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeTags(parsed.map(String)) : [];
  } catch {
    return [];
  }
}

function mapTxRow(row: TransactionJoinRow): TransactionRecord {
  return {
    id: row.id,
    type: row.type,
    amount: Number(row.amount),
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryColor: row.category_color,
    accountId: row.account_id,
    accountName: row.account_name,
    accountType: row.account_type,
    toAccountId: row.to_account_id,
    toAccountName: row.to_account_name,
    toAccountType: row.to_account_type,
    txDate: row.tx_date,
    note: row.note,
    receiptUri: row.receipt_uri ?? null,
    receiptSource: row.receipt_source ?? null,
    tags: parseTagsColumn(row.tags_json),
    splitGroupId: row.split_group_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class LedgerService {
  constructor(
    private driver: ISqliteDriver,
    private progression: CompanyProgressionService,
    private bus?: SimulationBus,
    private staffStats?: StaffStatsService
  ) {}

  async listCategories(type?: CategoryType, includeArchived = false): Promise<Category[]> {
    const clauses: string[] = [];
    const params: SqlParam[] = [];
    if (type) {
      clauses.push('type = ?');
      params.push(type);
    }
    if (!includeArchived) {
      clauses.push('is_archived = 0');
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.driver.query<CategoryRow>(
      `SELECT id, name, type, icon, color, is_default, sort_order, is_archived
       FROM categories ${whereSql} ORDER BY type ASC, sort_order ASC`,
      params
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      icon: r.icon,
      color: r.color,
      isDefault: Number(r.is_default) === 1,
      sortOrder: Number(r.sort_order),
      isArchived: Number(r.is_archived ?? 0) === 1,
    }));
  }

  private async validateAndNormalize(
    input: TransactionInput,
    db: ISqliteDriver = this.driver
  ): Promise<{
    type: TransactionType;
    amount: number;
    categoryId: string | null;
    accountId: string;
    toAccountId: string | null;
    txDate: string;
    note: string;
    searchText: string;
    receiptUri: string | null;
    receiptSource: ReceiptSource | null;
    tags: string[];
    splitGroupId: string | null;
  }> {
    if (
      !Number.isSafeInteger(input.amount) ||
      input.amount < 1 ||
      input.amount > 999_999_999_999
    ) {
      throw new Error('Số tiền phải là số nguyên VNĐ từ 1 đến 999.999.999.999');
    }

    if (!isValidIsoDate(input.txDate)) {
      throw new Error('Ngày giao dịch không hợp lệ');
    }

    const srcAccRows = await db.query<{ id: string; name: string }>(
      'SELECT id, name FROM accounts WHERE id = ?',
      [input.accountId]
    );
    if (srcAccRows.length === 0) {
      throw new Error('Tài khoản nguồn không tồn tại');
    }
    const srcAccountName = srcAccRows[0].name;

    let toAccountId: string | null = null;
    let toAccountName = '';
    let categoryId: string | null = null;
    let categoryName = 'chuyen khoan noi bo';

    if (input.type === 'TRANSFER') {
      if (!input.toAccountId) {
        throw new Error('Chuyển khoản nội bộ phải chọn tài khoản đích');
      }
      if (input.toAccountId === input.accountId) {
        throw new Error('Tài khoản nguồn và tài khoản đích không được trùng nhau');
      }
      const dstRows = await db.query<{ id: string; name: string }>(
        'SELECT id, name FROM accounts WHERE id = ?',
        [input.toAccountId]
      );
      if (dstRows.length === 0) {
        throw new Error('Tài khoản đích không tồn tại');
      }
      toAccountId = input.toAccountId;
      toAccountName = dstRows[0].name;
      categoryId = null;
    } else {
      if (!input.categoryId) {
        throw new Error('Giao dịch thu/chi phải có danh mục');
      }
      const catRows = await db.query<{ id: string; name: string; type: CategoryType }>(
        'SELECT id, name, type FROM categories WHERE id = ?',
        [input.categoryId]
      );
      if (catRows.length === 0) {
        throw new Error('Danh mục không tồn tại');
      }
      if (catRows[0].type !== input.type) {
        throw new Error('Danh mục không khớp loại giao dịch');
      }
      categoryId = catRows[0].id;
      categoryName = catRows[0].name;
      toAccountId = null;
    }

    const note = (input.note ?? '').trim();
    const tags = normalizeTags(input.tags);
    const splitGroupId = input.splitGroupId ? input.splitGroupId.trim() || null : null;
    const receiptUri = input.receiptUri ? input.receiptUri.trim() || null : null;
    const receiptSource: ReceiptSource | null =
      receiptUri && (input.receiptSource === 'CAMERA' || input.receiptSource === 'GALLERY')
        ? input.receiptSource
        : null;
    const searchText = removeVietnameseTones(
      [
        categoryName,
        srcAccountName,
        toAccountName,
        note,
        ...tags.map((tag) => `#${tag}`),
        String(input.amount),
      ].join(' ')
    );

    return {
      type: input.type,
      amount: input.amount,
      categoryId,
      accountId: input.accountId,
      toAccountId,
      txDate: input.txDate,
      note,
      searchText,
      receiptUri: receiptSource ? receiptUri : null,
      receiptSource,
      tags,
      splitGroupId,
    };
  }

  async getTransactionById(
    id: string,
    db: ISqliteDriver = this.driver
  ): Promise<TransactionRecord | null> {
    const rows = await db.query<TransactionJoinRow>(
      `${TX_SELECT_SQL} WHERE t.id = ?`,
      [id]
    );
    return rows.length > 0 ? mapTxRow(rows[0]) : null;
  }

  async createTransaction(
    input: TransactionInput,
    options?: {
      tx?: ISqliteDriver;
      deferSideEffects?: boolean;
      preferredStaffId?: string;
      suppressSimulationEmit?: boolean;
    }
  ): Promise<TransactionRecord> {
    const parentTx = options?.tx;
    const executeInsert = async (tx: ISqliteDriver): Promise<TransactionRecord> => {
      const clean = await this.validateAndNormalize(input, tx);
      const id = `tx_${crypto.randomUUID()}`;
      const now = new Date().toISOString();

      await tx.run(
        `INSERT INTO transactions
         (id, type, amount, category_id, account_id, to_account_id, tx_date, note, search_text, receipt_uri, receipt_source, tags_json, split_group_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          clean.type,
          clean.amount,
          clean.categoryId,
          clean.accountId,
          clean.toAccountId,
          clean.txDate,
          clean.note,
          clean.searchText,
          clean.receiptUri,
          clean.receiptSource,
          JSON.stringify(clean.tags),
          clean.splitGroupId,
          now,
          now,
        ]
      );

      await tx.run(
        'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
        ['last_account_id', clean.accountId]
      );
      if (clean.type === 'EXPENSE' && clean.categoryId) {
        await tx.run(
          'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
          ['last_expense_category_id', clean.categoryId]
        );
      } else if (clean.type === 'INCOME' && clean.categoryId) {
        await tx.run(
          'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
          ['last_income_category_id', clean.categoryId]
        );
      }

      if (parentTx) {
        await this.progression.rewardTransactionRecorded(getTodayIsoDate(), tx);
      }

      const created = await this.getTransactionById(id, tx);
      if (!created) throw new Error('Không thể đọc lại giao dịch vừa tạo');
      return created;
    };

    const created = parentTx
      ? await executeInsert(parentTx)
      : await this.driver.transaction(executeInsert);

    if (!parentTx) {
      await this.progression.rewardTransactionRecorded(getTodayIsoDate());
    }

    if (!options?.deferSideEffects) {
      const job = mapTransactionToOfficeJob(created, options?.preferredStaffId);
      if (this.staffStats) {
        const assignedStaffId = await this.staffStats.recordForOfficeJob(job);
        if (!job.preferredStaffId) {
          job.preferredStaffId = assignedStaffId;
        }
      }
      if (!options?.suppressSimulationEmit) {
        this.bus?.emit(job);
      }
    }
    return created;
  }

  async finalizeTransactionSideEffects(txRecord: TransactionRecord): Promise<void> {
    const job = mapTransactionToOfficeJob(txRecord);
    if (this.staffStats) {
      await this.staffStats.recordForOfficeJob(job);
    }
    this.bus?.emit(job);
  }

  async updateTransaction(id: string, input: TransactionInput): Promise<TransactionRecord> {
    const existing = await this.getTransactionById(id);
    if (!existing) {
      throw new Error('Không tìm thấy giao dịch để chỉnh sửa');
    }

    const clean = await this.validateAndNormalize(input);
    const now = new Date().toISOString();

    await this.driver.run(
      `UPDATE transactions
       SET type = ?, amount = ?, category_id = ?, account_id = ?, to_account_id = ?, tx_date = ?, note = ?, search_text = ?, receipt_uri = ?, receipt_source = ?, tags_json = ?, split_group_id = ?, updated_at = ?
       WHERE id = ?`,
      [
        clean.type,
        clean.amount,
        clean.categoryId,
        clean.accountId,
        clean.toAccountId,
        clean.txDate,
        clean.note,
        clean.searchText,
        clean.receiptUri,
        clean.receiptSource,
        JSON.stringify(clean.tags),
        clean.splitGroupId,
        now,
        id,
      ]
    );

    const updated = await this.getTransactionById(id);
    if (!updated) throw new Error('Không thể đọc lại giao dịch sau khi sửa');
    return updated;
  }

  async deleteTransaction(id: string): Promise<void> {
    const res = await this.driver.run('DELETE FROM transactions WHERE id = ?', [id]);
    if (res.changes === 0) {
      throw new Error('Không tìm thấy giao dịch để xóa');
    }
  }

  async listActiveCameraReceiptUris(): Promise<string[]> {
    const rows = await this.driver.query<{ receipt_uri: string }>(
      "SELECT DISTINCT receipt_uri FROM transactions WHERE receipt_source = 'CAMERA' AND receipt_uri IS NOT NULL AND receipt_uri != ''"
    );
    return rows.map((r) => r.receipt_uri);
  }

  async createSplitTransactions(parts: TransactionInput[]): Promise<TransactionRecord[]> {
    if (parts.length < 2) {
      throw new Error('Hóa đơn tách phải có ít nhất 2 dòng');
    }
    const splitGroupId = `split_${crypto.randomUUID()}`;
    const created: TransactionRecord[] = [];
    await this.driver.transaction(async (tx) => {
      for (const part of parts) {
        const rec = await this.createTransaction(
          { ...part, splitGroupId },
          { tx, deferSideEffects: true }
        );
        created.push(rec);
      }
    });
    if (created.length > 0) {
      await this.finalizeTransactionSideEffects(created[0]);
    }
    return created;
  }

  async listRecentTags(limit = 16): Promise<string[]> {
    const rows = await this.driver.query<{ tags_json: string }>(
      "SELECT tags_json FROM transactions WHERE tags_json IS NOT NULL AND tags_json != '[]' ORDER BY tx_date DESC, created_at DESC LIMIT 80"
    );
    const counts = new Map<string, { display: string; count: number }>();
    for (const r of rows) {
      for (const tag of parseTagsColumn(r.tags_json)) {
        const key = tag.toLowerCase();
        const prev = counts.get(key);
        if (prev) prev.count += 1;
        else counts.set(key, { display: tag, count: 1 });
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, limit)
      .map((item) => item.display);
  }

  async findTransactionsWithReceipts(query: string, limit = 5): Promise<TransactionRecord[]> {
    const clauses: string[] = ["t.receipt_uri IS NOT NULL AND t.receipt_uri != ''"];
    const params: SqlParam[] = [];
    const norm = removeVietnameseTones(query).trim();
    if (norm.length > 0) {
      clauses.push('t.search_text LIKE ?');
      params.push(`%${norm}%`);
    }
    const rows = await this.driver.query<TransactionJoinRow>(
      `${TX_SELECT_SQL} WHERE ${clauses.join(' AND ')} ORDER BY t.tx_date DESC, t.created_at DESC LIMIT ?`,
      [...params, limit]
    );
    return rows.map(mapTxRow);
  }

  async queryTransactions(filter: TransactionFilter = {}): Promise<DailyTransactionGroup[]> {
    const clauses: string[] = [];
    const params: SqlParam[] = [];

    if (filter.scope !== 'ALL' && filter.monthKey) {
      if (!isValidMonthKey(filter.monthKey)) {
        throw new Error(`Tháng lọc không hợp lệ: ${filter.monthKey}`);
      }
      const { startDate, endDateExclusive } = getMonthDateBounds(filter.monthKey);
      clauses.push('t.tx_date >= ? AND t.tx_date < ?');
      params.push(startDate, endDateExclusive);
    }

    if (filter.accountId) {
      clauses.push('(t.account_id = ? OR t.to_account_id = ?)');
      params.push(filter.accountId, filter.accountId);
    }

    if (filter.categoryId) {
      clauses.push('t.category_id = ?');
      params.push(filter.categoryId);
    }

    if (filter.txType) {
      clauses.push('t.type = ?');
      params.push(filter.txType);
    }

    if (filter.hasReceiptOnly) {
      clauses.push("t.receipt_uri IS NOT NULL AND t.receipt_uri != ''");
    }

    if (filter.tag && filter.tag.trim().length > 0) {
      const cleanTag = removeVietnameseTones(filter.tag.trim().replace(/^#+/, ''));
      clauses.push('t.search_text LIKE ?');
      params.push(`%#${cleanTag}%`);
    }

    if (filter.searchQuery && filter.searchQuery.trim().length > 0) {
      const normalized = removeVietnameseTones(filter.searchQuery);
      clauses.push('t.search_text LIKE ?');
      params.push(`%${normalized}%`);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.driver.query<TransactionJoinRow>(
      `${TX_SELECT_SQL} ${whereSql} ORDER BY t.tx_date DESC, t.created_at DESC, t.rowid DESC`,
      params
    );

    const groupMap = new Map<string, DailyTransactionGroup>();
    for (const row of rows) {
      const tx = mapTxRow(row);
      let group = groupMap.get(tx.txDate);
      if (!group) {
        group = {
          date: tx.txDate,
          dailyIncome: 0,
          dailyExpense: 0,
          items: [],
        };
        groupMap.set(tx.txDate, group);
      }
      if (tx.type === 'INCOME') {
        group.dailyIncome += tx.amount;
      } else if (tx.type === 'EXPENSE') {
        group.dailyExpense += tx.amount;
      }
      group.items.push(tx);
    }

    return Array.from(groupMap.values());
  }
}
