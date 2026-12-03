import type { ISqliteDriver, SqlParam } from '../db/types';
import type { Category, CategoryType } from './types';

interface CategoryRow {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  is_default: number;
  sort_order: number;
  is_archived: number;
}

const DEFAULT_COLORS: Record<CategoryType, string> = {
  INCOME: '#16A34A',
  EXPENSE: '#E11D48',
};

const DEFAULT_ICONS: Record<CategoryType, string> = {
  INCOME: 'plus-circle',
  EXPENSE: 'wallet',
};

function mapCategoryRow(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
    isDefault: Number(row.is_default) === 1,
    sortOrder: Number(row.sort_order),
    isArchived: Number(row.is_archived ?? 0) === 1,
  };
}

export class CategoryService {
  constructor(private driver: ISqliteDriver) {}

  async listCategories(options?: {
    type?: CategoryType;
    includeArchived?: boolean;
  }): Promise<Category[]> {
    const clauses: string[] = [];
    const params: SqlParam[] = [];
    if (options?.type) {
      clauses.push('type = ?');
      params.push(options.type);
    }
    if (!options?.includeArchived) {
      clauses.push('is_archived = 0');
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.driver.query<CategoryRow>(
      `SELECT id, name, type, icon, color, is_default, sort_order, is_archived
       FROM categories ${whereSql} ORDER BY type ASC, sort_order ASC`,
      params
    );
    return rows.map(mapCategoryRow);
  }

  async createCategory(input: {
    name: string;
    type: CategoryType;
    icon?: string;
    color?: string;
  }): Promise<Category> {
    const name = input.name.trim();
    if (!name || name.length > 40) {
      throw new Error('Tên danh mục phải từ 1 đến 40 ký tự');
    }

    const existing = await this.driver.query<CategoryRow>(
      'SELECT id, name, type, icon, color, is_default, sort_order, is_archived FROM categories WHERE type = ? AND is_archived = 0',
      [input.type]
    );
    if (existing.some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) {
      throw new Error('Đã có danh mục cùng tên trong nhóm này');
    }

    const color = (input.color ?? DEFAULT_COLORS[input.type]).trim();
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) {
      throw new Error('Mã màu danh mục không hợp lệ');
    }
    const icon = (input.icon ?? DEFAULT_ICONS[input.type]).trim() || DEFAULT_ICONS[input.type];

    const maxOrderRows = await this.driver.query<{ max_order: number | null }>(
      'SELECT MAX(sort_order) AS max_order FROM categories WHERE type = ?',
      [input.type]
    );
    const sortOrder = Number(maxOrderRows[0]?.max_order ?? 0) + 1;
    const id = `cat_custom_${crypto.randomUUID()}`;

    await this.driver.run(
      `INSERT INTO categories (id, name, type, icon, color, is_default, sort_order, is_archived)
       VALUES (?, ?, ?, ?, ?, 0, ?, 0)`,
      [id, name, input.type, icon, color, sortOrder]
    );

    const rows = await this.driver.query<CategoryRow>(
      'SELECT id, name, type, icon, color, is_default, sort_order, is_archived FROM categories WHERE id = ?',
      [id]
    );
    if (rows.length === 0) throw new Error('Không thể tạo danh mục mới');
    return mapCategoryRow(rows[0]);
  }

  async updateCategory(
    id: string,
    input: { name?: string; icon?: string; color?: string }
  ): Promise<Category> {
    const rows = await this.driver.query<CategoryRow>(
      'SELECT id, name, type, icon, color, is_default, sort_order, is_archived FROM categories WHERE id = ?',
      [id]
    );
    if (rows.length === 0) {
      throw new Error('Không tìm thấy danh mục');
    }
    const current = rows[0];

    const nextName = input.name !== undefined ? input.name.trim() : current.name;
    if (!nextName || nextName.length > 40) {
      throw new Error('Tên danh mục phải từ 1 đến 40 ký tự');
    }

    const sameType = await this.driver.query<CategoryRow>(
      'SELECT id, name, type, icon, color, is_default, sort_order, is_archived FROM categories WHERE type = ? AND is_archived = 0 AND id != ?',
      [current.type, id]
    );
    if (sameType.some((c) => c.name.trim().toLowerCase() === nextName.toLowerCase())) {
      throw new Error('Đã có danh mục cùng tên trong nhóm này');
    }

    const nextColor = input.color !== undefined ? input.color.trim() : current.color;
    if (!/^#[0-9A-Fa-f]{6}$/.test(nextColor)) {
      throw new Error('Mã màu danh mục không hợp lệ');
    }
    const nextIcon = input.icon !== undefined ? input.icon.trim() || current.icon : current.icon;

    await this.driver.run(
      'UPDATE categories SET name = ?, icon = ?, color = ? WHERE id = ?',
      [nextName, nextIcon, nextColor, id]
    );

    const updated = await this.driver.query<CategoryRow>(
      'SELECT id, name, type, icon, color, is_default, sort_order, is_archived FROM categories WHERE id = ?',
      [id]
    );
    return mapCategoryRow(updated[0]);
  }

  async archiveCategory(id: string, archived: boolean): Promise<void> {
    const rows = await this.driver.query<CategoryRow>(
      'SELECT id, name, type, icon, color, is_default, sort_order, is_archived FROM categories WHERE id = ?',
      [id]
    );
    if (rows.length === 0) {
      throw new Error('Không tìm thấy danh mục');
    }
    const target = rows[0];

    if (archived) {
      const activeCountRows = await this.driver.query<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM categories WHERE type = ? AND is_archived = 0 AND id != ?',
        [target.type, id]
      );
      if (Number(activeCountRows[0]?.cnt ?? 0) === 0) {
        throw new Error('Cần giữ lại ít nhất 1 danh mục hoạt động cho loại giao dịch này');
      }
    }

    await this.driver.run('UPDATE categories SET is_archived = ? WHERE id = ?', [
      archived ? 1 : 0,
      id,
    ]);
  }
}
