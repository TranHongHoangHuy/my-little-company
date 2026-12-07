import { BarChart3, Clock, Plus, Settings, Store } from 'lucide-react';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore, type AppTab } from '../../store/useAppStore';

export function BottomNav() {
  const activeTab = useAppStore((s) => s.activeTab);
  const claimableQuestCount = useAppStore((s) => s.claimableQuestCount);
  const claimableAchievementCount = useAppStore((s) => s.claimableAchievementCount);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const openQuickAdd = useAppStore((s) => s.openQuickAdd);
  const { t } = useI18n();

  const handleTabClick = (tab: AppTab) => {
    void setActiveTab(activeTab === tab ? 'OFFICE' : tab);
  };

  return (
    <nav
      className="z-20 shrink-0 border-t border-slate-200/80 bg-white/95 px-2 pt-1.5 shadow-[0_-4px_16px_rgba(15,23,42,0.05)] backdrop-blur-md"
      style={{ paddingBottom: 'calc(var(--sab) + 8px)' }}
    >
      <div className="mx-auto grid max-w-md grid-cols-5 items-end">
        <NavButton
          label={t('nav.history')}
          active={activeTab === 'HISTORY'}
          icon={<Clock className="h-5 w-5" />}
          onClick={() => handleTabClick('HISTORY')}
        />
        <NavButton
          label={t('nav.reports')}
          active={activeTab === 'REPORTS'}
          icon={<BarChart3 className="h-5 w-5" />}
          onClick={() => handleTabClick('REPORTS')}
        />

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => openQuickAdd(null)}
            aria-label={t('nav.quickAddAria')}
            className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full border-b-4 border-teal-700 bg-gradient-to-br from-emerald-500 via-teal-500 to-blue-600 text-white shadow-lg shadow-teal-600/35 ring-4 ring-white transition active:translate-y-0.5 active:scale-95"
          >
            <Plus className="h-7 w-7 stroke-[2.75]" />
          </button>
        </div>

        <NavButton
          label={t('nav.shop')}
          active={activeTab === 'SHOP'}
          badge={claimableQuestCount + claimableAchievementCount > 0}
          icon={<Store className="h-5 w-5" />}
          onClick={() => handleTabClick('SHOP')}
        />
        <NavButton
          label={t('nav.settings')}
          active={activeTab === 'SETTINGS'}
          icon={<Settings className="h-5 w-5" />}
          onClick={() => handleTabClick('SETTINGS')}
        />
      </div>
    </nav>
  );
}

interface NavButtonProps {
  label: string;
  active: boolean;
  badge?: boolean;
  icon: React.ReactNode;
  onClick: () => void;
}

function NavButton({ label, active, badge = false, icon, onClick }: NavButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative mx-0.5 flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[10px] font-medium transition active:scale-95 ${
        active
          ? 'bg-blue-50 font-bold text-blue-700 ring-1 ring-blue-100'
          : 'text-slate-500'
      }`}
    >
      <div className={`relative ${active ? 'text-blue-600' : 'text-slate-400'}`}>
        {icon}
        {badge && (
          <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-expense ring-2 ring-white" />
        )}
      </div>
      <span className="max-w-full truncate px-0.5">{label}</span>
    </button>
  );
}
