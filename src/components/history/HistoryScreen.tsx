import { useEffect, useState } from 'react';
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, List, Receipt, Search } from 'lucide-react';
import {
  getNextMonthKey,
  getPreviousMonthKey,
  getTodayIsoDate,
} from '../../domain/formatters';
import type { TransactionRecord } from '../../domain/types';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore } from '../../store/useAppStore';
import { CategoryIcon } from '../common/CategoryIcon';
import { ReceiptLightboxModal } from '../receipt/ReceiptLightboxModal';
import { CalendarHeatmapView } from './CalendarHeatmapView';

export function HistoryScreen() {
  const selectedMonthKey = useAppStore((s) => s.selectedMonthKey);
  const setSelectedMonth = useAppStore((s) => s.setSelectedMonth);
  const accounts = useAppStore((s) => s.accounts);
  const historyAccountId = useAppStore((s) => s.historyAccountId);
  const historySearchQuery = useAppStore((s) => s.historySearchQuery);
  const setHistoryFilter = useAppStore((s) => s.setHistoryFilter);
  const historyGroups = useAppStore((s) => s.historyGroups);
  const hideBalance = useAppStore((s) => s.settings.hideBalance);
  const openQuickAdd = useAppStore((s) => s.openQuickAdd);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const { t, formatMoney, localizeAccountName, localizeCategoryName } = useI18n();

  const today = getTodayIsoDate();
  const [viewMode, setViewMode] = useState<'LIST' | 'CALENDAR'>('LIST');
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string>(today);
  const [viewingReceiptTx, setViewingReceiptTx] = useState<TransactionRecord | null>(null);
  const [searchInput, setSearchInput] = useState(historySearchQuery);
  const [year, month] = selectedMonthKey.split('-');

  useEffect(() => {
    setSearchInput(historySearchQuery);
  }, [historySearchQuery]);

  useEffect(() => {
    if (searchInput === historySearchQuery) return;
    const timer = window.setTimeout(() => {
      void setHistoryFilter({ searchQuery: searchInput });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchInput, historySearchQuery, setHistoryFilter]);

  useEffect(() => {
    if (selectedCalendarDate.slice(0, 7) !== selectedMonthKey) {
      if (today.slice(0, 7) === selectedMonthKey) {
        setSelectedCalendarDate(today);
      } else {
        setSelectedCalendarDate(historyGroups[0]?.date ?? `${selectedMonthKey}-01`);
      }
    }
  }, [selectedMonthKey, selectedCalendarDate, today, historyGroups]);

  return (
    <section className="flex flex-1 flex-col overflow-hidden px-3 pb-3">
      {/* Header & Month Switcher */}
      <div className="flex items-center justify-between gap-2 pb-2">
        <button
          type="button"
          onClick={() => void setActiveTab('OFFICE')}
          className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200 active:scale-95"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t('app.backToOffice')}</span>
        </button>

        <div className="flex items-center gap-1 rounded-full bg-white px-2 py-1 ring-1 ring-slate-200">
          <button
            type="button"
            aria-label={t('history.prevMonthAria')}
            onClick={() => void setSelectedMonth(getPreviousMonthKey(selectedMonthKey))}
            className="rounded-full p-1 text-slate-600 active:bg-slate-100"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[88px] text-center text-xs font-bold text-slate-800">
            {t('history.monthHeading', { month: Number(month), year })}
          </span>
          <button
            type="button"
            aria-label={t('history.nextMonthAria')}
            onClick={() => void setSelectedMonth(getNextMonthKey(selectedMonthKey))}
            className="rounded-full p-1 text-slate-600 active:bg-slate-100"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Search Bar & View Mode Switch */}
      <div className="mb-2 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t('history.searchPlaceholder')}
            className="w-full rounded-2xl bg-white py-2.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-transfer"
          />
        </div>

        <div className="flex shrink-0 rounded-2xl bg-white p-1 ring-1 ring-slate-200">
          <button
            type="button"
            onClick={() => setViewMode('LIST')}
            aria-label={t('history.listViewAria')}
            className={`inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-bold transition ${
              viewMode === 'LIST' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            <span>{t('history.listLabel')}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('CALENDAR')}
            aria-label={t('history.calendarViewAria')}
            className={`inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-bold transition ${
              viewMode === 'CALENDAR' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            <span>{t('history.calendarLabel')}</span>
          </button>
        </div>
      </div>

      {/* Wallet Filter Chips */}
      <div className="mb-2.5 flex shrink-0 gap-1.5 overflow-x-auto pb-0.5">
        <button
          type="button"
          onClick={() => void setHistoryFilter({ accountId: null })}
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
            historyAccountId === null
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 ring-1 ring-slate-200'
          }`}
        >
          {t('history.allWallets')}
        </button>
        {accounts.map((acc) => (
          <button
            key={acc.id}
            type="button"
            onClick={() => void setHistoryFilter({ accountId: acc.id })}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
              historyAccountId === acc.id
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 ring-1 ring-slate-200'
            }`}
          >
            {localizeAccountName(acc.id, acc.name)}
          </button>
        ))}
      </div>

      {/* Grouped Transaction List OR Calendar Heatmap View */}
      <div className="flex-1 space-y-3 overflow-y-auto pb-4">
        {viewMode === 'CALENDAR' ? (
          <CalendarHeatmapView
            monthKey={selectedMonthKey}
            groups={historyGroups}
            selectedDate={selectedCalendarDate}
            hideBalance={hideBalance}
            onSelectDate={setSelectedCalendarDate}
            onAddForDate={(isoDate) => openQuickAdd(null, isoDate)}
            onEditTx={(tx) => openQuickAdd(tx)}
            onViewReceipt={(tx) => setViewingReceiptTx(tx)}
          />
        ) : historyGroups.length === 0 ? (
          <div className="rounded-3xl bg-white p-8 text-center ring-1 ring-slate-200">
            <p className="text-sm font-semibold text-slate-700">{t('history.emptyMonth')}</p>
            <p className="mt-1 text-xs text-slate-400">{t('history.emptyHint')}</p>
          </div>
        ) : (
          historyGroups.map((group) => (
            <div
              key={group.date}
              className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200/80"
            >
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3.5 py-2">
                <span className="text-xs font-bold text-slate-700">
                  {group.date === today
                    ? t('app.today')
                    : group.date.split('-').reverse().join('/')}
                </span>
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  {group.dailyIncome > 0 && (
                    <span className="text-income">
                      {formatMoney(group.dailyIncome, { showPlus: true, hidden: hideBalance })}
                    </span>
                  )}
                  {group.dailyExpense > 0 && (
                    <span className="text-expense">
                      {formatMoney(-group.dailyExpense, { hidden: hideBalance })}
                    </span>
                  )}
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {group.items.map((tx) => {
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
                        onClick={() => openQuickAdd(tx)}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2.5 text-left"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl text-white"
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
                        <span className={`shrink-0 text-xs font-bold ${amountTone}`}>
                          {amountText}
                        </span>
                      </button>
                      {tx.receiptUri && tx.receiptSource && (
                        <button
                          type="button"
                          data-testid={`view-receipt-btn-${tx.id}`}
                          aria-label={t('receipt.viewReceiptAria')}
                          onClick={() => setViewingReceiptTx(tx)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-transfer ring-1 ring-blue-200/80 active:scale-95"
                        >
                          <Receipt className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {viewingReceiptTx?.receiptUri && viewingReceiptTx.receiptSource && (
        <ReceiptLightboxModal
          uri={viewingReceiptTx.receiptUri}
          source={viewingReceiptTx.receiptSource}
          onClose={() => setViewingReceiptTx(null)}
        />
      )}
    </section>
  );
}
