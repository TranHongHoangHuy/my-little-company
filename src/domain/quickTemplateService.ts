import type { ISqliteDriver } from '../db/types';
import type { QuickTemplate, TransactionType } from './types';

interface QuickTemplateRow {
  id: string;
  title: string;
  type: TransactionType;
  amount: number;
  category_id: string | null;
  account_id: string;
  to_account_id: string | null;
  note: string;
  tags_json: string;
  sort_order: number;
  created_at: string;
}

export interface QuickTemplateInput {
  title: string;
  type: TransactionType;
  amount: number;
  categoryId?: string | null;
  accountId: string;
  toAccountId?: string | null;
  note?: string;
  tags?: string[];
}

export function normalizeTags(tags?: string[]): string[] {
  if (!tags || tags.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const clean = raw.trim().replace(/^#+/, '').replace(/\s+/g, '');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean.slice(0, 24));
    if (out.length >= 6) break;
  }
  return out;
}

function parseTagsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeTags(parsed.map(String)) : [];
  } catch {
    return [];
  }
}

export class QuickTemplateService {
  constructor(private driver: ISqliteDriver) {}

  async listTemplates(): Promise<QuickTemplate[]> {
    const rows = await this.driver.query<QuickTemplateRow>(
      `SELECT id, title, type, amount, category_id, account_id, to_account_id, note, tags_json, sort_order, created_at
       FROM quick_templates
       ORDER BY sort_order ASC, created_at DESC`
    );
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      type: r.type,
      amount: Number(r.amount),
      categoryId: r.category_id,
      accountId: r.account_id,
      toAccountId: r.to_account_id,
      note: r.note ?? '',
      tags: parseTagsJson(r.tags_json),
      sortOrder: Number(r.sort_order ?? 0),
      createdAt: r.created_at,
    }));
  }

  async createTemplate(input: QuickTemplateInput): Promise<QuickTemplate> {
    const title = input.title.trim().slice(0, 32);
    if (!title) {
      throw new Error('Tên mẫu ghi nhanh không được để trống');
    }
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
      throw new Error('Số tiền mẫu phải lớn hơn 0');
    }
    const id = `tpl_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const tags = normalizeTags(input.tags);
    const maxRows = await this.driver.query<{ max_sort: number }>(
      'SELECT COALESCE(MAX(sort_order), -1) AS max_sort FROM quick_templates'
    );
    const sortOrder = Number(maxRows[0]?.max_sort ?? -1) + 1;

    await this.driver.run(
      `INSERT INTO quick_templates
       (id, title, type, amount, category_id, account_id, to_account_id, note, tags_json, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        title,
        input.type,
        input.amount,
        input.categoryId ?? null,
        input.accountId,
        input.toAccountId ?? null,
        (input.note ?? '').trim(),
        JSON.stringify(tags),
        sortOrder,
        now,
      ]
    );

    return {
      id,
      title,
      type: input.type,
      amount: input.amount,
      categoryId: input.categoryId ?? null,
      accountId: input.accountId,
      toAccountId: input.toAccountId ?? null,
      note: (input.note ?? '').trim(),
      tags,
      sortOrder,
      createdAt: now,
    };
  }

  async deleteTemplate(id: string): Promise<void> {
    await this.driver.run('DELETE FROM quick_templates WHERE id = ?', [id]);
  }
}
