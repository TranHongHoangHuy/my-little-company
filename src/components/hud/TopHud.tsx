import { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Building2,
  ChevronDown,
  ChevronUp,
  Coins,
  Eye,
  EyeOff,
} from 'lucide-react';
import { COMPANY_LEVELS } from '../../domain/companyProgressionService';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore } from '../../store/useAppStore';
import { registerBackHandler } from '../../utils/backNavigation';
import { CategoryIcon } from '../common/CategoryIcon';

export function TopHud() {
  const totalSummary = useAppStore((s) => s.totalSummary);
  const accounts = useAppStore((s) => s.accounts);
  const currentMonthReport = useAppStore((s) => s.currentMonthReport);
  const companyState = useAppStore((s) => s.companyState);
  const hideBalance = useAppStore((s) => s.settings.hideBalance);
  const toggleHideBalance = useAppStore((s) => s.toggleHideBalance);
  const activeTab = useAppStore((s) => s.activeTab);
  const claimableQuestCount = useAppStore((s) => s.claimableQuestCount);
  const claimableAchievementCount = useAppStore((s) => s.claimableAchievementCount);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const setHistoryFilter = useAppStore((s) => s.setHistoryFilter);
  const openDebtsTab = useAppStore((s) => s.openDebtsTab);
  const openQuestsTab = useAppStore((s) => s.openQuestsTab);
  const { t, formatMoney, localizeAccountName } = useI18n();

  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    return registerBackHandler(() => {
      setDrawerOpen(false);
      return true;
    });
  }, [drawerOpen]);
  const totalRewardBadges = claimableQuestCount + claimableAchievementCount;

  const monthIncome = currentMonthReport?.totalIncome ?? 0;
  const monthExpense = currentMonthReport?.totalExpense ?? 0;
  const totalReceivable = totalSummary.totalReceivable ?? 0;
  const totalPayable = totalSummary.totalPayable ?? 0;
  const netWorth = totalSummary.netWorth ?? totalSummary.totalAssets;
  const hasDebts = totalReceivable > 0 || totalPayable > 0;

  const level = companyState?.level ?? 1;
  const xp = companyState?.xp ?? 0;
  const currentFloor = COMPANY_LEVELS.find((l) => l.level === level)?.minXp ?? 0;
  const nextCeil = companyState?.nextLevelXp;
  const xpProgressPct =
    nextCeil && nextCeil > currentFloor
      ? Math.min(100, Math.max(0, ((xp - currentFloor) / (nextCeil - currentFloor)) * 100))
      : 100;

  return (
    <header
      className="z-20 shrink-0 px-3 pb-2"
      style={{ paddingTop: 'calc(var(--sat) + 10px)' }}
    >
      <div className="rounded-3xl border border-white bg-white/95 p-3.5 shadow-md shadow-slate-900/5 backdrop-blur-md">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <span>{t('hud.totalAssets')}</span>
              <button
                type="button"
                onClick={() => void toggleHideBalance()}
                aria-label={hideBalance ? t('hud.showBalanceAria') : t('hud.hideBalanceAria')}
                className="rounded-full bg-slate-100 p-1 text-slate-500 transition active:scale-95"
              >
                {hideBalance ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                aria-label={t('hud.openWalletDrawerAria')}
                aria-expanded={drawerOpen}
                className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 transition active:scale-95"
              >
                <span>{t('hud.wallets')}</span>
                {drawerOpen ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              className="mt-0.5 block w-full truncate text-left text-2xl font-bold tracking-tight text-slate-900"
            >
              {formatMoney(totalSummary.totalAssets, { hidden: hideBalance })}
            </button>
            {hasDebts && (
              <p className="mt-0.5 truncate text-[11px] font-semibold text-slate-500">
                {t('hud.netWorth')}:{' '}
                <span className="font-bold text-transfer">
                  {formatMoney(netWorth, { hidden: hideBalance })}
                </span>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => void (activeTab === 'SHOP' ? setActiveTab('OFFICE') : openQuestsTab())}
            aria-label={t('hud.openQuestsAria')}
            className="relative flex shrink-0 flex-col items-end gap-1 rounded-2xl border-b-2 border-amber-600 bg-gradient-to-br from-amber-400 via-amber-500 to-orange-500 px-3 py-1.5 text-white shadow-sm transition active:translate-y-0.5 active:scale-95"
          >
            {totalRewardBadges > 0 && (
              <span
                aria-label={t('hud.rewardAvailableAria')}
                className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-expense ring-2 ring-white"
              />
            )}
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Building2 className="h-3.5 w-3.5 text-amber-100" />
              <span>{t('hud.levelShort', { level })}</span>
              <span className="text-amber-200">•</span>
              <Coins className="h-3.5 w-3.5 text-yellow-100" />
              <span>{companyState?.coins ?? 100}</span>
            </div>
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-black/20">
              <div
                className="h-full rounded-full bg-white transition-all duration-300"
                style={{ width: `${xpProgressPct}%` }}
              />
            </div>
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <div className="flex items-center justify-between gap-1 rounded-2xl bg-emerald-500/10 px-2.5 py-1.5 ring-1 ring-emerald-500/25">
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-emerald-800">
              <ArrowUpRight className="h-3.5 w-3.5 text-income" />
              <span>{t('hud.incomeShort')}</span>
            </span>
            <span className="whitespace-nowrap tabular-nums text-[11px] font-bold text-income sm:text-xs">
              {formatMoney(monthIncome, { showPlus: monthIncome > 0, hidden: hideBalance })}
            </span>
          </div>
          <div className="flex items-center justify-between gap-1 rounded-2xl bg-rose-500/10 px-2.5 py-1.5 ring-1 ring-rose-500/25">
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-rose-800">
              <ArrowDownRight className="h-3.5 w-3.5 text-expense" />
              <span>{t('hud.expenseShort')}</span>
            </span>
            <span className="whitespace-nowrap tabular-nums text-[11px] font-bold text-expense sm:text-xs">
              {formatMoney(monthExpense > 0 ? -monthExpense : 0, { hidden: hideBalance })}
            </span>
          </div>
        </div>

        {/* Quick Multi-Wallet & Net Worth Drawer */}
        {drawerOpen && (
          <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5">
            <div className="space-y-1.5">
              {accounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    void setHistoryFilter({ accountId: acc.id });
                    void setActiveTab('HISTORY');
                  }}
                  className="flex w-full items-center justify-between rounded-2xl bg-slate-50 px-2.5 py-2 text-left ring-1 ring-slate-200/70 transition active:bg-slate-100"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: acc.color }}
                    >
                      <CategoryIcon name={acc.icon} className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-xs font-bold text-slate-800">
                        {localizeAccountName(acc.id, acc.name)}
                      </p>
                      {(acc.allocatedGoalAmount ?? 0) > 0 && (
                        <p className="text-[10px] font-medium text-amber-700">
                          {t('hud.available')}:{' '}
                          {formatMoney(acc.availableBalance ?? acc.balance, {
                            hidden: hideBalance,
                          })}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="text-xs font-extrabold text-slate-900">
                    {formatMoney(acc.balance, { hidden: hideBalance })}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-900 px-3 py-2 text-white">
              <div className="min-w-0 flex-1 space-y-0.5 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="text-slate-300">{t('hud.netWorth')}:</span>
                  <span className="font-extrabold text-white">
                    {formatMoney(netWorth, { hidden: hideBalance })}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-300">
                  <span>
                    {t('hud.receivable')}:{' '}
                    <strong className="text-emerald-300">
                      {formatMoney(totalReceivable, {
                        showPlus: totalReceivable > 0,
                        hidden: hideBalance,
                      })}
                    </strong>
                  </span>
                  <span>•</span>
                  <span>
                    {t('hud.payable')}:{' '}
                    <strong className="text-rose-300">
                      {formatMoney(totalPayable > 0 ? -totalPayable : 0, {
                        hidden: hideBalance,
                      })}
                    </strong>
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  void openDebtsTab();
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white ring-1 ring-white/25 active:scale-95"
              >
                <span>{t('hud.debtLedgerBtn')}</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
