import { Plus, Receipt } from 'lucide-react';
import { getTodayIsoDate } from '../../domain/formatters';
import type { DailyTransactionGroup, TransactionRecord } from '../../domain/types';
import { useI18n } from '../../i18n/useI18n';
import { CategoryIcon } from '../common/CategoryIcon';

interface CalendarHeatmapViewProps {
  monthKey: string;
  groups: DailyTransactionGroup[];
  selectedDate: string;
  hideBalance: boolean;
  onSelectDate: (isoDate: string) => void;
  onAddForDate: (isoDate: string) => void;
  onEditTx: (tx: TransactionRecord) => void;
  onViewReceipt?: (tx: TransactionRecord) => void;
}

export function formatCompactAmount(amount: number, lang = 'vi'): string {
  const abs = Math.abs(Math.trunc(amount));
  if (abs >= 1_000_000_000) {
    const val = abs / 1_000_000_000;
    const num = val >= 10 ? Math.round(val) : val.toFixed(1).replace(/\.0$/, '');
    return `${num}${lang === 'vi' ? 'tỷ' : 'B'}`;
  }
  if (abs >= 1_000_000) {
    const val = abs / 1_000_000;
    const num = val >= 10 ? Math.round(val) : val.toFixed(1).replace(/\.0$/, '');
    return `${num}${lang === 'vi' ? 'tr' : 'M'}`;
  }
  if (abs >= 1_000) {
    return `${Math.round(abs / 1_000)}k`;
  }
  return String(abs);
}

