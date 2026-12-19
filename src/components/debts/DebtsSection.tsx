import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  History,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { getTodayIsoDate } from '../../domain/formatters';
import type { DebtRepaymentRecord, DebtType, DebtView } from '../../domain/types';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore } from '../../store/useAppStore';
import { useModalBackHandler } from '../../utils/backNavigation';

type DebtFilter = 'OPEN' | 'LEND' | 'BORROW' | 'SETTLED';

export function DebtsSection() {
  const debts = useAppStore((s) => s.debts);
  const debtSummary = useAppStore((s) => s.debtSummary);
  const accounts = useAppStore((s) => s.accounts);
  const totalSummary = useAppStore((s) => s.totalSummary);
  const hideBalance = useAppStore((s) => s.settings.hideBalance);
  const createDebt = useAppStore((s) => s.createDebt);
  const recordDebtRepayment = useAppStore((s) => s.recordDebtRepayment);
  const removeDebt = useAppStore((s) => s.removeDebt);
  const getDebtRepayments = useAppStore((s) => s.getDebtRepayments);

  const { t, currencySpec, formatMoney, localizeAccountName } = useI18n();

  const [filter, setFilter] = useState<DebtFilter>('OPEN');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Create Debt Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [debtType, setDebtType] = useState<DebtType>('LEND');
  const [personName, setPersonName] = useState('');
  const [amountText, setAmountText] = useState('500000');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? 'acc_cash');
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Repay / Collect Modal
  const [repayTarget, setRepayTarget] = useState<DebtView | null>(null);
  const [repayAmountText, setRepayAmountText] = useState('');
  const [repayAccountId, setRepayAccountId] = useState(accounts[0]?.id ?? 'acc_cash');
  const [repayNote, setRepayNote] = useState('');
  const [repayError, setRepayError] = useState<string | null>(null);

  // History Modal
  const [historyTarget, setHistoryTarget] = useState<DebtView | null>(null);
  const [repaymentLogs, setRepaymentLogs] = useState<DebtRepaymentRecord[]>([]);

  useModalBackHandler(confirmDeleteId !== null, () => setConfirmDeleteId(null));
  useModalBackHandler(createOpen, () => setCreateOpen(false));
  useModalBackHandler(repayTarget !== null, () => setRepayTarget(null));
  useModalBackHandler(historyTarget !== null, () => setHistoryTarget(null));

  const filteredDebts = useMemo(() => {
    switch (filter) {
      case 'OPEN':
        return debts.filter((d) => !d.isSettled);
      case 'LEND':
        return debts.filter((d) => !d.isSettled && d.type === 'LEND');
      case 'BORROW':
        return debts.filter((d) => !d.isSettled && d.type === 'BORROW');
      case 'SETTLED':
        return debts.filter((d) => d.isSettled);
    }
  }, [debts, filter]);

  const netWorth = totalSummary.netWorth ?? totalSummary.totalAssets;

  const openCreateModal = () => {
    setFormError(null);
    setDebtType('LEND');
    setPersonName('');
    setAmountText(
      String(currencySpec.code === 'VND' ? 500_000 : currencySpec.tierLargeThreshold * 2)
    );
    setAccountId(accounts[0]?.id ?? 'acc_cash');
    setDueDate('');
    setNote('');
    setCreateOpen(true);
  };

  const handleCreateDebt = async () => {
    setFormError(null);
    const parsed = Number(amountText.replace(/\D/g, ''));
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      setFormError(t('quickAdd.errAmount'));
      return;
    }
    try {
      await createDebt({
        type: debtType,
        personName,
        principalAmount: parsed,
        accountId,
        openedDate: getTodayIsoDate(),
        dueDate: dueDate.trim() || null,
        note,
      });
      setCreateOpen(false);
      setFeedback(
        debtType === 'LEND'
          ? t('debts.createdLendToast', { name: personName.trim(), amount: formatMoney(parsed) })
          : t('debts.createdBorrowToast', { name: personName.trim(), amount: formatMoney(parsed) })
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
    }
  };

  const openRepayModal = (debt: DebtView) => {
    setRepayError(null);
    setRepayTarget(debt);
    setRepayAmountText(String(debt.remainingAmount));
    setRepayAccountId(debt.accountId);
    setRepayNote('');
  };

  const handleConfirmRepay = async () => {
    if (!repayTarget) return;
    setRepayError(null);
    const amt = Number(repayAmountText.replace(/\D/g, ''));
    if (!Number.isSafeInteger(amt) || amt <= 0) {
      setRepayError(t('quickAdd.errAmount'));
      return;
    }
    try {
      const res = await recordDebtRepayment({
        debtId: repayTarget.id,
        amount: amt,
        accountId: repayAccountId,
        repayDate: getTodayIsoDate(),
        note: repayNote,
      });
      setRepayTarget(null);
      if (res.justSettled) {
        setFeedback(t('debts.settledToast', { name: res.debt.personName }));
      } else {
        setFeedback(
          res.debt.type === 'LEND'
            ? t('debts.repaidCollectToast', { name: res.debt.personName, amount: formatMoney(amt) })
            : t('debts.repaidPayToast', { name: res.debt.personName, amount: formatMoney(amt) })
        );
      }
    } catch (err) {
      setRepayError(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
    }
  };

  const openHistory = async (debt: DebtView) => {
    const logs = await getDebtRepayments(debt.id);
    setRepaymentLogs(logs);
    setHistoryTarget(debt);
  };

  const handleDelete = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId(null);
    await removeDebt(id);
    setFeedback(t('debts.deletedToast'));
  };

  return (
    <div className="space-y-3">
      {/* Summary Header Card */}
      <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-transfer" />
            <h3 className="text-sm font-bold text-slate-900">{t('debts.sectionTitle')}</h3>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('debts.addBtn')}</span>
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-emerald-50/80 p-2.5 ring-1 ring-emerald-200/80">
            <p className="text-[10px] font-semibold text-emerald-700">{t('hud.receivable')}</p>
            <p className="mt-0.5 truncate text-xs font-extrabold text-income">
              {formatMoney(debtSummary.totalReceivable, {
                showPlus: debtSummary.totalReceivable > 0,
                hidden: hideBalance,
              })}
            </p>
          </div>
          <div className="rounded-2xl bg-rose-50/80 p-2.5 ring-1 ring-rose-200/80">
            <p className="text-[10px] font-semibold text-rose-700">{t('hud.payable')}</p>
            <p className="mt-0.5 truncate text-xs font-extrabold text-expense">
              {formatMoney(debtSummary.totalPayable > 0 ? -debtSummary.totalPayable : 0, {
                hidden: hideBalance,
              })}
            </p>
          </div>
          <div className="rounded-2xl bg-blue-50/80 p-2.5 ring-1 ring-blue-200/80">
            <p className="text-[10px] font-semibold text-blue-700">{t('debts.netWorth')}</p>
            <p className="mt-0.5 truncate text-xs font-extrabold text-transfer">
              {formatMoney(netWorth, { hidden: hideBalance })}
            </p>
          </div>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-income ring-1 ring-emerald-200">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label={t('app.close')}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
        {(
          [
            { id: 'OPEN', label: t('debts.openFilter') },
            { id: 'LEND', label: t('debts.lendFilter') },
            { id: 'BORROW', label: t('debts.borrowFilter') },
            { id: 'SETTLED', label: t('debts.settledBadge') },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${
              filter === tab.id
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 ring-1 ring-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Debt Cards */}
      {filteredDebts.length === 0 ? (
        <div className="rounded-3xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200/80">
          <p className="text-xs font-bold text-slate-700">
            {filter === 'SETTLED' ? t('debts.emptySettled') : t('debts.emptyActive')}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">{t('debts.emptyHint')}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredDebts.map((debt) => {
            const isLend = debt.type === 'LEND';
            return (
              <div
                key={debt.id}
                className="rounded-3xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl text-sm font-extrabold text-white ${
                        isLend ? 'bg-emerald-600' : 'bg-rose-500'
                      }`}
                    >
                      {debt.personName.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="truncate text-sm font-bold text-slate-900">
                          {debt.personName}
                        </h4>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isLend
                              ? 'bg-emerald-50 text-income'
                              : 'bg-rose-50 text-expense'
                          }`}
                        >
                          {isLend ? t('debts.lendFilter') : t('debts.borrowFilter')}
                        </span>
                        {debt.isOverdue && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            <AlertCircle className="h-2.5 w-2.5" />
                            <span>{t('debts.overdueBadge')}</span>
                          </span>
                        )}
                        {debt.isSettled && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            <span>{t('debts.settledBadge')}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {t('debts.walletLabel')}:{' '}
                        <strong className="text-slate-700">
                          {localizeAccountName(debt.accountId, debt.accountName)}
                        </strong>
                        {' • '}
                        {debt.openedDate.split('-').reverse().join('/')}
                        {debt.dueDate
                          ? ` • ${t('debts.dueDate')}: ${debt.dueDate.split('-').reverse().join('/')}`
                          : ''}
                      </p>
                      {debt.note && (
                        <p className="mt-0.5 truncate text-[11px] italic text-slate-400">
                          “{debt.note}”
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-2.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isLend ? 'bg-income' : 'bg-transfer'
                      }`}
                      style={{ width: `${debt.progressPct}%` }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                    <span>
                      {t('debts.remaining')}:{' '}
                      <strong className={isLend ? 'text-income' : 'text-expense'}>
                        {formatMoney(debt.remainingAmount, { hidden: hideBalance })}
                      </strong>
                    </span>
                    <span>
                      {t('debts.principal')}:{' '}
                      {formatMoney(debt.principalAmount, { hidden: hideBalance })}
                    </span>
                  </div>
                </div>

                <div className="mt-2.5 flex items-center gap-1.5">
                  {!debt.isSettled && (
                    <button
                      type="button"
                      onClick={() => openRepayModal(debt)}
                      className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl border-b-2 py-1.5 text-[11px] font-bold text-white active:translate-y-0.5 active:scale-95 ${
                        isLend
                          ? 'border-emerald-700 bg-emerald-600'
                          : 'border-blue-700 bg-transfer'
                      }`}
                    >
                      {isLend ? (
                        <ArrowDownLeft className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      )}
                      <span>{isLend ? t('debts.collectBtn') : t('debts.repayBtn')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void openHistory(debt)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200 active:scale-95"
                  >
                    <History className="h-3.5 w-3.5" />
                    <span>{t('debts.historyBtn')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDelete(debt.id)}
                    aria-label={t('app.delete')}
                    className={`rounded-xl px-2.5 py-1.5 text-[11px] font-bold ring-1 active:scale-95 ${
                      confirmDeleteId === debt.id
                        ? 'bg-expense text-white ring-expense'
                        : 'bg-white text-rose-500 ring-slate-200'
                    }`}
                  >
                    {confirmDeleteId === debt.id ? (
                      t('app.confirm')
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Debt Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setCreateOpen(false)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">{t('debts.addBtn')}</h4>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-full p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              <div className="flex gap-1.5 rounded-2xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setDebtType('LEND')}
                  className={`flex-1 rounded-xl py-1.5 text-xs font-bold ${
                    debtType === 'LEND' ? 'bg-income text-white shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {t('debts.typeLend')}
                </button>
                <button
                  type="button"
                  onClick={() => setDebtType('BORROW')}
                  className={`flex-1 rounded-xl py-1.5 text-xs font-bold ${
                    debtType === 'BORROW' ? 'bg-expense text-white shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {t('debts.typeBorrow')}
                </button>
              </div>

              <div>
                <input
                  type="text"
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder={t('debts.personPlaceholder')}
                  maxLength={50}
                  className="mt-1 w-full rounded-2xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 ring-1 ring-slate-200"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-500">
                  {t('debts.amountPlaceholder')} ({currencySpec.symbol})
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={amountText}
                  onChange={(e) => setAmountText(e.target.value.replace(/\D/g, ''))}
                  className="mt-1 w-full rounded-2xl bg-slate-50 px-3 py-2 text-sm font-bold text-slate-900 ring-1 ring-slate-200"
                />
                <p className="mt-0.5 text-[11px] font-semibold text-transfer">
                  {formatMoney(amountText ? Number(amountText) : 0)}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {currencySpec.quickChips.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => {
                        const cur = Number(amountText.replace(/\D/g, '') || '0');
                        setAmountText(String(cur + chip.amount));
                      }}
                      className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-slate-500">
                    {t('debts.walletLabel')}
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="mt-1 w-full rounded-2xl bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 ring-1 ring-slate-200"
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {localizeAccountName(acc.id, acc.name)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-500">
                    {t('debts.dueOptional')}
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1 w-full rounded-2xl bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 ring-1 ring-slate-200"
                  />
                </div>
              </div>

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('debts.notePlaceholder')}
                maxLength={100}
                className="w-full rounded-2xl bg-slate-50 px-3 py-2 text-xs text-slate-900 ring-1 ring-slate-200"
              />

              <p className="text-[10px] text-slate-400">{t('debts.autoBalanceHint')}</p>

              {formError && <p className="text-xs font-medium text-expense">{formError}</p>}

              <button
                type="button"
                onClick={() => void handleCreateDebt()}
                className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
              >
                {t('debts.saveDebtBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Repay / Collect Modal */}
      {repayTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setRepayTarget(null)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {repayTarget.type === 'LEND' ? t('debts.collectBtn') : t('debts.repayBtn')} —{' '}
                {repayTarget.personName}
              </h4>
              <button
                type="button"
                onClick={() => setRepayTarget(null)}
                className="rounded-full p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-1 text-xs text-slate-500">
              {t('debts.remaining')}:{' '}
              <strong className="text-slate-900">
                {formatMoney(repayTarget.remainingAmount, { hidden: hideBalance })}
              </strong>
            </p>

            <div className="mt-2.5 space-y-2.5">
              <input
                type="text"
                inputMode="numeric"
                value={repayAmountText}
                onChange={(e) => setRepayAmountText(e.target.value.replace(/\D/g, ''))}
                className="w-full rounded-2xl bg-slate-50 px-3 py-2 text-base font-bold text-slate-900 ring-1 ring-slate-200"
              />
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setRepayAmountText(String(Math.max(1, Math.round(repayTarget.remainingAmount / 2))))
                  }
                  className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-700"
                >
                  50%
                </button>
                <button
                  type="button"
                  onClick={() => setRepayAmountText(String(repayTarget.remainingAmount))}
                  className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-income ring-1 ring-emerald-200"
                >
                  {t('debts.settle100Btn')}
                </button>
              </div>

              <select
                value={repayAccountId}
                onChange={(e) => setRepayAccountId(e.target.value)}
                className="w-full rounded-2xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 ring-1 ring-slate-200"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {t('debts.walletLabel')}: {localizeAccountName(acc.id, acc.name)}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={repayNote}
                onChange={(e) => setRepayNote(e.target.value)}
                placeholder={t('debts.notePlaceholder')}
                maxLength={80}
                className="w-full rounded-2xl bg-slate-50 px-3 py-2 text-xs text-slate-900 ring-1 ring-slate-200"
              />

              {repayError && <p className="text-xs font-medium text-expense">{repayError}</p>}

              <button
                type="button"
                onClick={() => void handleConfirmRepay()}
                className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
              >
                {repayTarget.type === 'LEND'
                  ? t('debts.confirmCollect')
                  : t('debts.confirmRepay')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Repayment History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setHistoryTarget(null)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {t('debts.historyTitle', { name: historyTarget.personName })}
              </h4>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="rounded-full p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 max-h-60 space-y-2 overflow-y-auto">
              {repaymentLogs.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  {t('debts.emptyRepayments')}
                </p>
              ) : (
                repaymentLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between rounded-2xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200/70"
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        {log.repayDate.split('-').reverse().join('/')} •{' '}
                        {localizeAccountName(log.accountId, log.accountName)}
                      </p>
                      {log.note && <p className="text-[11px] text-slate-500">{log.note}</p>}
                    </div>
                    <span className="text-xs font-extrabold text-income">
                      {formatMoney(log.amount, { hidden: hideBalance })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
