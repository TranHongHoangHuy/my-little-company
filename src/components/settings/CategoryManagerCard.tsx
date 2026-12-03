import { useState } from 'react';
import { Archive, Pencil, Plus, RotateCcw, Tags, X } from 'lucide-react';
import type { Category, CategoryType } from '../../domain/types';
import { useAppStore } from '../../store/useAppStore';
import {
  CategoryIcon,
  CUSTOM_COLOR_OPTIONS,
  CUSTOM_ICON_OPTIONS,
} from '../common/CategoryIcon';

export function CategoryManagerCard() {
  const allCategories = useAppStore((s) => s.allCategories);
  const createCategory = useAppStore((s) => s.createCategory);
  const updateCategory = useAppStore((s) => s.updateCategory);
  const toggleArchiveCategory = useAppStore((s) => s.toggleArchiveCategory);

  const [filterType, setFilterType] = useState<CategoryType>('EXPENSE');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(CUSTOM_COLOR_OPTIONS[0]);
  const [icon, setIcon] = useState<string>(CUSTOM_ICON_OPTIONS[0]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const visibleList = allCategories.filter((c) => c.type === filterType);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setColor(filterType === 'INCOME' ? '#10B981' : '#E11D48');
    setIcon(filterType === 'INCOME' ? 'sparkles' : 'coffee');
    setErrorMsg(null);
    setFormOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setColor(cat.color);
    setIcon(cat.icon);
    setErrorMsg(null);
    setFormOpen(true);
  };

  const handleSave = async () => {
    setErrorMsg(null);
    try {
      if (editing) {
        await updateCategory(editing.id, { name, color, icon });
      } else {
        await createCategory({ name, type: filterType, color, icon });
      }
      setFormOpen(false);
      setEditing(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu danh mục');
    }
  };

  const handleArchiveToggle = async (cat: Category) => {
    setErrorMsg(null);
    try {
      await toggleArchiveCategory(cat.id, !cat.isArchived);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái danh mục');
    }
  };

  return (
    <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
      <div className="mb-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Tags className="h-4 w-4 text-amber-500" />
          <h3 className="text-sm font-bold text-slate-900">Danh mục Thu / Chi</h3>
        </div>
        <button
          type="button"
          onClick={formOpen ? () => setFormOpen(false) : openCreate}
          className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white active:scale-95"
        >
          {formOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          <span>{formOpen ? 'Đóng' : 'Thêm danh mục'}</span>
        </button>
      </div>

      <div className="mb-2.5 flex gap-1.5 rounded-2xl bg-slate-100 p-1">
        {(['EXPENSE', 'INCOME'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setFilterType(t);
              setErrorMsg(null);
            }}
            className={`flex-1 rounded-xl py-1 text-xs font-bold transition ${
              filterType === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            {t === 'EXPENSE' ? 'Chi tiêu' : 'Thu nhập'}
          </button>
        ))}
      </div>

      {formOpen && (
        <div className="mb-3 space-y-2.5 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tên danh mục mới (VD: Thú cưng, Cà phê)"
            maxLength={40}
            className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-transfer"
          />

          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Màu sắc
            </p>
            <div className="flex flex-wrap gap-1.5">
              {CUSTOM_COLOR_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Chọn màu ${c}`}
                  className={`h-6 w-6 rounded-full transition ${
                    color === c ? 'ring-2 ring-slate-900 ring-offset-2' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Biểu tượng
            </p>
            <div className="flex flex-wrap gap-1.5">
              {CUSTOM_ICON_OPTIONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIcon(ic)}
                  aria-label={`Chọn icon ${ic}`}
                  className={`flex h-7 w-7 items-center justify-center rounded-xl ring-1 transition ${
                    icon === ic
                      ? 'bg-slate-900 text-white ring-slate-900'
                      : 'bg-white text-slate-600 ring-slate-200'
                  }`}
                >
                  <CategoryIcon name={ic} className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSave()}
            className="w-full rounded-xl bg-transfer py-2 text-xs font-bold text-white"
          >
            {editing ? 'Lưu danh mục' : 'Tạo danh mục mới'}
          </button>
        </div>
      )}

      {errorMsg && (
        <p className="mb-2 rounded-xl bg-rose-50 px-3 py-1.5 text-[11px] font-medium text-expense">
          {errorMsg}
        </p>
      )}

      <div className="space-y-1.5">
        {visibleList.map((cat) => (
          <div
            key={cat.id}
            className={`flex items-center justify-between rounded-2xl p-2 ring-1 ${
              cat.isArchived
                ? 'bg-slate-100 opacity-60 ring-slate-200'
                : 'bg-slate-50 ring-slate-200/80'
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className="flex h-7 w-7 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: cat.color }}
              >
                <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
              </span>
              <span className="text-xs font-bold text-slate-800">{cat.name}</span>
              {!cat.isDefault && (
                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                  Tự tạo
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => openEdit(cat)}
                aria-label="Sửa danh mục"
                className="rounded-xl bg-white p-1.5 text-slate-500 ring-1 ring-slate-200 active:scale-95"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleArchiveToggle(cat)}
                aria-label={cat.isArchived ? 'Khôi phục danh mục' : 'Ẩn danh mục'}
                className="rounded-xl bg-white p-1.5 text-slate-500 ring-1 ring-slate-200 active:scale-95"
              >
                {cat.isArchived ? (
                  <RotateCcw className="h-3.5 w-3.5" />
                ) : (
                  <Archive className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