export function CalendarHeatmapView({
  monthKey,
  groups,
  selectedDate,
  hideBalance,
  onSelectDate,
  onAddForDate,
  onEditTx,
  onViewReceipt,
}: CalendarHeatmapViewProps) {
  const { t, language, formatMoney, localizeAccountName, localizeCategoryName } = useI18n();
  const today = getTodayIsoDate();
  const [year, month] = monthKey.split('-').map(Number);
  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const leadingBlanks = (firstDay.getUTCDay() + 6) % 7;

  const groupMap = new Map(groups.map((g) => [g.date, g]));
  let maxExpense = 0;
  for (const g of groups) {
    if (g.dailyExpense > maxExpense) maxExpense = g.dailyExpense;
  }

  const todayMonth = today.slice(0, 7);
  const cutoffDay =
    monthKey === todayMonth ? Number(today.slice(8, 10)) : monthKey < todayMonth ? daysInMonth : 0;

  let noSpendDaysCount = 0;
  const cells: Array<string | null> = [];
  for (let i = 0; i < leadingBlanks; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${monthKey}-${d.toString().padStart(2, '0')}`;
    cells.push(iso);
    const g = groupMap.get(iso);
    if (d <= cutoffDay && (!g || g.dailyExpense === 0)) {
      noSpendDaysCount += 1;
    }
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const selectedGroup = groupMap.get(selectedDate);
  const weekdayHeaders = [
    t('quickAdd.weekday.mon'),
    t('quickAdd.weekday.tue'),
    t('quickAdd.weekday.wed'),
    t('quickAdd.weekday.thu'),
    t('quickAdd.weekday.fri'),
    t('quickAdd.weekday.sat'),
    t('quickAdd.weekday.sun'),
  ];

  return (
    <div className="space-y-3">
      {/* Month Heatmap Grid */}
      <div className="rounded-3xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
        <div className="mb-2 flex items-center justify-between text-[11px]">
          <span className="font-bold text-slate-800">
            {t('history.heatmapTitle', { month: `${month}/${year}` })}
          </span>
          {cutoffDay > 0 && (
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-bold text-income ring-1 ring-emerald-200">
              {t('history.noSpendDays', { count: noSpendDaysCount })}
            </span>
          )}
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {weekdayHeaders.map((wd) => (
            <div key={wd} className="pb-1 text-[10px] font-bold text-slate-400">
              {wd}
            </div>
          ))}

          {cells.map((iso, idx) => {
            if (!iso) return <div key={`empty_${idx}`} className="h-12" />;

            const dayNum = Number(iso.slice(8, 10));
            const grp = groupMap.get(iso);
            const inc = grp?.dailyIncome ?? 0;
            const exp = grp?.dailyExpense ?? 0;
            const isSelected = iso === selectedDate;
            const isToday = iso === today;

            let heatClass = 'bg-slate-50 text-slate-700 ring-slate-200/70';
            if (exp > 0 && maxExpense > 0) {
              const ratio = exp / maxExpense;
              if (ratio > 0.7) {
                heatClass = 'bg-rose-100 text-rose-950 ring-rose-300';
              } else if (ratio > 0.35) {
                heatClass = 'bg-orange-100/90 text-slate-900 ring-orange-300/80';
              } else {
                heatClass = 'bg-amber-50 text-slate-800 ring-amber-200/80';
              }
            } else if (inc > 0) {
              heatClass = 'bg-emerald-50 text-emerald-900 ring-emerald-200';
            }

            return (
              <button
                key={iso}
                type="button"
                data-testid={`cal-day-${iso}`}
                onClick={() => onSelectDate(iso)}
                className={`flex h-12 flex-col items-center justify-start rounded-xl px-0.5 py-1 ring-1 transition active:scale-95 ${heatClass} ${
                  isSelected ? 'ring-2 ring-slate-900 shadow-sm' : ''
                }`}
              >
                <span
                  className={`text-[11px] font-bold leading-none ${
                    isToday ? 'text-transfer underline' : ''
                  }`}
                >
                  {dayNum}
                </span>

                {(inc > 0 || exp > 0) && (
                  <div className="mt-1 flex flex-col items-center gap-0.5 leading-none">
                    {hideBalance ? (
                      <div className="flex gap-0.5">
                        {inc > 0 && <span className="h-1.5 w-1.5 rounded-full bg-income" />}
                        {exp > 0 && <span className="h-1.5 w-1.5 rounded-full bg-expense" />}
                      </div>
                    ) : (
                      <>
                        {exp > 0 && (
                          <span className="text-[9px] font-bold text-expense">
                            -{formatCompactAmount(exp, language)}
                          </span>
                        )}
                        {inc > 0 && (
                          <span className="text-[9px] font-bold text-income">
                            +{formatCompactAmount(inc, language)}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Heat Legend */}
        <div className="mt-2.5 flex items-center justify-end gap-2 text-[10px] font-medium text-slate-500">
          <span>{t('history.heatLevel')}</span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded bg-amber-100 ring-1 ring-amber-300" />
            {t('history.heatLight')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded bg-orange-200 ring-1 ring-orange-400" />
            {t('history.heatMed')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded bg-rose-200 ring-1 ring-rose-400" />
            {t('history.heatHigh')}
          </span>
        </div>
      </div>

      {/* Selected Day Detail Card */}
      <div className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200/80">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/90 px-3.5 py-2.5">
          <div>
            <p className="text-xs font-extrabold text-slate-900">
              {selectedDate === today
                ? `${t('app.today')} (${selectedDate.split('-').reverse().join('/')})`
                : t('history.dateLabel', { date: selectedDate.split('-').reverse().join('/') })}
            </p>
            <div className="flex items-center gap-2 text-[11px] font-semibold">
              <span className="text-income">
                {t('hud.incomeShort')}:{' '}
                {formatMoney(selectedGroup?.dailyIncome ?? 0, {
                  showPlus: (selectedGroup?.dailyIncome ?? 0) > 0,
                  hidden: hideBalance,
                })}
              </span>
              <span className="text-slate-300">•</span>
              <span className="text-expense">
                {t('hud.expenseShort')}:{' '}
                {formatMoney(-(selectedGroup?.dailyExpense ?? 0), { hidden: hideBalance })}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onAddForDate(selectedDate)}
            className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('history.recordThisDay')}</span>
          </button>
        </div>

        {!selectedGroup || selectedGroup.items.length === 0 ? (
          <p className="px-4 py-5 text-center text-xs text-slate-400">
            {t('history.noTxThisDay')}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {selectedGroup.items.map((tx) => {
              const isTransfer = tx.type === 'TRANSFER';
              const srcAcc = localizeAccountName(tx.accountId, tx.accountName);
              const dstAcc = tx.toAccountId
                ? localizeAccountName(tx.toAccountId, tx.toAccountName ?? '')
                : tx.toAccountName ?? '';
              const title = isTransfer
                ? t('history.transferTitle', { from: srcAcc, to: dstAcc })
                : localizeCategoryName(tx.categoryId, tx.categoryName) ||
                  t('history.transferLabel');
              const badgeColor = isTransfer ? '#2563EB' : (tx.categoryColor ?? '#64748B');
              const amountText = formatMoney(
                tx.type === 'EXPENSE' ? -tx.amount : tx.amount,
                { showPlus: tx.type === 'INCOME', hidden: hideBalance }
              );
              const amountTone =
                tx.type === 'INCOME'
                  ? 'text-income'
                  : tx.type === 'EXPENSE'
                    ? 'text-expense'
                    : 'text-transfer';

              return (
                <div
                  key={tx.id}
                  className="flex w-full items-center gap-2 px-3.5 py-2.5 transition active:bg-slate-50"
                >
                  <button
                    type="button"
                    onClick={() => onEditTx(tx)}
                    className="flex min-w-0 flex-1 items-center justify-between gap-2.5 text-left"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: badgeColor }}
                      >
                        <CategoryIcon
                          name={isTransfer ? 'transfer' : tx.categoryIcon}
                          className="h-4 w-4"
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-slate-900">{title}</p>
                        <p className="truncate text-[11px] text-slate-500">
                          {tx.note ? `${tx.note} • ${srcAcc}` : srcAcc}
                        </p>
                      </div>
                    </div>
                    <span className={`shrink-0 text-xs font-bold ${amountTone}`}>{amountText}</span>
                  </button>
                  {tx.receiptUri && tx.receiptSource && onViewReceipt && (
                    <button
                      type="button"
                      data-testid={`cal-view-receipt-btn-${tx.id}`}
                      aria-label={t('receipt.viewReceiptAria')}
                      onClick={() => onViewReceipt(tx)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-transfer ring-1 ring-blue-200/80 active:scale-95"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
