import { formatActiveMoney, t } from '../i18n';
import type {
  CfoInsightSummary,
  DebtSummary,
  MonthlyReport,
  SavingGoalView,
  StaffAccessory,
} from '../domain/types';
import type { StationId } from './officeLayout';

export type DepartmentId = 'RECEPTION' | 'ACCOUNTING' | 'TREASURY' | 'VAULT';
export type HairStyle = 'wavy' | 'parted' | 'bob';

export interface StaffProfile {
  id: string;
  name: string;
  department: DepartmentId;
  homeStation: StationId;
  shirtColor: string;
  vestColor: string;
  tieColor: string;
  bottomColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  hasGlasses: boolean;
  isFemale: boolean;
  accessory?: StaffAccessory;
}

export const STAFF_ROSTER: readonly StaffProfile[] = [
  {
    id: 'staff_minh',
    name: 'Minh',
    department: 'RECEPTION',
    homeStation: 'DESK_MINH',
    shirtColor: '#F8FAFC',
    vestColor: '#1D4ED8',
    tieColor: '#F43F5E',
    bottomColor: '#0F172A',
    hairColor: '#5C3A28',
    hairStyle: 'wavy',
    hasGlasses: true,
    isFemale: false,
    accessory: 'headset',
  },
  {
    id: 'staff_lan',
    name: 'Lan',
    department: 'ACCOUNTING',
    homeStation: 'DESK_LAN',
    shirtColor: '#F8FAFC',
    vestColor: '#D97706',
    tieColor: '#1E3A8A',
    bottomColor: '#292524',
    hairColor: '#4A2C20',
    hairStyle: 'bob',
    hasGlasses: false,
    isFemale: true,
    accessory: 'hairclip',
  },
  {
    id: 'staff_hung',
    name: 'Hùng',
    department: 'ACCOUNTING',
    homeStation: 'DESK_HUNG',
    shirtColor: '#F8FAFC',
    vestColor: '#EA580C',
    tieColor: '#1E293B',
    bottomColor: '#1E293B',
    hairColor: '#2B2420',
    hairStyle: 'parted',
    hasGlasses: true,
    isFemale: false,
    accessory: 'none',
  },
  {
    id: 'staff_mai',
    name: 'Mai',
    department: 'TREASURY',
    homeStation: 'DESK_MAI',
    shirtColor: '#F8FAFC',
    vestColor: '#6D28D9',
    tieColor: '#FBBF24',
    bottomColor: '#1E293B',
    hairColor: '#3E2723',
    hairStyle: 'bob',
    hasGlasses: false,
    isFemale: true,
    accessory: 'hairclip',
  },
  {
    id: 'staff_tuan',
    name: 'Tuấn',
    department: 'VAULT',
    homeStation: 'DESK_TUAN',
    shirtColor: '#F8FAFC',
    vestColor: '#047857',
    tieColor: '#F59E0B',
    bottomColor: '#1F2937',
    hairColor: '#4E342E',
    hairStyle: 'wavy',
    hasGlasses: false,
    isFemale: false,
    accessory: 'none',
  },
  {
    id: 'staff_linh',
    name: 'Linh',
    department: 'RECEPTION',
    homeStation: 'DESK_EXTRA_1',
    shirtColor: '#F8FAFC',
    vestColor: '#2563EB',
    tieColor: '#F59E0B',
    bottomColor: '#0F172A',
    hairColor: '#3B2820',
    hairStyle: 'bob',
    hasGlasses: true,
    isFemale: true,
    accessory: 'hairclip',
  },
  {
    id: 'staff_nam',
    name: 'Nam',
    department: 'ACCOUNTING',
    homeStation: 'DESK_EXTRA_2',
    shirtColor: '#F8FAFC',
    vestColor: '#B45309',
    tieColor: '#38BDF8',
    bottomColor: '#1C1917',
    hairColor: '#26201D',
    hairStyle: 'parted',
    hasGlasses: false,
    isFemale: false,
    accessory: 'none',
  },
  {
    id: 'staff_thao',
    name: 'Thảo',
    department: 'TREASURY',
    homeStation: 'DESK_EXTRA_3',
    shirtColor: '#F8FAFC',
    vestColor: '#7C3AED',
    tieColor: '#06B6D4',
    bottomColor: '#0F172A',
    hairColor: '#543526',
    hairStyle: 'bob',
    hasGlasses: false,
    isFemale: true,
    accessory: 'none',
  },
  {
    id: 'staff_duc',
    name: 'Đức',
    department: 'VAULT',
    homeStation: 'DESK_EXTRA_4',
    shirtColor: '#F8FAFC',
    vestColor: '#065F46',
    tieColor: '#FBBF24',
    bottomColor: '#111827',
    hairColor: '#2C221E',
    hairStyle: 'wavy',
    hasGlasses: true,
    isFemale: false,
    accessory: 'headset',
  },
  {
    id: 'staff_trang',
    name: 'Trang',
    department: 'RECEPTION',
    homeStation: 'DESK_EXTRA_5',
    shirtColor: '#F8FAFC',
    vestColor: '#0284C7',
    tieColor: '#FB7185',
    bottomColor: '#1E293B',
    hairColor: '#4B2E22',
    hairStyle: 'bob',
    hasGlasses: false,
    isFemale: true,
    accessory: 'hairclip',
  },
];

