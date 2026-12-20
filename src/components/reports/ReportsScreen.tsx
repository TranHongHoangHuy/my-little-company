import { useEffect, useState } from 'react';
import { ArrowLeft, Award, BarChart3, ChevronLeft, ChevronRight, SlidersHorizontal, Tag, Users, X } from 'lucide-react';
import {
  getNextMonthKey,
  getPreviousMonthKey,
} from '../../domain/formatters';
import type { AnnualReport, Category } from '../../domain/types';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore } from '../../store/useAppStore';
import { useModalBackHandler } from '../../utils/backNavigation';
import { CategoryIcon } from '../common/CategoryIcon';
import { DebtsSection } from '../debts/DebtsSection';
import { SavingGoalsSection } from '../goals/SavingGoalsSection';
import { CeoReportCardModal } from './CeoReportCardModal';
import { CfoInsightsCard } from './CfoInsightsCard';
import { DonutChart } from './DonutChart';
import { SixMonthTrendChart } from './SixMonthTrendChart';

export function ReportsScreen() {
  const selectedMonthKey = useAppStore((s) => s.selectedMonthKey);
  const setSelectedMonth = useAppStore((s) => s.setSelectedMonth);
  const reportsSubTab = useAppStore((s) => s.reportsSubTab);
  const setReportsSubTab = useAppStore((s) => s.setReportsSubTab);
  const report = useAppStore((s) => s.selectedMonthReport);
  const sixMonthTrend = useAppStore((s) => s.sixMonthTrend);
  const ceoReportCard = useAppStore((s) => s.ceoReportCard);
  const cfoInsight = useAppStore((s) => s.cfoInsight);
  const debtSummary = useAppStore((s) => s.debtSummary);
  const companyState = useAppStore((s) => s.companyState);
  const budgets = useAppStore((s) => s.budgets);
  const categories = useAppStore((s) => s.categories);
  const hideBalance = useAppStore((s) => s.settings.hideBalance);
  const saveBudget = useAppStore((s) => s.saveBudget);
  const removeBudget = useAppStore((s) => s.removeBudget);
  const loadAnnualReport = useAppStore((s) => s.loadAnnualReport);
  const jumpToFilteredHistory = useAppStore((s) => s.jumpToFilteredHistory);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const {
    t,
    currencySpec,
    formatMoney,
    localizeCategoryName,
    localizeLevelTitle,
  } = useI18n();

  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [limitText, setLimitText] = useState('');
  const [ceoModalOpen, setCeoModalOpen] = useState(false);
  const [periodMode, setPeriodMode] = useState<'MONTH' | 'YEAR'>('MONTH');
  const [selectedYear, setSelectedYear] = useState(() => Number(selectedMonthKey.slice(0, 4)));
  const [annualReport, setAnnualReport] = useState<AnnualReport | null>(null);
  useModalBackHandler(editingCat !== null, () => setEditingCat(null));

  useEffect(() => {
    if (periodMode !== 'YEAR') return;
    void loadAnnualReport(selectedYear).then(setAnnualReport).catch(() => undefined);
  }, [periodMode, selectedYear, loadAnnualReport, report]);

  const [year, month] = selectedMonthKey.split('-');
  const expenseCategories = categories.filter((c) => c.type === 'EXPENSE');
  const budgetMap = new Map(budgets.map((b) => [b.categoryId, b]));
  const breakdownMap = new Map((report?.categoryBreakdown ?? []).map((b) => [b.categoryId, b]));

  const openBudgetModal = (cat: Category) => {
    const existing = budgetMap.get(cat.id);
    setEditingCat(cat);
    const defaultBudget =
      currencySpec.code === 'VND' ? 3_000_000 : currencySpec.tierLargeThreshold * 5;
    setLimitText(existing ? String(existing.limitAmount) : String(defaultBudget));
  };

  const handleSaveBudget = async () => {
    if (!editingCat) return;
    const digits = limitText.replace(/\D/g, '');
    const parsed = Number(digits);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) return;
    await saveBudget(editingCat.id, parsed);
    setEditingCat(null);
  };

  const handleDeleteBudget = async () => {
    if (!editingCat) return;
    await removeBudget(editingCat.id);
    setEditingCat(null);
  };

  const changePct = report?.expenseChangePct;
  const totalIncome = report?.totalIncome ?? 0;
  const totalExpense = report?.totalExpense ?? 0;
  const netSavings = report?.netSavings ?? 0;
  const openDebtsCount = debtSummary.activeLendCount + debtSummary.activeBorrowCount;

  return (
    <section className="flex flex-1 flex-col overflow-hidden px-3 pb-3">
      {/* Header & Month Switcher */}
      <div className="flex items-center justify-between gap-2 pb-2">
        <button
          type="button"
          onClick={() => void setActiveTab('OFFICE')}
          className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200 active:scale-95 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t('app.backToOffice')}</span>
        </button>

        {periodMode === 'YEAR' ? (
          <div className="flex items-center gap-1 rounded-full bg-white px-2 py-1 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
            <button
              type="button"
              onClick={() => setSelectedYear((y) => y - 1)}
              className="rounded-full p-1 text-slate-600 dark:text-slate-300"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[68px] text-center text-xs font-bold text-slate-800 dark:text-slate-100">
              {selectedYear}
            </span>
            <button
              type="button"
              onClick={() => setSelectedYear((y) => y + 1)}
              className="rounded-full p-1 text-slate-600 dark:text-slate-300"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1 rounded-full bg-white px-2 py-1 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
            <button
              type="button"
              aria-label={t('history.prevMonthAria')}
              onClick={() => void setSelectedMonth(getPreviousMonthKey(selectedMonthKey))}
              className="rounded-full p-1 text-slate-600 active:bg-slate-100 dark:text-slate-300"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[88px] text-center text-xs font-bold text-slate-800 dark:text-slate-100">
              {t('history.monthHeading', { month: Number(month), year })}
            </span>
            <button
              type="button"
              aria-label={t('history.nextMonthAria')}
              onClick={() => void setSelectedMonth(getNextMonthKey(selectedMonthKey))}
              className="rounded-full p-1 text-slate-600 active:bg-slate-100 dark:text-slate-300"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Sub-Tabs */}
      <div className="mb-2.5 flex gap-1.5 rounded-2xl bg-white p-1 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        <button
          type="button"
          onClick={() => setReportsSubTab('ANALYTICS')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
            reportsSubTab === 'ANALYTICS'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          <span>{t('reports.tabAnalytics')}</span>
        </button>
        <button
          type="button"
          onClick={() => setReportsSubTab('DEBTS')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
            reportsSubTab === 'DEBTS'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          <span>{t('reports.tabDebts')}</span>
          {openDebtsCount > 0 && (
            <span className="rounded-full bg-transfer px-1.5 py-0.5 text-[10px] leading-none text-white">
              {openDebtsCount}
            </span>
          )}
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto pb-4">
        {reportsSubTab === 'DEBTS' ? (
          <DebtsSection />
        ) : (
          <>
            {/* Period Switch: Monthly / Annual (12 months) */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex rounded-full bg-white p-0.5 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
                <button
                  type="button"
                  onClick={() => setPeriodMode('MONTH')}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    periodMode === 'MONTH'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t('reports.modeMonthly')}
                </button>
                <button
                  type="button"
                  data-testid="reports-annual-toggle"
                  onClick={() => setPeriodMode('YEAR')}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    periodMode === 'YEAR'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t('reports.modeAnnual')}
                </button>
              </div>
            </div>

            {periodMode === 'YEAR' && annualReport ? (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-2xl bg-white p-2.5 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
                    <p className="text-[10px] font-semibold text-slate-400">{t('reports.totalIncome')}</p>
                    <p className="mt-1 truncate text-xs font-bold text-income">
                      {formatMoney(annualReport.totalIncome, { hidden: hideBalance })}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white p-2.5 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
                    <p className="text-[10px] font-semibold text-slate-400">{t('reports.totalExpense')}</p>
                    <p className="mt-1 truncate text-xs font-bold text-expense">
                      {formatMoney(annualReport.totalExpense, { hidden: hideBalance })}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white p-2.5 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
                    <p className="text-[10px] font-semibold text-slate-400">{t('reports.netSavings')}</p>
                    <p className={`mt-1 truncate text-xs font-bold ${annualReport.netSavings >= 0 ? 'text-transfer' : 'text-expense'}`}>
                      {formatMoney(annualReport.netSavings, { hidden: hideBalance })}
                    </p>
                  </div>
                </div>

                <SixMonthTrendChart
                  points={annualReport.months}
                  selectedMonthKey={selectedMonthKey}
                  hideBalance={hideBalance}
                  onSelectMonth={(mk) => {
                    void jumpToFilteredHistory({ scope: 'MONTH' }, mk);
                  }}
                />

                <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {t('reports.annualTopCategories', { year: annualReport.year })}
                  </h3>
                  <div className="mt-2.5 space-y-2">
                    {annualReport.categoryBreakdown.length === 0 ? (
                      <p className="text-xs text-slate-400">{t('reports.noExpenseYet')}</p>
                    ) : (
                      annualReport.categoryBreakdown.map((item) => (
                        <button
                          key={item.categoryId}
                          type="button"
                          onClick={() =>
                            void jumpToFilteredHistory({
                              scope: 'ALL',
                              categoryId: item.categoryId,
                              txType: 'EXPENSE',
                            })
                          }
                          className="flex w-full items-center justify-between rounded-2xl bg-slate-50 px-3 py-2 text-left text-xs ring-1 ring-slate-200/70 active:scale-[0.99] dark:bg-slate-800/70 dark:ring-slate-700"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: item.categoryColor }}
                            />
                            <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                              {localizeCategoryName(item.categoryId, item.categoryName)}
                            </span>
                          </div>
                          <span className="shrink-0 font-bold text-slate-900 dark:text-slate-100">
                            {formatMoney(item.amount, { hidden: hideBalance })} ({item.percentage}%)
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>

                {annualReport.tagBreakdown.length > 0 && (
                  <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
                    <div className="flex items-center gap-1.5">
                      <Tag className="h-4 w-4 text-amber-500" />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {t('reports.tagBreakdownTitle')}
                      </h3>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {annualReport.tagBreakdown.map((tg) => (
                        <button
                          key={tg.tag}
                          type="button"
                          onClick={() =>
                            void jumpToFilteredHistory({ scope: 'ALL', tag: tg.tag })
                          }
                          className="rounded-full bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200 active:scale-95 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800"
                        >
                          #{tg.tag} • {formatMoney(tg.amount, { hidden: hideBalance })}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
            <>
            {/* 3 Core Summary Cards */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-white p-2.5 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
                <p className="text-[10px] font-semibold text-slate-400">
                  {t('reports.totalIncome')}
                </p>
                <p className="mt-1 truncate text-xs font-bold text-income">
                  {formatMoney(totalIncome, { hidden: hideBalance })}
                </p>
              </div>
              <div className="rounded-2xl bg-white p-2.5 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
                <p className="text-[10px] font-semibold text-slate-400">
                  {t('reports.totalExpense')}
                </p>
                <p className="mt-1 truncate text-xs font-bold text-expense">
                  {formatMoney(totalExpense, { hidden: hideBalance })}
                </p>
              </div>
              <div className="rounded-2xl bg-white p-2.5 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
                <p className="text-[10px] font-semibold text-slate-400">
                  {t('reports.netSavings')}
                </p>
                <p
                  className={`mt-1 truncate text-xs font-bold ${
                    netSavings >= 0 ? 'text-transfer' : 'text-expense'
                  }`}
                >
                  {formatMoney(netSavings, { hidden: hideBalance })}
                </p>
              </div>
            </div>

            {/* CFO Advisory & Safe-to-Spend Card */}
            {cfoInsight && <CfoInsightsCard insight={cfoInsight} hideBalance={hideBalance} />}

            {/* CEO Summary Card Banner */}
            {ceoReportCard && (
              <div className="flex items-center justify-between gap-2.5 rounded-3xl bg-gradient-to-r from-amber-50 via-white to-blue-50 p-3 shadow-sm ring-1 ring-amber-200/80">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-2xl border-b-2 border-amber-600 bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm">
                    <span className="text-[8px] font-bold leading-none">
                      {t('reports.gradeBadge')}
                    </span>
                    <span className="text-lg font-extrabold leading-tight">
                      {ceoReportCard.grade}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 text-xs font-bold text-slate-900">
                      <Award className="h-3.5 w-3.5 text-amber-500" />
                      <span className="truncate">
                        {t('ceo.title')} ({ceoReportCard.score}/100)
                      </span>
                    </div>
                    <p className="truncate text-[11px] font-medium text-slate-600">
                      {ceoReportCard.headline}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCeoModalOpen(true)}
                  className="shrink-0 rounded-2xl bg-slate-900 px-3 py-2 text-[11px] font-bold text-white shadow-sm active:scale-95"
                >
                  {t('ceo.openBtn')}
                </button>
              </div>
            )}

            {/* 6-Month Cashflow Trend Chart */}
            <SixMonthTrendChart
              points={sixMonthTrend}
              selectedMonthKey={selectedMonthKey}
              hideBalance={hideBalance}
              onSelectMonth={(mk) => void setSelectedMonth(mk)}
            />

            {/* Saving Goals Management */}
            <SavingGoalsSection />

            {/* Donut Chart + Month Comparison */}
            <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {t('reports.expenseBreakdownTitle')}
                </h3>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {changePct === null || changePct === undefined
                    ? t('reports.firstMonth')
                    : changePct === 0
                      ? t('reports.samePrevMonth')
                      : `${changePct > 0 ? '+' : ''}${changePct}% ${t('reports.vsPrevMonth')}`}
                </span>
              </div>

              <div className="mt-3 flex items-center gap-4">
                <DonutChart
                  items={report?.categoryBreakdown ?? []}
                  totalExpense={totalExpense}
                  hideBalance={hideBalance}
                  onSelectCategory={(categoryId) =>
                    void jumpToFilteredHistory(
                      { scope: 'MONTH', categoryId, txType: 'EXPENSE' },
                      selectedMonthKey
                    )
                  }
                />
                <div className="flex-1 space-y-1.5">
                  {(report?.categoryBreakdown ?? []).length === 0 ? (
                    <p className="text-xs text-slate-400">{t('reports.noExpenseYet')}</p>
                  ) : (
                    report!.categoryBreakdown.slice(0, 5).map((item) => (
                      <button
                        key={item.categoryId}
                        type="button"
                        onClick={() =>
                          void jumpToFilteredHistory(
                            { scope: 'MONTH', categoryId: item.categoryId, txType: 'EXPENSE' },
                            selectedMonthKey
                          )
                        }
                        className="flex w-full items-center justify-between text-xs active:opacity-70"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.categoryColor }}
                          />
                          <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                            {localizeCategoryName(item.categoryId, item.categoryName)}
                          </span>
                        </div>
                        <span className="shrink-0 font-bold text-slate-900 dark:text-slate-100">
                          {item.percentage}%
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Category Breakdown & Monthly Budgets */}
            <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">{t('reports.budgetsTitle')}</h3>
                <span className="text-[11px] text-slate-400">{t('reports.tapSetBudget')}</span>
              </div>

              <div className="space-y-2.5">
                {expenseCategories
                  .slice()
                  .sort((a, b) => {
                    const amtA = breakdownMap.get(a.id)?.amount ?? 0;
                    const amtB = breakdownMap.get(b.id)?.amount ?? 0;
                    return amtB - amtA || a.sortOrder - b.sortOrder;
                  })
                  .map((cat) => {
                    const spent = breakdownMap.get(cat.id)?.amount ?? 0;
                    const budget = budgetMap.get(cat.id);
                    const pct = budget
                      ? Math.min(100, Math.round((spent / budget.limitAmount) * 100))
                      : 0;
                    const barColor =
                      budget?.status === 'EXCEEDED'
                        ? 'bg-expense'
                        : budget?.status === 'WARNING'
                          ? 'bg-amber-500'
                          : 'bg-income';

                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => openBudgetModal(cat)}
                        className="w-full rounded-2xl bg-slate-50 p-2.5 text-left ring-1 ring-slate-200/70 transition active:scale-[0.99]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="flex h-7 w-7 items-center justify-center rounded-xl text-white"
                              style={{ backgroundColor: cat.color }}
                            >
                              <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                            </span>
                            <span className="text-xs font-bold text-slate-800">
                              {localizeCategoryName(cat.id, cat.name)}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                            <span>{formatMoney(spent, { hidden: hideBalance })}</span>
                            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" />
                          </div>
                        </div>

                        {budget ? (
                          <div className="mt-2">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className={`h-full rounded-full transition-all ${barColor}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="mt-1 flex justify-between text-[10px] font-medium text-slate-500">
                              <span>
                                {budget.status === 'EXCEEDED'
                                  ? t('reports.budgetExceeded')
                                  : budget.status === 'WARNING'
                                    ? t('reports.budgetWarning')
                                    : t('reports.budgetSafe')}
                              </span>
                              <span>
                                {formatMoney(budget.limitAmount, { hidden: hideBalance })}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <p className="mt-1 text-[10px] text-slate-400">
                            {t('reports.noBudgetSet')}
                          </p>
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>
            </>
            )}
          </>
        )}
      </div>

      {/* Budget Modal */}
      {editingCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setEditingCat(null)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {t('reports.budgetModalTitle', {
                  name: localizeCategoryName(editingCat.id, editingCat.name),
                })}
              </h4>
              <button
                type="button"
                onClick={() => setEditingCat(null)}
                className="rounded-full p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3">
              <label className="text-xs font-medium text-slate-500">
                {t('reports.budgetModalLabel', { month: Number(month), year })} ({currencySpec.symbol})
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={limitText}
                onChange={(e) => setLimitText(e.target.value.replace(/\D/g, ''))}
                placeholder={t('reports.budgetLimitPlaceholder')}
                className="mt-1 w-full rounded-2xl bg-slate-50 px-3 py-2.5 text-base font-bold text-slate-900 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-transfer"
              />
              <p className="mt-1 text-xs font-semibold text-transfer">
                {formatMoney(limitText ? Number(limitText) : 0)}
              </p>
            </div>

            <div className="mt-4 flex gap-2">
              {budgetMap.has(editingCat.id) && (
                <button
                  type="button"
                  onClick={() => void handleDeleteBudget()}
                  className="rounded-2xl bg-rose-50 px-3 py-2.5 text-xs font-bold text-expense ring-1 ring-rose-200"
                >
                  {t('reports.deleteBudget')}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSaveBudget()}
                className="flex-1 rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
              >
                {t('reports.saveBudget')}
              </button>
            </div>
          </div>
        </div>
      )}

      {ceoModalOpen && ceoReportCard && (
        <CeoReportCardModal
          card={ceoReportCard}
          companyTitle={localizeLevelTitle(
            companyState?.level ?? 1,
            companyState?.levelTitle ?? 'Small Office'
          )}
          hideBalance={hideBalance}
          onClose={() => setCeoModalOpen(false)}
        />
      )}
    </section>
  );
}
