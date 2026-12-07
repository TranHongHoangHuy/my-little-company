import { Bot, ShieldAlert, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import type { CfoInsightSummary } from '../../domain/types';
import { useI18n } from '../../i18n/useI18n';

interface CfoInsightsCardProps {
  insight: CfoInsightSummary;
  hideBalance: boolean;
}

export function CfoInsightsCard({ insight, hideBalance }: CfoInsightsCardProps) {
  const { t, formatMoney } = useI18n();

  return (
    <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 p-4 text-white shadow-md">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-2xl bg-indigo-500/25 text-indigo-200 ring-1 ring-indigo-400/40">
            <Bot className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-extrabold">{t('cfo.title')}</h3>
            <p className="text-[10px] text-slate-300">{t('cfo.subtitle')}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 ring-1 ring-emerald-400/30">
          <Sparkles className="h-3 w-3" />
          <span>
            {insight.remainingDays > 0
              ? t('cfo.remainingDays', { days: insight.remainingDays })
              : t('cfo.closedMonth')}
          </span>
        </span>
      </div>

      {/* Core Metric: Safe-to-Spend Today */}
      <div className="mt-3 rounded-2xl bg-white/10 px-3.5 py-2.5 ring-1 ring-white/15">
        <p className="text-[11px] font-semibold text-slate-300">
          {t('cfo.safeToSpendTodayLabel')}
        </p>
        {insight.remainingDays > 0 ? (
          <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-amber-300">
            {formatMoney(insight.safeToSpendToday, { hidden: hideBalance })}
            <span className="ml-1 text-xs font-semibold text-slate-300">
              / {t('app.dayShort')}
            </span>
          </p>
        ) : (
          <p className="mt-0.5 text-base font-extrabold text-slate-200">{t('cfo.closedMonth')}</p>
        )}
        <p className="mt-0.5 text-[10px] text-slate-300">
          {t('cfo.remainingPool')}{' '}
          <strong className="text-white">
            {formatMoney(insight.discretionaryPoolRemaining, { hidden: hideBalance })}
          </strong>
        </p>
      </div>

      {/* Burn Rate & Projection */}
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-white/5 px-3 py-2 ring-1 ring-white/10">
          <p className="text-[10px] font-semibold text-slate-300">{t('cfo.dailyBurnRate')}</p>
          <p className="mt-0.5 truncate text-xs font-bold text-white">
            {formatMoney(insight.dailyBurnRate, { hidden: hideBalance })}
          </p>
        </div>
        <div className="rounded-2xl bg-white/5 px-3 py-2 ring-1 ring-white/10">
          <p className="text-[10px] font-semibold text-slate-300">{t('cfo.projectedEndMonth')}</p>
          <p
            className={`mt-0.5 truncate text-xs font-bold ${
              insight.projectedMonthEndNet >= 0 ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {formatMoney(insight.projectedMonthEndNet, {
              showPlus: insight.projectedMonthEndNet > 0,
              hidden: hideBalance,
            })}
          </p>
        </div>
      </div>

      {/* Advisories */}
      {insight.advisories.length > 0 && (
        <div className="mt-2.5 space-y-1.5">
          {insight.advisories.map((adv) => {
            const Icon =
              adv.tone === 'GOOD'
                ? ShieldCheck
                : adv.tone === 'WARN'
                  ? TrendingUp
                  : ShieldAlert;
            const badgeStyle =
              adv.tone === 'GOOD'
                ? 'text-emerald-300'
                : adv.tone === 'WARN'
                  ? 'text-amber-300'
                  : 'text-rose-300';

            return (
              <div
                key={adv.id}
                className="flex items-start gap-2 rounded-2xl bg-black/20 px-2.5 py-2 text-[11px]"
              >
                <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${badgeStyle}`} />
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-white">{adv.title}</p>
                  <p className="text-[10px] leading-snug text-slate-300">{adv.detail}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
