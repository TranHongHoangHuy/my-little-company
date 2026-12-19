import { useState } from 'react';
import { CalendarClock, Check, Pencil, Plus, Repeat, SkipForward, Trash2, X } from 'lucide-react';
import { getTodayIsoDate } from '../../domain/formatters';
import type { RecurringFrequency, RecurringTemplateView } from '../../domain/types';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore } from '../../store/useAppStore';
import { CategoryIcon } from '../common/CategoryIcon';
import { useModalBackHandler } from '../../utils/backNavigation';

export function DueRecurringBanner() {
  const dueTemplates = useAppStore((s) => s.dueRecurringTemplates);
  const hideBalance = useAppStore((s) => s.settings.hideBalance);
  const applyDueRecurring = useAppStore((s) => s.applyDueRecurring);
  const skipDueRecurring = useAppStore((s) => s.skipDueRecurring);
  const { t, formatMoney, localizeAccountName } = useI18n();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (dueTemplates.length === 0) return null;

  const item = dueTemplates[0];
  const remaining = dueTemplates.length - 1;
  const isBusy = busyId === item.id;

  const handleApply = async () => {
    setBusyId(item.id);
    setErrorMsg(null);
    try {
      await applyDueRecurring(item.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSkip = async () => {
    setBusyId(item.id);
    setErrorMsg(null);
    try {
      await skipDueRecurring(item.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
    } finally {
      setBusyId(null);
    }
  };

  const formattedDate = item.nextDueDate.split('-').reverse().join('/');

  return (
    <div className="z-20 mx-3 mb-1.5 shrink-0 rounded-2xl border border-amber-200 bg-amber-50/95 px-3 py-2 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
            style={{ backgroundColor: item.categoryColor }}
          >
            <CategoryIcon name={item.categoryIcon} className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-xs font-bold text-slate-900">{item.title}</p>
              {remaining > 0 && (
                <span className="shrink-0 rounded-full bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                  {t('recurring.extraCount', { count: remaining })}
                </span>
              )}
            </div>
            <p className="truncate text-[11px] font-semibold text-slate-600">
              <span className={item.type === 'INCOME' ? 'text-income' : 'text-expense'}>
                {formatMoney(item.type === 'INCOME' ? item.amount : -item.amount, {
                  showPlus: item.type === 'INCOME',
                  hidden: hideBalance,
                })}
              </span>
              <span className="mx-1 text-slate-300">•</span>
              <span>{localizeAccountName(item.accountId, item.accountName)}</span>
              <span className="mx-1 text-slate-300">•</span>
              <span>{formattedDate}</span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleSkip()}
            className="inline-flex items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200 active:scale-95 disabled:opacity-50"
          >
            <SkipForward className="h-3 w-3" />
            <span>{t('recurring.skipBtn')}</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleApply()}
            className="inline-flex items-center gap-1 rounded-xl border-b-2 border-emerald-700 bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm active:translate-y-0.5 active:scale-95 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{t('recurring.approveBtn')}</span>
          </button>
        </div>
      </div>

      {errorMsg && <p className="mt-1 text-[11px] font-medium text-expense">{errorMsg}</p>}
    </div>
  );
}

export function RecurringManagerCard() {
  const recurringTemplates = useAppStore((s) => s.recurringTemplates);
  const categories = useAppStore((s) => s.categories);
  const accounts = useAppStore((s) => s.accounts);
  const hideBalance = useAppStore((s) => s.settings.hideBalance);
  const createRecurringTemplate = useAppStore((s) => s.createRecurringTemplate);
  const updateRecurringTemplate = useAppStore((s) => s.updateRecurringTemplate);
  const removeRecurringTemplate = useAppStore((s) => s.removeRecurringTemplate);

  const { t, currencySpec, formatMoney, localizeAccountName, localizeCategoryName } = useI18n();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringTemplateView | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'INCOME' | 'EXPENSE'>('EXPENSE');
  const [amountText, setAmountText] = useState('');
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [frequency, setFrequency] = useState<RecurringFrequency>('MONTHLY');
  const [startDate, setStartDate] = useState(getTodayIsoDate());
  const [autoApply, setAutoApply] = useState(false);
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  useModalBackHandler(formOpen, () => setFormOpen(false));

  const filteredCats = categories.filter((c) => c.type === type);

  const openCreateForm = () => {
    const defaultCats = categories.filter((c) => c.type === 'EXPENSE');
    setEditing(null);
    setTitle('');
    setType('EXPENSE');
    setAmountText('');
    setAccountId(accounts[0]?.id ?? 'acc_cash');
    setCategoryId(defaultCats[0]?.id ?? '');
    setFrequency('MONTHLY');
    setStartDate(getTodayIsoDate());
    setAutoApply(false);
    setNote('');
    setErrorMsg(null);
    setFormOpen(true);
  };

  const openEditForm = (tpl: RecurringTemplateView) => {
    setEditing(tpl);
    setTitle(tpl.title);
    setType(tpl.type);
    setAmountText(String(tpl.amount));
    setAccountId(tpl.accountId);
    setCategoryId(tpl.categoryId);
    setFrequency(tpl.frequency);
    setStartDate(tpl.nextDueDate);
    setAutoApply(tpl.autoApply);
    setNote(tpl.note);
    setErrorMsg(null);
    setFormOpen(true);
  };

  const handleTypeSwitch = (nextType: 'INCOME' | 'EXPENSE') => {
    setType(nextType);
    const firstCat = categories.find((c) => c.type === nextType);
    setCategoryId(firstCat?.id ?? '');
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    const amount = Number(amountText.replace(/\D/g, ''));
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setErrorMsg(t('quickAdd.errAmount'));
      return;
    }
    try {
      if (editing) {
        await updateRecurringTemplate(editing.id, {
          title,
          amount,
          categoryId,
          accountId,
          frequency,
          nextDueDate: startDate,
          autoApply,
          note,
        });
      } else {
        await createRecurringTemplate({
          title,
          type,
          amount,
          categoryId,
          accountId,
          frequency,
          startDate,
          autoApply,
          note,
        });
      }
      setFormOpen(false);
      setEditing(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
    }
  };

  return (
    <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Repeat className="h-4 w-4 text-transfer" />
          <h3 className="text-sm font-bold text-slate-900">{t('recurring.managerTitle')}</h3>
        </div>
        <button
          type="button"
          onClick={formOpen ? () => setFormOpen(false) : openCreateForm}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white active:scale-95"
        >
          {formOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          <span>{formOpen ? t('app.close') : t('recurring.addBtn')}</span>
        </button>
      </div>

      {formOpen && (
        <div className="mb-3 space-y-2 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
          {!editing && (
            <div className="flex gap-1.5">
              {(['EXPENSE', 'INCOME'] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => handleTypeSwitch(tp)}
                  className={`flex-1 rounded-xl py-1.5 text-[11px] font-bold ${
                    type === tp
                      ? tp === 'EXPENSE'
                        ? 'bg-expense text-white'
                        : 'bg-income text-white'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200'
                  }`}
                >
                  {tp === 'EXPENSE' ? t('quickAdd.expense') : t('quickAdd.income')}
                </button>
              ))}
            </div>
          )}

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('recurring.titlePlaceholder')}
            maxLength={60}
            className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-transfer"
          />

          <div className="grid grid-cols-2 gap-2">
            <div>
              <input
                type="text"
                inputMode="numeric"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value.replace(/\D/g, ''))}
                placeholder={`${t('debts.amountPlaceholder')} (${currencySpec.symbol})`}
                className="w-full rounded-xl bg-white px-3 py-2 text-xs font-bold text-slate-900 ring-1 ring-slate-200"
              />
              {amountText && (
                <p className="mt-0.5 text-[10px] font-semibold text-transfer">
                  {formatMoney(Number(amountText))}
                </p>
              )}
            </div>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-xl bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 ring-1 ring-slate-200"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="rounded-xl bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 ring-1 ring-slate-200"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {localizeAccountName(acc.id, acc.name)}
                </option>
              ))}
            </select>

            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="rounded-xl bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 ring-1 ring-slate-200"
            >
              {filteredCats.map((c) => (
                <option key={c.id} value={c.id}>
                  {localizeCategoryName(c.id, c.name)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-1.5">
            {(['MONTHLY', 'WEEKLY'] as const).map((freq) => (
              <button
                key={freq}
                type="button"
                onClick={() => setFrequency(freq)}
                className={`flex-1 rounded-xl py-1.5 text-[11px] font-semibold ${
                  frequency === freq
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 ring-1 ring-slate-200'
                }`}
              >
                {freq === 'MONTHLY' ? t('recurring.monthly') : t('recurring.weekly')}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAutoApply(!autoApply)}
            className="flex w-full items-center justify-between rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200"
          >
            <span className="text-[11px] font-semibold text-slate-700">
              {t('recurring.autoApplyToggle')}
            </span>
            <span
              className={`flex h-4 w-8 items-center rounded-full p-0.5 transition ${
                autoApply ? 'justify-end bg-income' : 'justify-start bg-slate-300'
              }`}
            >
              <span className="h-3 w-3 rounded-full bg-white" />
            </span>
          </button>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('quickAdd.notePlaceholder')}
            maxLength={100}
            className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-800 ring-1 ring-slate-200"
          />

          {errorMsg && <p className="text-[11px] font-medium text-expense">{errorMsg}</p>}

          <button
            type="button"
            onClick={() => void handleSubmit()}
            className="w-full rounded-xl bg-transfer py-2 text-xs font-bold text-white shadow-sm active:scale-95"
          >
            {editing ? t('recurring.saveSchedule') : t('recurring.createSchedule')}
          </button>
        </div>
      )}

      {recurringTemplates.length === 0 ? (
        <p className="text-xs text-slate-400">{t('recurring.emptyRecurring')}</p>
      ) : (
        <div className="space-y-2">
          {recurringTemplates.map((tpl) => (
            <div
              key={tpl.id}
              className={`flex items-center justify-between gap-2 rounded-2xl p-2.5 ring-1 ${
                tpl.isActive
                  ? 'bg-slate-50 ring-slate-200/80'
                  : 'bg-slate-100 opacity-60 ring-slate-200'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: tpl.categoryColor }}
                >
                  <CategoryIcon name={tpl.categoryIcon} className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-bold text-slate-900">{tpl.title}</p>
                    <span className="shrink-0 rounded-full bg-white px-1.5 py-0.5 text-[9px] font-bold text-slate-600 ring-1 ring-slate-200">
                      {tpl.autoApply ? t('recurring.autoBadge') : t('recurring.oneTapBadge')}
                    </span>
                  </div>
                  <p className="truncate text-[11px] text-slate-500">
                    <span className={tpl.type === 'INCOME' ? 'font-bold text-income' : 'font-bold text-expense'}>
                      {formatMoney(tpl.type === 'INCOME' ? tpl.amount : -tpl.amount, {
                        showPlus: tpl.type === 'INCOME',
                        hidden: hideBalance,
                      })}
                    </span>
                    {' • '}
                    {tpl.frequency === 'MONTHLY' ? t('recurring.monthly') : t('recurring.weekly')}
                    {' • '}
                    <CalendarClock className="inline h-3 w-3 text-slate-400" />{' '}
                    {tpl.nextDueDate.split('-').reverse().join('/')}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void updateRecurringTemplate(tpl.id, { isActive: !tpl.isActive })}
                  className={`rounded-lg px-2 py-1 text-[10px] font-bold ring-1 ${
                    tpl.isActive
                      ? 'bg-emerald-50 text-income ring-emerald-200'
                      : 'bg-white text-slate-500 ring-slate-200'
                  }`}
                >
                  {tpl.isActive ? t('recurring.active') : t('recurring.paused')}
                </button>
                <button
                  type="button"
                  onClick={() => openEditForm(tpl)}
                  aria-label={t('app.edit')}
                  className="rounded-xl bg-white p-1.5 text-slate-500 ring-1 ring-slate-200 active:scale-95"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void removeRecurringTemplate(tpl.id)}
                  aria-label={t('app.delete')}
                  className="rounded-xl bg-white p-1.5 text-rose-500 ring-1 ring-slate-200 active:scale-95"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