export interface HuddleQuoteContext {
  cfoInsight?: CfoInsightSummary | null;
  currentMonthReport?: MonthlyReport | null;
  savingGoals?: SavingGoalView[];
  debtSummary?: DebtSummary | null;
  hideBalance?: boolean;
}

export function buildSmartHuddleQuotes(ctx: HuddleQuoteContext): string[] {
  const quotes: string[] = [];

  const topSpike = ctx.cfoInsight?.spikingCategories?.[0];
  if (topSpike) {
    quotes.push(
      t('huddle.spikeQuote', {
        category: topSpike.categoryName,
        pct: topSpike.increasePct,
      })
    );
  }

  const overdueCount = ctx.debtSummary?.overdueCount ?? 0;
  const activeLendCount = ctx.debtSummary?.activeLendCount ?? 0;
  if (overdueCount > 0) {
    quotes.push(t('huddle.overdueQuote', { count: overdueCount }));
  } else if (activeLendCount > 0) {
    quotes.push(t('huddle.activeLendQuote', { count: activeLendCount }));
  }

  if (ctx.currentMonthReport) {
    if (ctx.currentMonthReport.netSavings > 0) {
      quotes.push(t('huddle.positiveSavingsQuote'));
    } else if (
      ctx.currentMonthReport.totalExpense > ctx.currentMonthReport.totalIncome &&
      ctx.currentMonthReport.totalExpense > 0
    ) {
      quotes.push(t('huddle.overspendQuote'));
    }
  }

  const activeHighGoal = ctx.savingGoals?.find((g) => !g.completed && g.progressPct >= 50);
  const completedGoal = ctx.savingGoals?.find((g) => g.completed);
  if (activeHighGoal) {
    quotes.push(
      t('huddle.goalProgressQuote', {
        name: activeHighGoal.name,
        pct: activeHighGoal.progressPct,
      })
    );
  } else if (completedGoal) {
    quotes.push(t('huddle.goalDoneQuote'));
  }

  if (ctx.cfoInsight && ctx.cfoInsight.safeToSpendToday > 0) {
    quotes.push(
      ctx.hideBalance
        ? t('huddle.safeLimitHiddenQuote')
        : t('huddle.safeLimitAmountQuote', {
            amount: formatActiveMoney(ctx.cfoInsight.safeToSpendToday),
          })
    );
  }

  quotes.push(t('huddle.fallback1'), t('huddle.fallback2'), t('huddle.fallback3'));

  return quotes;
}
