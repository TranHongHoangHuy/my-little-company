import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Delete,
  Minus,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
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
import {
  applyKeypadAction,
  createInitialKeypadState,
  getDisplayAmount,
  getEffectiveAmount,
  getExpressionPreview,
  hasPendingOperator,
  type KeypadCalcState,
} from './amountKeypadEngine';

const QUICK_CHIPS: ReadonlyArray<{ label: string; amount: number }> = [
  { label: '+10k', amount: 10_000 },
  { label: '+50k', amount: 50_000 },
  { label: '+100k', amount: 100_000 },
  { label: '+500k', amount: 500_000 },
];

const WEEKDAY_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function buildMonthCalendarCells(monthKey: string): Array<string | null> {
  const [year, month] = monthKey.split('-').map(Number);
  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const leadingBlanks = (firstDay.getUTCDay() + 6) % 7; // Monday = 0
  const cells: Array<string | null> = [];
  for (let i = 0; i < leadingBlanks; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(`${monthKey}-${day.toString().padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function QuickAddSheet() {
  const isOpen = useAppStore((s) => s.quickAddOpen);
  const editingTx = useAppStore((s) => s.editingTransaction);
  const presetDate = useAppStore((s) => s.quickAddPresetDate);
  const accounts = useAppStore((s) => s.accounts);
  const categories = useAppStore((s) => s.categories);
  const settings = useAppStore((s) => s.settings);
  const closeQuickAdd = useAppStore((s) => s.closeQuickAdd);
  const saveTransaction = useAppStore((s) => s.saveTransaction);
  const removeTransaction = useAppStore((s) => s.removeTransaction);
  const createCategory = useAppStore((s) => s.createCategory);
  const getNoteSuggestions = useAppStore((s) => s.getNoteSuggestions);

  const [txType, setTxType] = useState<TransactionType>('EXPENSE');
  const [calcState, setCalcState] = useState<KeypadCalcState>(() => createInitialKeypadState(0));
  const [accountId, setAccountId] = useState<string>('acc_cash');
  const [toAccountId, setToAccountId] = useState<string>('acc_bank');
  const [categoryId, setCategoryId] = useState<string>('cat_exp_food');
  const [txDate, setTxDate] = useState<string>(getTodayIsoDate());
  const [showMiniCalendar, setShowMiniCalendar] = useState(false);
  const [note, setNote] = useState<string>('');
  const [noteSuggestions, setNoteSuggestions] = useState<string[]>([]);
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
    setShowMiniCalendar(false);

    if (editingTx) {
      setTxType(editingTx.type);
      setCalcState(createInitialKeypadState(editingTx.amount));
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
      setCalcState(createInitialKeypadState(0));
      setAccountId(defaultAcc);
      setToAccountId(defaultOtherAcc);
      setCategoryId(settings.lastExpenseCategoryId);
      setTxDate(presetDate ?? getTodayIsoDate());
      setNote('');
    }
  }, [isOpen, editingTx, presetDate, accounts, settings]);

  useEffect(() => {
    let active = true;
    if (!isOpen || txType === 'TRANSFER' || !categoryId) {
      setNoteSuggestions([]);
      return;
    }
    void getNoteSuggestions(categoryId, 6).then((items) => {
      if (active) setNoteSuggestions(items);
    });
    return () => {
      active = false;
    };
  }, [isOpen, txType, categoryId, getNoteSuggestions]);

  const calendarMonthKey = txDate.slice(0, 7);
  const calendarCells = useMemo(
    () => (showMiniCalendar ? buildMonthCalendarCells(calendarMonthKey) : []),
    [showMiniCalendar, calendarMonthKey]
  );

  if (!isOpen) return null;

  const activeCategories = txType === 'INCOME' ? incomeCategories : expenseCategories;
  const displayAmount = getDisplayAmount(calcState);
  const effectiveAmount = getEffectiveAmount(calcState);
  const exprPreview = getExpressionPreview(calcState);
  const pendingOp = hasPendingOperator(calcState);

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

  const dispatchKeypad = (action: Parameters<typeof applyKeypadAction>[1]) => {
    setErrorMsg(null);
    setCalcState((prev) => applyKeypadAction(prev, action));
  };

  const handleSave = async () => {
    const finalAmount = effectiveAmount;
    if (finalAmount <= 0) {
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
          amount: finalAmount,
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
  const [calYear, calMonth] = calendarMonthKey.split('-');

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Đóng bảng nhập nhanh"
        onClick={closeQuickAdd}
        className="absolute inset-0 bg-slate-900/45 backdrop-blur-[1px]"
      />

      {/* Ergonomic 3-Tier Bottom Sheet (Fixed Top + Scrollable Middle + Fixed 4x4 Numpad) */}
      <div
        className="relative z-10 flex h-[90vh] max-h-[90vh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl"
        style={{ paddingBottom: 'calc(var(--sab) + 8px)' }}
      >
        {/* TIER 1 — FIXED HEADER & AMOUNT DISPLAY */}
        <div className="shrink-0 border-b border-slate-100 bg-white px-4 pb-2.5 pt-3">
          <div className="flex items-center justify-between">
            <div className="flex flex-1 gap-1 rounded-2xl bg-slate-100 p-1">
              {(
                [
                  { id: 'EXPENSE', label: 'Chi tiêu', activeClass: 'bg-expense text-white shadow-sm' },
                  { id: 'INCOME', label: 'Thu nhập', activeClass: 'bg-income text-white shadow-sm' },
                  {
                    id: 'TRANSFER',
                    label: 'Chuyển khoản',
                    activeClass: 'bg-transfer text-white shadow-sm',
                  },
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

          {/* Fixed Large Amount Readout */}
          <div className="mt-2.5 rounded-2xl bg-slate-50 px-3.5 py-2 text-right ring-1 ring-slate-200/80">
            {exprPreview && (
              <div
                data-testid="keypad-expression-preview"
                className="text-xs font-semibold text-slate-500"
              >
                {exprPreview}
              </div>
            )}
            <div className={`text-3xl font-extrabold tracking-tight ${amountColor}`}>
              {formatNumberInputDots(displayAmount)}{' '}
              <span className="text-lg font-semibold text-slate-500">đ</span>
            </div>
          </div>

          {/* Quick Amount Chips */}
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => dispatchKeypad({ type: 'QUICK_ADD', amount: chip.amount })}
                className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/70 transition active:scale-95"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {errorMsg && (
            <p className="mt-2 rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-expense">
              {errorMsg}
            </p>
          )}
        </div>

        {/* TIER 2 — INDEPENDENTLY SCROLLABLE MIDDLE OPTIONS */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3">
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

          {/* Smart Date Picker + Mini Calendar & Note Input */}
          <div>
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-5 flex items-center justify-between rounded-2xl bg-slate-50 px-1 py-1.5 ring-1 ring-slate-200">
                <button
                  type="button"
                  aria-label="Ngày trước"
                  onClick={() => setTxDate(addDaysIso(txDate, -1))}
                  className="rounded-xl p-1 text-slate-600 active:bg-slate-200"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowMiniCalendar((v) => !v)}
                  aria-label="Mở lịch chọn ngày"
                  className="inline-flex items-center gap-1 rounded-xl px-1.5 py-0.5 text-[11px] font-semibold text-slate-800 active:bg-slate-200"
                >
                  <CalendarDays className="h-3.5 w-3.5 text-transfer" />
                  <span>
                    {txDate === today ? 'Hôm nay' : txDate.slice(5).split('-').reverse().join('/')}
                  </span>
                </button>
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

            {showMiniCalendar && (
              <div className="mt-2 rounded-2xl bg-slate-50 p-2.5 ring-1 ring-slate-200">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-700">
                  <span>
                    Lịch Tháng {Number(calMonth)}/{calYear}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTxDate(today);
                      setShowMiniCalendar(false);
                    }}
                    className="rounded-lg bg-white px-2 py-0.5 text-[10px] font-bold text-transfer ring-1 ring-slate-200"
                  >
                    Về hôm nay
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center">
                  {WEEKDAY_HEADERS.map((wd) => (
                    <div key={wd} className="text-[10px] font-semibold text-slate-400">
                      {wd}
                    </div>
                  ))}
                  {calendarCells.map((cellDate, idx) =>
                    cellDate ? (
                      <button
                        key={cellDate}
                        type="button"
                        onClick={() => {
                          setTxDate(cellDate);
                          setShowMiniCalendar(false);
                        }}
                        className={`rounded-lg py-1 text-[11px] font-semibold transition active:scale-95 ${
                          cellDate === txDate
                            ? 'bg-slate-900 text-white'
                            : cellDate === today
                              ? 'bg-blue-50 text-transfer ring-1 ring-blue-200'
                              : 'bg-white text-slate-700'
                        }`}
                      >
                        {Number(cellDate.slice(8, 10))}
                      </button>
                    ) : (
                      <div key={`blank_${idx}`} />
                    )
                  )}
                </div>
              </div>
            )}

            {/* 1-Tap Note Suggestions */}
            {txType !== 'TRANSFER' && noteSuggestions.length > 0 && (
              <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                {noteSuggestions.map((sugg) => (
                  <button
                    key={sugg}
                    type="button"
                    onClick={() => setNote(sugg)}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition active:scale-95 ${
                      note === sugg
                        ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
                        : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200/70'
                    }`}
                  >
                    {sugg}
                  </button>
                ))}
              </div>
            )}
          </div>

          {editingTx && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleDelete()}
              className={`flex w-full items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-bold transition active:scale-[0.99] ${
                confirmDelete
                  ? 'bg-expense text-white'
                  : 'bg-rose-50 text-expense ring-1 ring-rose-200'
              }`}
            >
              <Trash2 className="h-4 w-4" />
              <span>{confirmDelete ? 'Bấm lần nữa để xác nhận Xóa' : 'Xóa giao dịch'}</span>
            </button>
          )}
        </div>

        {/* TIER 3 — FIXED LARGE 4x4 ERGONOMIC KEYPAD AT BOTTOM */}
        <div className="shrink-0 border-t border-slate-200 bg-slate-100/95 px-3 pt-2.5">
          <div className="grid grid-cols-4 gap-2">
            {/* Row 1: 1 | 2 | 3 | Backspace */}
            {['1', '2', '3'].map((d) => (
              <NumpadKey
                key={d}
                label={d}
                onClick={() => dispatchKeypad({ type: 'DIGIT', digit: d })}
              />
            ))}
            <button
              type="button"
              onClick={() => dispatchKeypad({ type: 'BACKSPACE' })}
              aria-label="Xóa một số"
              className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-slate-300 bg-slate-200/90 text-slate-700 shadow-sm active:translate-y-0.5 active:bg-slate-300"
            >
              <Delete className="h-5 w-5" />
            </button>

            {/* Row 2: 4 | 5 | 6 | Lưu (or "=" when expression pending) */}
            {['4', '5', '6'].map((d) => (
              <NumpadKey
                key={d}
                label={d}
                onClick={() => dispatchKeypad({ type: 'DIGIT', digit: d })}
              />
            ))}
            {pendingOp ? (
              <button
                type="button"
                aria-label="Tính kết quả"
                onClick={() => dispatchKeypad({ type: 'EVALUATE' })}
                className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-amber-700 bg-gradient-to-br from-amber-500 to-orange-500 text-2xl font-extrabold text-white shadow-sm transition active:translate-y-0.5 active:scale-95"
              >
                =
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSave()}
                className={`flex h-[52px] items-center justify-center rounded-2xl border-b-2 text-base font-extrabold text-white shadow-sm transition active:translate-y-0.5 active:scale-95 disabled:opacity-60 ${
                  txType === 'INCOME'
                    ? 'border-emerald-700 bg-gradient-to-br from-emerald-500 to-teal-600'
                    : txType === 'EXPENSE'
                      ? 'border-rose-700 bg-gradient-to-br from-rose-500 to-pink-600'
                      : 'border-blue-700 bg-gradient-to-br from-blue-500 to-indigo-600'
                }`}
              >
                {submitting ? '...' : 'Lưu'}
              </button>
            )}

            {/* Row 3: 7 | 8 | 9 | + */}
            {['7', '8', '9'].map((d) => (
              <NumpadKey
                key={d}
                label={d}
                onClick={() => dispatchKeypad({ type: 'DIGIT', digit: d })}
              />
            ))}
            <button
              type="button"
              aria-label="Cộng"
              onClick={() => dispatchKeypad({ type: 'OPERATOR', operator: '+' })}
              className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-blue-200 bg-blue-50 text-transfer shadow-sm active:translate-y-0.5 active:bg-blue-100"
            >
              <Plus className="h-5 w-5 stroke-[2.5]" />
            </button>

            {/* Row 4: C | 0 | 000 | - */}
            <button
              type="button"
              aria-label="Xóa hết"
              onClick={() => dispatchKeypad({ type: 'CLEAR' })}
              className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-rose-200 bg-rose-50 text-base font-extrabold text-expense shadow-sm active:translate-y-0.5 active:bg-rose-100"
            >
              C
            </button>
            <NumpadKey
              label="0"
              onClick={() => dispatchKeypad({ type: 'DIGIT', digit: '0' })}
            />
            <button
              type="button"
              onClick={() => dispatchKeypad({ type: 'TRIPLE_ZERO' })}
              className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-slate-200 bg-white text-base font-extrabold text-slate-700 shadow-sm ring-1 ring-slate-200/80 active:translate-y-0.5 active:bg-slate-100"
            >
              000
            </button>
            <button
              type="button"
              aria-label="Trừ"
              onClick={() => dispatchKeypad({ type: 'OPERATOR', operator: '-' })}
              className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-blue-200 bg-blue-50 text-transfer shadow-sm active:translate-y-0.5 active:bg-blue-100"
            >
              <Minus className="h-5 w-5 stroke-[2.5]" />
            </button>
          </div>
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
      className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-slate-200 bg-white text-xl font-bold text-slate-900 shadow-sm ring-1 ring-slate-200/80 active:translate-y-0.5 active:bg-slate-100"
    >
      {label}
    </button>
  );
}
