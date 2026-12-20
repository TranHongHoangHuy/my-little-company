import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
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
import { createBackPressController } from './utils/backNavigation';
import { consumePendingWidgetAction, type WidgetActionType } from './utils/nativeBridges';
import { resolveIsDarkTheme } from './utils/themeResolver';
import { useKeyboardOpen } from './utils/useKeyboardOpen';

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
  const themeMode = useAppStore((s) => s.settings.themeMode);
  const lightingMode = useAppStore((s) => s.settings.lightingMode);
  const { t } = useI18n();
  const { isKeyboardOpen } = useKeyboardOpen();
  const [officeHudContainer, setOfficeHudContainer] = useState<HTMLDivElement | null>(null);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isDark = resolveIsDarkTheme(themeMode, lightingMode, systemDark);
    document.documentElement.classList.toggle('dark', isDark);
  }, [themeMode, lightingMode, systemDark]);

  // Handle Android Home Widget 3-button quick actions
  useEffect(() => {
    if (!isReady || isLocked) return;
    const dispatchAction = (action: WidgetActionType | string | null | undefined) => {
      if (!action) return;
      const st = useAppStore.getState();
      if (action === 'quick_add') {
        st.openQuickAdd();
      } else if (action === 'scan_receipt') {
        st.openQuickAdd(null, null, { autoScan: true });
      } else if (action === 'voice_log') {
        void st.setActiveTab('OFFICE').then(() => {
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent('mlc-voice-log-trigger'));
          }, 220);
        });
      }
    };

    void consumePendingWidgetAction().then(dispatchAction);
    const onWidgetEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ action?: string }>).detail;
      dispatchAction(detail?.action);
    };
    window.addEventListener('mlc-widget-action', onWidgetEvent);
    return () => window.removeEventListener('mlc-widget-action', onWidgetEvent);
  }, [isReady, isLocked]);

  const hiddenAtRef = useRef<number | null>(null);
  const backControllerRef = useRef(createBackPressController(2000));
  const exitTimerRef = useRef<number | null>(null);
  const [exitPromptVisible, setExitPromptVisible] = useState(false);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    const listenerPromise = CapacitorApp.addListener('backButton', () => {
      const state = useAppStore.getState();
      backControllerRef.current.handleBackPress({
        isLocked: state.isLocked,
        quickAddOpen: state.quickAddOpen,
        photoMode: state.photoMode,
        activeTab: state.activeTab,
        closeQuickAdd: state.closeQuickAdd,
        setPhotoMode: state.setPhotoMode,
        setActiveTab: (tab) => state.setActiveTab(tab),
        onPromptExit: () => {
          setExitPromptVisible(true);
          if (exitTimerRef.current !== null) {
            window.clearTimeout(exitTimerRef.current);
          }
          exitTimerRef.current = window.setTimeout(() => {
            setExitPromptVisible(false);
            exitTimerRef.current = null;
          }, 2000);
        },
        exitApp: () => CapacitorApp.exitApp(),
      });
    });

    return () => {
      active = false;
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
      void listenerPromise.then((handle) => {
        if (!active) {
          void handle.remove();
        }
      });
    };
  }, []);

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
  const isOfficeKeyboardMode = activeTab === 'OFFICE' && isKeyboardOpen && !quickAddOpen;

  return (
    <div className="flex h-full w-full justify-center sm:bg-slate-200/70 dark:sm:bg-slate-950">
      <main className="relative mx-auto flex h-full w-full max-w-md flex-col overflow-hidden bg-gradient-to-b from-sky-100/80 via-slate-50 to-amber-50/60 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 sm:shadow-xl sm:ring-1 sm:ring-slate-300/60 dark:sm:ring-slate-800">
        {/* Full-bleed fixed 3D container: NEVER resizes when TopHud/BottomNav/keyboard animate */}
        <div className="absolute inset-0 z-0">
          <Suspense
            fallback={
              <div
                className={`flex h-full w-full items-center justify-center bg-slate-100 ${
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
              hudContainer={officeHudContainer}
              isKeyboardOpen={isOfficeKeyboardMode}
            />
          </Suspense>
        </div>

        {/* Foreground UI stack floats above the fixed 3D stage */}
        {!isOfficePhotoMode && <TopHud autoCompact={isOfficeKeyboardMode} />}
        {!isOfficePhotoMode && !isOfficeKeyboardMode && (activeTab === 'OFFICE' || activeTab === 'HISTORY') && (
          <DueRecurringBanner />
        )}

        <div className="pointer-events-none relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
          {activeTab === 'OFFICE' ? (
            <div ref={setOfficeHudContainer} className="pointer-events-none relative h-full w-full" />
          ) : (
            <div
              className="pointer-events-auto relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden bg-gradient-to-b from-sky-100/80 via-slate-50 to-amber-50/60"
              style={{ paddingBottom: 'var(--mlc-ime-bottom, 0px)' }}
            >
              {activeTab === 'HISTORY' && <HistoryScreen />}
              {activeTab === 'REPORTS' && <ReportsScreen />}
              {activeTab === 'SHOP' && <ShopAndQuestsScreen />}
              {activeTab === 'SETTINGS' && <SettingsScreen />}
            </div>
          )}
        </div>

        {!isOfficePhotoMode && !isOfficeKeyboardMode && <BottomNav />}
        <QuickAddSheet />

        {exitPromptVisible && (
          <div
            data-testid="exit-back-toast"
            role="status"
            className="pointer-events-none fixed bottom-20 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900/90 px-4 py-2 text-xs font-semibold text-white shadow-lg"
          >
            {t('app.backPressAgainToExit')}
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
