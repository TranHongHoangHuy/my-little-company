import { useEffect } from 'react';
import { BottomNav } from './components/hud/BottomNav';
import { TopHud } from './components/hud/TopHud';
import { HistoryScreen } from './components/history/HistoryScreen';
import { Office3DStage } from './components/office3d/Office3DStage';
import { QuickAddSheet } from './components/quick-add/QuickAddSheet';
import { ReportsScreen } from './components/reports/ReportsScreen';
import { SettingsScreen } from './components/settings/SettingsScreen';
import { ShopPreviewScreen } from './components/shop/ShopPreviewScreen';
import { useAppStore } from './store/useAppStore';

export function App() {
  const isReady = useAppStore((s) => s.isReady);
  const initError = useAppStore((s) => s.initError);
  const activeTab = useAppStore((s) => s.activeTab);
  const quickAddOpen = useAppStore((s) => s.quickAddOpen);
  const initApp = useAppStore((s) => s.initApp);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  if (initError) {
    return (
      <main className="flex h-full w-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="max-w-sm rounded-3xl bg-white p-6 shadow-sm ring-1 ring-rose-200">
          <h1 className="text-base font-bold text-expense">Không thể khởi tạo sổ tài chính</h1>
          <p className="mt-2 text-xs text-slate-600">{initError}</p>
        </div>
      </main>
    );
  }

  if (!isReady) {
    return (
      <main className="flex h-full w-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="rounded-3xl bg-white px-6 py-5 shadow-sm ring-1 ring-slate-200">
          <p className="text-sm font-bold text-slate-900">My Little Company</p>
          <p className="mt-1 text-xs text-slate-500">Đang mở sổ sách công ty...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex h-full w-full max-w-md flex-col bg-slate-100/80">
      <TopHud />

      <Office3DStage
        visible={activeTab === 'OFFICE'}
        paused={activeTab !== 'OFFICE' || quickAddOpen}
      />

      {activeTab === 'HISTORY' && <HistoryScreen />}
      {activeTab === 'REPORTS' && <ReportsScreen />}
      {activeTab === 'SHOP' && <ShopPreviewScreen />}
      {activeTab === 'SETTINGS' && <SettingsScreen />}

      <BottomNav />
      <QuickAddSheet />
    </main>
  );
}

export default App;
