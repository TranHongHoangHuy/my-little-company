import type { ISqliteDriver } from '../db/types';
import { removeVietnameseTones } from './formatters';
import type { MerchantCategoryRule } from './types';

interface RuleRow {
  merchant_key: string;
  merchant_display: string;
  category_id: string;
  hit_count: number;
  updated_at: string;
}

export function normalizeMerchantKey(raw: string): string {
  return removeVietnameseTones(raw)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
}

export class MerchantLearningService {
  constructor(private driver: ISqliteDriver) {}

  async learnRule(merchantDisplay: string, categoryId: string): Promise<MerchantCategoryRule | null> {
    const cleanDisplay = merchantDisplay.trim().slice(0, 64);
    const key = normalizeMerchantKey(cleanDisplay);
    if (key.length < 2 || !categoryId) return null;

    const now = new Date().toISOString();
    await this.driver.run(
      `INSERT INTO merchant_category_rules (merchant_key, merchant_display, category_id, hit_count, updated_at)
       VALUES (?, ?, ?, 1, ?)
       ON CONFLICT(merchant_key) DO UPDATE SET
         merchant_display = excluded.merchant_display,
         category_id = excluded.category_id,
         hit_count = merchant_category_rules.hit_count + 1,
         updated_at = excluded.updated_at`,
      [key, cleanDisplay, categoryId, now]
    );

    const rows = await this.driver.query<RuleRow>(
      'SELECT merchant_key, merchant_display, category_id, hit_count, updated_at FROM merchant_category_rules WHERE merchant_key = ?',
      [key]
    );
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      merchantKey: r.merchant_key,
      merchantDisplay: r.merchant_display,
      categoryId: r.category_id,
      hitCount: Number(r.hit_count),
      updatedAt: r.updated_at,
    };
  }

  async findLearnedCategory(merchantOrNote: string): Promise<MerchantCategoryRule | null> {
    const key = normalizeMerchantKey(merchantOrNote);
    if (key.length < 2) return null;

    const exact = await this.driver.query<RuleRow>(
      'SELECT merchant_key, merchant_display, category_id, hit_count, updated_at FROM merchant_category_rules WHERE merchant_key = ?',
      [key]
    );
    if (exact.length > 0) {
      const r = exact[0];
      return {
        merchantKey: r.merchant_key,
        merchantDisplay: r.merchant_display,
        categoryId: r.category_id,
        hitCount: Number(r.hit_count),
        updatedAt: r.updated_at,
      };
    }

    const all = await this.listRules();
    const matched = all.find(
      (rule) =>
        rule.merchantKey.length >= 3 &&
        (key.includes(rule.merchantKey) || rule.merchantKey.includes(key))
    );
    return matched ?? null;
  }

  async listRules(): Promise<MerchantCategoryRule[]> {
    const rows = await this.driver.query<RuleRow>(
      'SELECT merchant_key, merchant_display, category_id, hit_count, updated_at FROM merchant_category_rules ORDER BY hit_count DESC, updated_at DESC'
    );
    return rows.map((r) => ({
      merchantKey: r.merchant_key,
      merchantDisplay: r.merchant_display,
      categoryId: r.category_id,
      hitCount: Number(r.hit_count),
      updatedAt: r.updated_at,
    }));
  }

  async deleteRule(merchantKey: string): Promise<void> {
    await this.driver.run('DELETE FROM merchant_category_rules WHERE merchant_key = ?', [
      merchantKey,
    ]);
  }
}
