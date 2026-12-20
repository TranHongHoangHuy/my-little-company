import { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { MonthlyTrendPoint } from '../../domain/types';
import { useI18n } from '../../i18n/useI18n';

interface SixMonthTrendChartProps {
  points: MonthlyTrendPoint[];
  selectedMonthKey: string;
  hideBalance: boolean;
  onSelectMonth?: (monthKey: string) => void;
}

export function SixMonthTrendChart({
  points,
  selectedMonthKey,
  hideBalance,
  onSelectMonth,
}: SixMonthTrendChartProps) {
  const { t, formatMoney } = useI18n();
  const [focusedKey, setFocusedKey] = useState<string>(selectedMonthKey);

  useEffect(() => {
    setFocusedKey(selectedMonthKey);
  }, [selectedMonthKey]);

  const focusedPoint =
    points.find((p) => p.monthKey === focusedKey) ?? points[points.length - 1] ?? null;

  const maxVal = Math.max(
    1,
    ...points.flatMap((p) => [p.totalIncome, p.totalExpense])
  );

  return (
    <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <BarChart3 className="h-4 w-4 text-transfer" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('reports.trendTitle')}</h3>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-bold">
          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
            <span className="h-2 w-2 rounded-full bg-income" />
            {t('hud.incomeShort')}
          </span>
          <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
            <span className="h-2 w-2 rounded-full bg-expense" />
            {t('hud.expenseShort')}
          </span>
        </div>
      </div>

      {focusedPoint && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 rounded-2xl bg-slate-50 px-3 py-2 text-[11px] ring-1 ring-slate-200/70 dark:bg-slate-800/80 dark:ring-slate-700">
          <span className="font-bold text-slate-800 dark:text-slate-100">{focusedPoint.label}:</span>
          <span className="font-semibold text-income">
            {formatMoney(focusedPoint.totalIncome, {
              showPlus: focusedPoint.totalIncome > 0,
              hidden: hideBalance,
            })}
          </span>
          <span className="font-semibold text-expense">
            {formatMoney(focusedPoint.totalExpense > 0 ? -focusedPoint.totalExpense : 0, {
              hidden: hideBalance,
            })}
          </span>
          <span
            className={`font-bold ${
              focusedPoint.netSavings >= 0 ? 'text-transfer' : 'text-expense'
            }`}
          >
            {t('reports.netShort')}: {formatMoney(focusedPoint.netSavings, { hidden: hideBalance })}
            {focusedPoint.totalIncome > 0 ? ` (${focusedPoint.savingsRatePct}%)` : ''}
          </span>
        </div>
      )}

      {points.length > 0 && (
        <div className="mt-2">
          <svg
            viewBox="0 0 320 150"
            className="h-36 w-full select-none"
            role="img"
            aria-label={t('reports.trendChartAria')}
          >
            {/* Horizontal grid lines */}
            {[26, 62, 98].map((y) => (
              <line
                key={y}
                x1="8"
                y1={y}
                x2="312"
                y2={y}
                stroke="#E2E8F0"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
            ))}
            <line x1="8" y1="122" x2="312" y2="122" stroke="#CBD5E1" strokeWidth="1" />

            {points.map((pt, idx) => {
              const slotWidth = 304 / points.length;
              const centerX = 8 + slotWidth * (idx + 0.5);
              const barW = points.length > 8 ? 8 : 13;
              const maxBarH = 96;
              const incH = pt.totalIncome > 0 ? Math.max(4, Math.round((pt.totalIncome / maxVal) * maxBarH)) : 2;
              const expH = pt.totalExpense > 0 ? Math.max(4, Math.round((pt.totalExpense / maxVal) * maxBarH)) : 2;
              const isFocused = pt.monthKey === focusedPoint?.monthKey;

              return (
                <g
                  key={pt.monthKey}
                  className="cursor-pointer"
                  onClick={() => {
                    if (isFocused && onSelectMonth) {
                      onSelectMonth(pt.monthKey);
                    } else {
                      setFocusedKey(pt.monthKey);
                      if (onSelectMonth && points.length > 6) {
                        onSelectMonth(pt.monthKey);
                      }
                    }
                  }}
                >
                  {isFocused && (
                    <rect
                      x={centerX - (points.length > 8 ? 12 : 22)}
                      y={14}
                      width={points.length > 8 ? 24 : 44}
                      height={112}
                      rx={8}
                      fill="#EFF6FF"
                      stroke="#BFDBFE"
                      strokeWidth="1"
                    />
                  )}
                  <rect
                    x={centerX - barW - 1}
                    y={122 - incH}
                    width={barW}
                    height={incH}
                    rx={2.5}
                    fill="#10B981"
                  />
                  <rect
                    x={centerX + 1}
                    y={122 - expH}
                    width={barW}
                    height={expH}
                    rx={2.5}
                    fill="#F43F5E"
                  />
                  <text
                    x={centerX}
                    y={140}
                    textAnchor="middle"
                    fontSize={points.length > 8 ? '8.5' : '10'}
                    fontWeight={isFocused ? '700' : '600'}
                    fill={isFocused ? '#1D4ED8' : '#64748B'}
                  >
                    {pt.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
