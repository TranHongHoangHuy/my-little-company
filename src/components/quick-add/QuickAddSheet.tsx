import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Delete, Plus, Trash2, X } from 'lucide-react';
import {
  addDaysIso,
  formatNumberInputDots,
  formatVnd,
  getTodayIsoDate,
} from '../../domain/formatters';
import type { TransactionType } from '../../domain/types';
import { useAppStore } from '../../store/useAppStore';
import {
  CategoryIcon,
  CUSTOM_COLOR_OPTIONS,
  CUSTOM_ICON_OPTIONS,
} from '../common/CategoryIcon';

const MAX_VND = 999_999_999_999;

const QUICK_CHIPS: Array<{ label: string; add?: number; zeros?: number; clear?: boolean }> = [
  { label: '+10k', add: 10_000 },
  { label: '+50k', add: 50_000 },
  { label: '+100k', add: 100_000 },
  { label: '+500k', add: 500_000 },
  { label: '000', zeros: 3 },
  { label: 'Xóa', clear: true },
];

export function QuickAddSheet() {
  const isOpen = useAppStore((s) => s.quickAddOpen);
  const editingTx = useAppStore((s) => s.editingTransaction);
  const accounts = useAppStore((s) => s.accounts);
  const categories = useAppStore((s) => s.categories);
  const settings = useAppStore((s) => s.settings);
  const closeQuickAdd = useAppStore((s) => s.closeQuickAdd);
  const saveTransaction = useAppStore((s) => s.saveTransaction);
  const removeTransaction = useAppStore((s) => s.removeTransaction);
  const createCategory = useAppStore((s) => s.createCategory);

  const [txType, setTxType] = useState<TransactionType>('EXPENSE');
  const [amount, setAmount] = useState<number>(0);
  const [accountId, setAccountId] = useState<string>('acc_cash');
  const [toAccountId, setToAccountId] = useState<string>('acc_bank');
  const [categoryId, setCategoryId] = useState<string>('cat_exp_food');
  const [txDate, setTxDate] = useState<string>(getTodayIsoDate());
  const [note, setNote] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState<string>(CUSTOM_COLOR_OPTIONS[0]);
  const [newCatIcon, setNewCatIcon] = useState<string>(CUSTOM_ICON_OPTIONS[8]);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'EXPENSE'),
    [categories]
  );
  const incomeCategories = useMemo(
    () => categories.filter((c) => c.type === 'INCOME'),
    [categories]
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setConfirmDelete(false);
    setSubmitting(false);
    setShowNewCat(false);
    setNewCatName('');

    if (editingTx) {
      setTxType(editingTx.type);
      setAmount(editingTx.amount);
      setAccountId(editingTx.accountId);
      setToAccountId(
        editingTx.toAccountId ??
          accounts.find((a) => a.id !== editingTx.accountId)?.id ??
          'acc_bank'
      );
      setCategoryId(
        editingTx.categoryId ??
          (editingTx.type === 'INCOME'
            ? settings.lastIncomeCategoryId
            : settings.lastExpenseCategoryId)
      );
      setTxDate(editingTx.txDate);
      setNote(editingTx.note);
    } else {
      const defaultAcc =
        accounts.find((a) => a.id === settings.lastAccountId)?.id ??
        accounts[0]?.id ??
        'acc_cash';
      const defaultOtherAcc =
        accounts.find((a) => a.id !== defaultAcc)?.id ?? defaultAcc;
      setTxType('EXPENSE');
      setAmount(0);
      setAccountId(defaultAcc);
      setToAccountId(defaultOtherAcc);
      setCategoryId(settings.lastExpenseCategoryId);
      setTxDate(getTodayIsoDate());
      setNote('');
    }
  }, [isOpen, editingTx, accounts, settings]);

  if (!isOpen) return null;

  const activeCategories = txType === 'INCOME' ? incomeCategories : expenseCategories;

  const handleTypeSwitch = (nextType: TransactionType) => {
    setTxType(nextType);
    setErrorMsg(null);
    if (nextType === 'EXPENSE') {
      setCategoryId(
        expenseCategories.find((c) => c.id === settings.lastExpenseCategoryId)?.id ??
          expenseCategories[0]?.id ??
          ''
      );
    } else if (nextType === 'INCOME') {
      setCategoryId(
        incomeCategories.find((c) => c.id === settings.lastIncomeCategoryId)?.id ??
          incomeCategories[0]?.id ??
          ''
      );
    } else if (toAccountId === accountId) {
      const other = accounts.find((a) => a.id !== accountId);
      if (other) setToAccountId(other.id);
    }
  };

  const appendDigit = (digit: string) => {
    setErrorMsg(null);
    const next = Number(`${amount}${digit}`);
    if (Number.isSafeInteger(next) && next <= MAX_VND) {
      setAmount(next);
    }
  };

  const backspace = () => {
    setErrorMsg(null);
    setAmount(Math.floor(amount / 10));
  };

  const handleQuickChip = (chip: (typeof QUICK_CHIPS)[number]) => {
    setErrorMsg(null);
    if (chip.clear) {
      setAmount(0);
      return;
    }
    if (chip.zeros) {
      if (amount === 0) return;
      const next = amount * 1000;
      if (Number.isSafeInteger(next) && next <= MAX_VND) {
        setAmount(next);
      }
      return;
    }
    if (chip.add) {
      const next = amount + chip.add;
      if (Number.isSafeInteger(next) && next <= MAX_VND) {
        setAmount(next);
      }
    }
  };

  const handleSave = async () => {
    if (amount <= 0) {
      setErrorMsg('Vui lòng nhập số tiền lớn hơn 0 đ');
      return;
    }
    if (txType === 'TRANSFER' && accountId === toAccountId) {
      setErrorMsg('Ví nguồn và ví đích phải khác nhau');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await saveTransaction(
        {
          type: txType,
          amount,
          categoryId: txType === 'TRANSFER' ? null : categoryId,
          accountId,
          toAccountId: txType === 'TRANSFER' ? toAccountId : null,
          txDate,
          note,
        },
        editingTx?.id
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu giao dịch');
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTx) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSubmitting(true);
    try {
      await removeTransaction(editingTx.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể xóa giao dịch');
      setSubmitting(false);
    }
  };

  const today = getTodayIsoDate();
  const amountColor =
    txType === 'INCOME'
      ? 'text-income'
      : txType === 'EXPENSE'
        ? 'text-expense'
        : 'text-transfer';

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Đóng bảng nhập nhanh"
        onClick={closeQuickAdd}
        className="absolute inset-0 bg-slate-900/45 backdrop-blur-[1px]"
      />

      {/* Bottom Sheet */}
      <div
        className="relative z-10 flex max-h-[88vh] w-full flex-col rounded-t-[28px] bg-white shadow-2xl"
        style={{ paddingBottom: 'calc(var(--sab) + 10px)' }}
      >
        {/* Handle + Header */}
        <div className="flex items-center justify-between px-4 pb-2 pt-3">
          <div className="flex flex-1 gap-1 rounded-2xl bg-slate-100 p-1">
            {(
              [
                { id: 'EXPENSE', label: 'Chi tiêu', activeClass: 'bg-expense text-white shadow-sm' },
                { id: 'INCOME', label: 'Thu nhập', activeClass: 'bg-income text-white shadow-sm' },
                { id: 'TRANSFER', label: 'Chuyển khoản', activeClass: 'bg-transfer text-white shadow-sm' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTypeSwitch(tab.id)}
                className={`flex-1 rounded-xl py-1.5 text-xs font-semibold transition ${
                  txType === tab.id ? tab.activeClass : 'text-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={closeQuickAdd}
            aria-label="Đóng"
            className="ml-2 rounded-full bg-slate-100 p-2 text-slate-500 active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-4 pb-2">
          {/* Amount Display */}
          <div className="rounded-2xl bg-slate-50 px-3 py-2.5 text-right ring-1 ring-slate-200/80">
            <div className={`text-3xl font-bold tracking-tight ${amountColor}`}>
              {formatNumberInputDots(amount)}{' '}
              <span className="text-lg font-semibold text-slate-500">đ</span>
            </div>
          </div>

          {/* Quick Amount Chips */}
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => handleQuickChip(chip)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition active:scale-95 ${
                  chip.clear
                    ? 'bg-rose-50 text-expense ring-1 ring-rose-200'
                    : 'bg-slate-100 text-slate-700 ring-1 ring-slate-200/70'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Wallet Selector */}
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {txType === 'TRANSFER' ? 'Từ tài khoản' : 'Tài khoản'}
            </p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {accounts.map((acc) => {
                const selected = acc.id === accountId;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      setAccountId(acc.id);
                      if (txType === 'TRANSFER' && toAccountId === acc.id) {
                        const other = accounts.find((a) => a.id !== acc.id);
                        if (other) setToAccountId(other.id);
                      }
                    }}
                    className={`flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-left ring-1 transition active:scale-95 ${
                      selected
                        ? 'bg-slate-900 text-white ring-slate-900'
                        : 'bg-slate-50 text-slate-700 ring-slate-200'
                    }`}
                  >
                    <CategoryIcon name={acc.icon} className="h-4 w-4" />
                    <div>
                      <div className="text-xs font-semibold leading-tight">{acc.name}</div>
                      <div
                        className={`text-[10px] ${
                          selected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {formatVnd(acc.balance, { hidden: settings.hideBalance })}
                      </div>
                      {(acc.allocatedGoalAmount ?? 0) > 0 && (
                        <div
                          className={`text-[9px] font-medium ${
                            selected ? 'text-amber-300' : 'text-amber-600'
                          }`}
                        >
                          Khả dụng:{' '}
                          {formatVnd(acc.availableBalance ?? acc.balance, {
                            hidden: settings.hideBalance,
                          })}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Destination Wallet in Transfer mode OR Category Grid */}
          {txType === 'TRANSFER' ? (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Đến tài khoản
              </p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {accounts
                  .filter((a) => a.id !== accountId)
                  .map((acc) => {
                    const selected = acc.id === toAccountId;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => setToAccountId(acc.id)}
                        className={`flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-left ring-1 transition active:scale-95 ${
                          selected
                            ? 'bg-transfer text-white ring-transfer'
                            : 'bg-slate-50 text-slate-700 ring-slate-200'
                        }`}
                      >
                        <CategoryIcon name={acc.icon} className="h-4 w-4" />
                        <div>
                          <div className="text-xs font-semibold leading-tight">{acc.name}</div>
                          <div
                            className={`text-[10px] ${
                              selected ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            {formatVnd(acc.balance, { hidden: settings.hideBalance })}
                          </div>
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          ) : (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Danh mục
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {activeCategories.map((cat) => {
                  const selected = cat.id === categoryId;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(cat.id)}
                      className={`flex items-center gap-1.5 rounded-2xl px-2.5 py-2 text-left ring-1 transition active:scale-95 ${
                        selected
                          ? 'bg-slate-900 text-white ring-slate-900'
                          : 'bg-slate-50 text-slate-700 ring-slate-200/80'
                      }`}
                    >
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: cat.color }}
                      >
                        <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate text-[11px] font-semibold">{cat.name}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setShowNewCat(!showNewCat)}
                  className="flex items-center justify-center gap-1 rounded-2xl border border-dashed border-slate-300 bg-white px-2.5 py-2 text-[11px] font-bold text-slate-600 active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Danh mục</span>
                </button>
              </div>

              {showNewCat && (
                <div className="mt-2 space-y-2 rounded-2xl bg-slate-50 p-2.5 ring-1 ring-slate-200">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="Tên danh mục mới..."
                      maxLength={40}
                      className="flex-1 rounded-xl bg-white px-2.5 py-1.5 text-xs text-slate-900 ring-1 ring-slate-200"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg(null);
                        try {
                          const catType = txType === 'INCOME' ? 'INCOME' : 'EXPENSE';
                          const created = await createCategory({
                            name: newCatName,
                            type: catType,
                            color: newCatColor,
                            icon: newCatIcon,
                          });
                          setCategoryId(created.id);
                          setNewCatName('');
                          setShowNewCat(false);
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error ? err.message : 'Không thể tạo danh mục mới'
                          );
                        }
                      }}
                      className="rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white"
                    >
                      Tạo
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CUSTOM_COLOR_OPTIONS.slice(0, 6).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewCatColor(c)}
                        aria-label={`Màu ${c}`}
                        className={`h-5 w-5 rounded-full ${
                          newCatColor === c ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <span className="mx-0.5 text-slate-300">|</span>
                    {CUSTOM_ICON_OPTIONS.slice(0, 6).map((ic) => (
                      <button
                        key={ic}
                        type="button"
                        onClick={() => setNewCatIcon(ic)}
                        aria-label={`Icon ${ic}`}
                        className={`flex h-6 w-6 items-center justify-center rounded-lg ring-1 ${
                          newCatIcon === ic
                            ? 'bg-slate-900 text-white ring-slate-900'
                            : 'bg-white text-slate-600 ring-slate-200'
                        }`}
                      >
                        <CategoryIcon name={ic} className="h-3 w-3" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Date Stepper & Note */}
          <div className="grid grid-cols-12 gap-2">
            <div className="col-span-5 flex items-center justify-between rounded-2xl bg-slate-50 px-1.5 py-1.5 ring-1 ring-slate-200">
              <button
                type="button"
                aria-label="Ngày trước"
                onClick={() => setTxDate(addDaysIso(txDate, -1))}
                className="rounded-xl p-1 text-slate-600 active:bg-slate-200"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-[11px] font-semibold text-slate-800">
                {txDate === today ? 'Hôm nay' : txDate.slice(5).split('-').reverse().join('/')}
              </span>
              <button
                type="button"
                aria-label="Ngày sau"
                onClick={() => setTxDate(addDaysIso(txDate, 1))}
                className="rounded-xl p-1 text-slate-600 active:bg-slate-200"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú ngắn..."
              maxLength={120}
              className="col-span-7 rounded-2xl bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-transfer"
            />
          </div>

          {errorMsg && (
            <p className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-expense">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Built-in Fast Numpad + Save/Delete */}
        <div className="border-t border-slate-100 bg-slate-50/80 px-4 pt-2.5">
          <div className="grid grid-cols-4 gap-1.5">
            {['1', '2', '3'].map((d) => (
              <NumpadKey key={d} label={d} onClick={() => appendDigit(d)} />
            ))}
            <button
              type="button"
              onClick={backspace}
              aria-label="Xóa một số"
              className="flex h-11 items-center justify-center rounded-2xl bg-white text-slate-700 shadow-sm ring-1 ring-slate-200 active:scale-95"
            >
              <Delete className="h-5 w-5" />
            </button>

            {['4', '5', '6'].map((d) => (
              <NumpadKey key={d} label={d} onClick={() => appendDigit(d)} />
            ))}
            <button
              type="button"
              onClick={() => appendDigit('0')}
              className="flex h-11 items-center justify-center rounded-2xl bg-white text-base font-bold text-slate-800 shadow-sm ring-1 ring-slate-200 active:scale-95"
            >
              0
            </button>

            {['7', '8', '9'].map((d) => (
              <NumpadKey key={d} label={d} onClick={() => appendDigit(d)} />
            ))}
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSave()}
              className={`flex h-11 items-center justify-center rounded-2xl border-b-2 text-sm font-bold text-white shadow-sm transition active:translate-y-0.5 active:scale-95 disabled:opacity-60 ${
                txType === 'INCOME'
                  ? 'border-emerald-700 bg-gradient-to-br from-emerald-500 to-teal-600'
                  : txType === 'EXPENSE'
                    ? 'border-rose-700 bg-gradient-to-br from-rose-500 to-pink-600'
                    : 'border-blue-700 bg-gradient-to-br from-blue-500 to-indigo-600'
              }`}
            >
              {submitting ? '...' : 'Lưu'}
            </button>
          </div>

          {editingTx && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleDelete()}
              className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-bold transition active:scale-[0.99] ${
                confirmDelete
                  ? 'bg-expense text-white'
                  : 'bg-rose-50 text-expense ring-1 ring-rose-200'
              }`}
            >
              <Trash2 className="h-4 w-4" />
              <span>
                {confirmDelete ? 'Bấm lần nữa để xác nhận Xóa' : 'Xóa giao dịch'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function NumpadKey({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-11 items-center justify-center rounded-2xl border-b-2 border-slate-200 bg-white text-base font-bold text-slate-900 shadow-sm ring-1 ring-slate-200/80 active:translate-y-0.5 active:bg-slate-100"
    >
      {label}
    </button>
  );
}
