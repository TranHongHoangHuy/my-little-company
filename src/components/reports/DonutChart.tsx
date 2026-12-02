import { formatVnd } from '../../domain/formatters';
import type { CategoryBreakdownItem } from '../../domain/types';

interface DonutChartProps {
  items: CategoryBreakdownItem[];
  totalExpense: number;
  hideBalance: boolean;
}

export function DonutChart({ items, totalExpense, hideBalance }: DonutChartProps) {
  const size = 152;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="relative flex items-center justify-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#F1F5F9"
          strokeWidth={strokeWidth}
        />
        {totalExpense > 0 &&
          items.map((item) => {
            const fraction = item.amount / totalExpense;
            const dashLength = fraction * circumference;
            const dashOffset = -cumulativeOffset;
            cumulativeOffset += dashLength;
            return (
              <circle
                key={item.categoryId}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={item.categoryColor}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeDashoffset={dashOffset}
              />
            );
          })}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Tổng chi
        </span>
        <span className="mt-0.5 max-w-[92px] truncate text-xs font-bold text-slate-900">
          {hideBalance ? '****** đ' : formatVnd(totalExpense)}
        </span>
      </div>
    </div>
  );
}
