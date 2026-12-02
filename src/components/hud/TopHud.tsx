import { Building2, Coins, Eye, EyeOff } from 'lucide-react';
import { COMPANY_LEVELS } from '../../domain/companyProgressionService';
import { formatVnd } from '../../domain/formatters';
import { useAppStore } from '../../store/useAppStore';

export function TopHud() {
  const totalSummary = useAppStore((s) => s.totalSummary);
  const currentMonthReport = useAppStore((s) => s.currentMonthReport);
  const companyState = useAppStore((s) => s.companyState);
  const hideBalance = useAppStore((s) => s.settings.hideBalance);
  const toggleHideBalance = useAppStore((s) => s.toggleHideBalance);
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const monthIncome = currentMonthReport?.totalIncome ?? 0;
  const monthExpense = currentMonthReport?.totalExpense ?? 0;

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
      <div className="rounded-3xl bg-white/95 p-3.5 shadow-sm ring-1 ring-slate-200/80 backdrop-blur-md">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <span>Tổng tài sản</span>
              <button
                type="button"
                onClick={() => void toggleHideBalance()}
                aria-label={hideBalance ? 'Hiện số dư' : 'Ẩn số dư'}
                className="rounded-full p-1 text-slate-400 transition active:scale-95 active:bg-slate-100"
              >
                {hideBalance ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <p className="mt-0.5 truncate text-2xl font-bold tracking-tight text-slate-900">
              {formatVnd(totalSummary.totalAssets, { hidden: hideBalance })}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void setActiveTab(activeTab === 'OFFICE' ? 'SHOP' : 'OFFICE')}
            className="flex flex-col items-end gap-1 rounded-2xl bg-amber-50/90 px-2.5 py-1.5 ring-1 ring-amber-200/80 transition active:scale-95"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Building2 className="h-3.5 w-3.5 text-amber-600" />
              <span>Cấp {level}</span>
              <span className="text-slate-300">•</span>
              <Coins className="h-3.5 w-3.5 text-coin" />
              <span className="text-amber-700">{companyState?.coins ?? 100}</span>
            </div>
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-amber-200/70">
              <div
                className="h-full rounded-full bg-coin transition-all duration-300"
                style={{ width: `${xpProgressPct}%` }}
              />
            </div>
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <div className="flex items-center justify-between rounded-2xl bg-emerald-50/80 px-3 py-1.5 ring-1 ring-emerald-100">
            <span className="text-[11px] font-medium text-emerald-800">Thu tháng này</span>
            <span className="text-xs font-bold text-income">
              {hideBalance ? '****** đ' : formatVnd(monthIncome, { showPlus: monthIncome > 0 })}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-2xl bg-rose-50/80 px-3 py-1.5 ring-1 ring-rose-100">
            <span className="text-[11px] font-medium text-rose-800">Chi tháng này</span>
            <span className="text-xs font-bold text-expense">
              {hideBalance ? '****** đ' : formatVnd(monthExpense > 0 ? -monthExpense : 0)}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
