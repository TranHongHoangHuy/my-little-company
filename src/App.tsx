import { lazy, Suspense, useEffect, useRef } from 'react';
import { soundManager } from './audio/soundManager';
import { BottomNav } from './components/hud/BottomNav';
import { TopHud } from './components/hud/TopHud';
import { HistoryScreen } from './components/history/HistoryScreen';
import { QuickAddSheet } from './components/quick-add/QuickAddSheet';
import { DueRecurringBanner } from './components/recurring/RecurringBannerAndModal';
import { ReportsScreen } from './components/reports/ReportsScreen';
import { PinLockScreen } from './components/security/PinLockScreen';
import { SettingsScreen } from './components/settings/SettingsScreen';
import { ShopAndQuestsScreen } from './components/shop/ShopAndQuestsScreen';
import { useI18n } from './i18n/useI18n';
import { useAppStore } from './store/useAppStore';

const Office3DStage = lazy(() =>
  import('./components/office3d/Office3DStage').then((m) => ({
    default: m.Office3DStage,
  }))
);

const BACKGROUND_LOCK_MS = 30_000;

export function App() {
  const isReady = useAppStore((s) => s.isReady);
  const initError = useAppStore((s) => s.initError);
  const isLocked = useAppStore((s) => s.isLocked);
  const activeTab = useAppStore((s) => s.activeTab);
  const photoMode = useAppStore((s) => s.photoMode);
  const quickAddOpen = useAppStore((s) => s.quickAddOpen);
  const activeCompanyId = useAppStore((s) => s.activeCompanyId);
  const initApp = useAppStore((s) => s.initApp);
  const lockApp = useAppStore((s) => s.lockApp);
  const { t } = useI18n();

  const hiddenAtRef = useRef<number | null>(null);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  // Unlock offline WebAudio on first user gesture
  useEffect(() => {
    const handleUnlock = () => {
      soundManager.unlock();
    };
    window.addEventListener('pointerdown', handleUnlock, { once: true });
    return () => window.removeEventListener('pointerdown', handleUnlock);
  }, []);

  // Pause BGM & auto-lock PIN after >30s backgrounding
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        soundManager.setAppHidden(true);
        hiddenAtRef.current = Date.now();
      } else {
        soundManager.setAppHidden(false);
        if (hiddenAtRef.current !== null && Date.now() - hiddenAtRef.current > BACKGROUND_LOCK_MS) {
          lockApp();
        }
        hiddenAtRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [lockApp]);

  if (initError) {
    return (
      <main className="flex h-full w-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="max-w-sm rounded-3xl bg-white p-6 shadow-sm ring-1 ring-rose-200">
          <h1 className="text-base font-bold text-expense">{t('app.initError')}</h1>
          <p className="mt-2 text-xs text-slate-600">{initError}</p>
        </div>
      </main>
    );
  }

  if (!isReady) {
    return (
      <main className="flex h-full w-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="rounded-3xl bg-white px-6 py-5 shadow-sm ring-1 ring-slate-200">
          <p className="text-sm font-bold text-slate-900">{t('app.name')}</p>
          <p className="mt-1 text-xs text-slate-500">{t('app.loading')}</p>
        </div>
      </main>
    );
  }

  if (isLocked) {
    return <PinLockScreen />;
  }

  const isOfficePhotoMode = photoMode && activeTab === 'OFFICE';

  return (
    <main className="mx-auto flex h-full w-full max-w-md flex-col bg-gradient-to-b from-sky-100/80 via-slate-50 to-amber-50/60">
      {!isOfficePhotoMode && <TopHud />}
      {!isOfficePhotoMode && (activeTab === 'OFFICE' || activeTab === 'HISTORY') && (
        <DueRecurringBanner />
      )}

      <Suspense
        fallback={
          <div
            className={`flex flex-1 items-center justify-center bg-slate-100 ${
              activeTab === 'OFFICE' ? 'flex' : 'hidden'
            }`}
          >
            <div className="rounded-3xl bg-white/90 px-5 py-4 text-center shadow-sm ring-1 ring-slate-200">
              <p className="text-xs font-bold text-slate-800">{t('app.loading3d')}</p>
            </div>
          </div>
        }
      >
        <Office3DStage
          key={activeCompanyId}
          visible={activeTab === 'OFFICE'}
          paused={activeTab !== 'OFFICE' || quickAddOpen}
        />
      </Suspense>

      {activeTab === 'HISTORY' && <HistoryScreen />}
      {activeTab === 'REPORTS' && <ReportsScreen />}
      {activeTab === 'SHOP' && <ShopAndQuestsScreen />}
      {activeTab === 'SETTINGS' && <SettingsScreen />}

      {!isOfficePhotoMode && <BottomNav />}
      <QuickAddSheet />
    </main>
  );
}

export default App;
