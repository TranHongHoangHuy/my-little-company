import { BarChart3, Clock, Plus, Settings, Store } from 'lucide-react';
import { useAppStore, type AppTab } from '../../store/useAppStore';

export function BottomNav() {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const openQuickAdd = useAppStore((s) => s.openQuickAdd);

  const handleTabClick = (tab: AppTab) => {
    void setActiveTab(activeTab === tab ? 'OFFICE' : tab);
  };

  return (
    <nav
      className="z-20 shrink-0 border-t border-slate-200/80 bg-white/95 px-2 pt-1.5 backdrop-blur-md"
      style={{ paddingBottom: 'calc(var(--sab) + 8px)' }}
    >
      <div className="mx-auto grid max-w-md grid-cols-5 items-end">
        <NavButton
          label="Lịch sử"
          active={activeTab === 'HISTORY'}
          icon={<Clock className="h-5 w-5" />}
          onClick={() => handleTabClick('HISTORY')}
        />
        <NavButton
          label="Báo cáo"
          active={activeTab === 'REPORTS'}
          icon={<BarChart3 className="h-5 w-5" />}
          onClick={() => handleTabClick('REPORTS')}
        />

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => openQuickAdd(null)}
            aria-label="Thêm giao dịch"
            className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-slate-900 text-white shadow-lg shadow-slate-900/25 ring-4 ring-white transition active:scale-95"
          >
            <Plus className="h-7 w-7 stroke-[2.5]" />
          </button>
        </div>

        <NavButton
          label="Cửa hàng"
          active={activeTab === 'SHOP'}
          icon={<Store className="h-5 w-5" />}
          onClick={() => handleTabClick('SHOP')}
        />
        <NavButton
          label="Cài đặt"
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
  icon: React.ReactNode;
  onClick: () => void;
}

function NavButton({ label, active, icon, onClick }: NavButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] font-medium transition active:scale-95 ${
        active ? 'text-slate-900 font-semibold' : 'text-slate-400'
      }`}
    >
      <div className={active ? 'text-transfer' : 'text-slate-400'}>{icon}</div>
      <span>{label}</span>
    </button>
  );
}
