import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  fetchAvailableDeepSeekModels,
  getDeepSeekModelDisplayName,
  testDeepSeekConnection,
} from '../../domain/deepseekReceiptService';
import {
  fetchAvailableGeminiModels,
  GeminiReceiptError,
  getGeminiModelDisplayName,
  resolveLiveModelId,
  testGeminiConnection,
} from '../../domain/geminiReceiptService';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore } from '../../store/useAppStore';
import {
  clearDeepSeekApiKey,
  clearGeminiApiKey,
  formatStorageBytes,
  getProviderApiKey,
  getReceiptStorageStats,
  loadGeminiAiConfig,
  saveGeminiAiConfig,
  type AiProviderId,
  type GeminiAiConfig,
  type ReceiptCompressionMode,
  type ReceiptStorageStats,
} from '../../utils/receiptMedia';
import { GeminiGuideModal } from '../receipt/GeminiGuideModal';
import { GeminiModelPickerModal } from '../receipt/GeminiModelPickerModal';
import { getGeminiErrorTranslationKey } from '../receipt/geminiErrorHelper';

export function GeminiSettingsCard() {
  const cleanupOrphanReceipts = useAppStore((s) => s.cleanupOrphanReceipts);
  const { t } = useI18n();

  const [config, setConfig] = useState<GeminiAiConfig>(() => loadGeminiAiConfig());
  const [keyInput, setKeyInput] = useState<string>(() =>
    getProviderApiKey(loadGeminiAiConfig())
  );
  const [showKey, setShowKey] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [storageStats, setStorageStats] = useState<ReceiptStorageStats>({
    fileCount: 0,
    totalBytes: 0,
  });

  const refreshStats = async () => {
    const stats = await getReceiptStorageStats().catch(() => ({ fileCount: 0, totalBytes: 0 }));
    setStorageStats((prev) =>
      prev.fileCount === stats.fileCount && prev.totalBytes === stats.totalBytes ? prev : stats
    );
  };

  useEffect(() => {
    let active = true;
    void getReceiptStorageStats()
      .then((stats) => {
        if (!active) return;
        setStorageStats((prev) =>
          prev.fileCount === stats.fileCount && prev.totalBytes === stats.totalBytes ? prev : stats
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const activeProvider: AiProviderId = config.activeProvider;
  const isDeepSeek = activeProvider === 'deepseek';
  const hasGeminiKey = config.apiKey.trim().length > 0;
  const hasDeepSeekKey = config.deepseekApiKey.trim().length > 0;
  const hasActiveKey = isDeepSeek ? hasDeepSeekKey : hasGeminiKey;
  const providerLabel = isDeepSeek ? t('ai.providerDeepSeek') : t('ai.providerGemini');

  const activeModelDisplay = isDeepSeek
    ? getDeepSeekModelDisplayName(config.deepseekModel, config.deepseekSyncedModels)
    : getGeminiModelDisplayName(config.model, config.syncedModels);

  const handleSelectProvider = (provider: AiProviderId) => {
    if (provider === activeProvider) return;
    const next = saveGeminiAiConfig({ activeProvider: provider });
    setConfig(next);
    setKeyInput(getProviderApiKey(next, provider));
    setStatusMsg(null);
  };

  const handleSaveKey = () => {
    const next = isDeepSeek
      ? saveGeminiAiConfig({ deepseekApiKey: keyInput })
      : saveGeminiAiConfig({ apiKey: keyInput });
    setConfig(next);
    setKeyInput(getProviderApiKey(next, activeProvider));
    setStatusMsg({
      ok: true,
      text: isDeepSeek ? t('ai.deepseekKeySavedToast') : t('gemini.keySavedToast'),
    });
  };

  const handleClearKey = () => {
    const next = isDeepSeek ? clearDeepSeekApiKey() : clearGeminiApiKey();
    setConfig(next);
    setKeyInput('');
    setStatusMsg({
      ok: true,
      text: isDeepSeek ? t('ai.deepseekKeyClearedToast') : t('gemini.keyClearedToast'),
    });
  };

  const handleTest = async () => {
    const candidate = keyInput.trim() || getProviderApiKey(config, activeProvider);
    if (!candidate) {
      setStatusMsg({
        ok: false,
        text: t('receipt.errMissingKeyProvider', { provider: providerLabel }),
      });
      return;
    }
    setTesting(true);
    setStatusMsg(null);
    try {
      if (isDeepSeek) {
        const res = await testDeepSeekConnection(candidate, config.deepseekModel);
        setStatusMsg({ ok: true, text: t('gemini.testSuccess', { ms: res.latencyMs }) });
        try {
          const models = await fetchAvailableDeepSeekModels(candidate);
          if (models.length > 0) {
            setConfig(saveGeminiAiConfig({ deepseekSyncedModels: models }));
          }
        } catch {
          // silent best-effort model sync after connection test
        }
      } else {
        const targetModel = resolveLiveModelId(config.model, config.syncedModels);
        const res = await testGeminiConnection(candidate, targetModel);
        setStatusMsg({ ok: true, text: t('gemini.testSuccess', { ms: res.latencyMs }) });
        try {
          const models = await fetchAvailableGeminiModels(candidate);
          if (models.length > 0) {
            setConfig(saveGeminiAiConfig({ syncedModels: models }));
          }
        } catch {
          // silent best-effort model sync after connection test
        }
      }
    } catch (err) {
      const code = err instanceof GeminiReceiptError ? err.code : 'UNKNOWN';
      if (code === 'MISSING_KEY') {
        setStatusMsg({
          ok: false,
          text: t('receipt.errMissingKeyProvider', { provider: providerLabel }),
        });
      } else if (code === 'INVALID_KEY') {
        setStatusMsg({
          ok: false,
          text: t('receipt.errInvalidKeyProvider', { provider: providerLabel }),
        });
      } else {
        setStatusMsg({ ok: false, text: t(getGeminiErrorTranslationKey(code)) });
      }
    } finally {
      setTesting(false);
    }
  };

  const handleModelChange = (model: string, provider: AiProviderId) => {
    const next =
      provider === 'deepseek'
        ? saveGeminiAiConfig({ activeProvider: 'deepseek', deepseekModel: model })
        : saveGeminiAiConfig({ activeProvider: 'gemini', model });
    setConfig(next);
    setKeyInput(getProviderApiKey(next, provider));
  };

  const handleAutoFallbackToggle = (autoFallback: boolean) => {
    const next = saveGeminiAiConfig({ autoFallback });
    setConfig(next);
  };

  const handleCrossProviderFallbackToggle = (crossProviderFallback: boolean) => {
    const next = saveGeminiAiConfig({ crossProviderFallback });
    setConfig(next);
  };

  const handleCompressionChange = (compressionMode: ReceiptCompressionMode) => {
    const next = saveGeminiAiConfig({ compressionMode });
    setConfig(next);
  };

  const handleCleanup = async () => {
    const res = await cleanupOrphanReceipts();
    await refreshStats();
    if (res.deletedCount > 0) {
      setStatusMsg({
        ok: true,
        text: t('gemini.cleanupDone', {
          count: res.deletedCount,
          size: formatStorageBytes(res.freedBytes),
        }),
      });
    } else {
      setStatusMsg({ ok: true, text: t('gemini.cleanupNone') });
    }
  };

  return (
    <>
      <div
        data-testid="gemini-settings-card"
        className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-transfer" />
            <h3 className="text-sm font-bold text-slate-900">{t('gemini.settingsTitle')}</h3>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              hasActiveKey
                ? 'bg-emerald-50 text-income ring-1 ring-emerald-200'
                : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
            }`}
          >
            {hasActiveKey ? t('gemini.statusConfigured') : t('gemini.statusNotConfigured')}
          </span>
        </div>
        <p className="mb-2.5 text-[11px] leading-snug text-slate-500">
          {t('staff.ask.sharedAiNote')}
        </p>

        {/* Provider Switcher Tabs: Gemini vs DeepSeek */}
        <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
          {(
            [
              { id: 'gemini' as const, label: t('ai.providerGemini'), configured: hasGeminiKey },
              { id: 'deepseek' as const, label: t('ai.providerDeepSeek'), configured: hasDeepSeekKey },
            ] as const
          ).map((prov) => {
            const selected = activeProvider === prov.id;
            return (
              <button
                key={prov.id}
                type="button"
                data-testid={`ai-provider-tab-${prov.id}`}
                onClick={() => handleSelectProvider(prov.id)}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                  selected
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 active:text-slate-700'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    prov.configured ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                />
                <span>{prov.label}</span>
              </button>
            );
          })}
        </div>

        {/* Open Step-by-step Guide */}
        <button
          type="button"
          data-testid="open-gemini-guide-btn"
          onClick={() => setShowGuide(true)}
          className="mb-3 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-blue-50 px-3 py-2 text-xs font-bold text-transfer ring-1 ring-blue-200/80 active:scale-[0.99]"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          <span>{isDeepSeek ? t('ai.deepseekOpenGuideBtn') : t('gemini.openGuideBtn')}</span>
        </button>

        {/* API Key Input & Actions */}
        <div className="space-y-2">
          <label className="block text-[11px] font-semibold text-slate-500">
            {isDeepSeek ? t('ai.deepseekKeyLabel') : t('gemini.apiKeyLabel')}
          </label>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type={showKey ? 'text' : 'password'}
              data-testid="settings-gemini-key-input"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder={
                isDeepSeek ? t('ai.deepseekKeyPlaceholder') : t('gemini.apiKeyPlaceholder')
              }
              className="w-full rounded-2xl bg-slate-50 py-2.5 pl-8 pr-9 text-xs text-slate-900 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-transfer"
            />
            <button
              type="button"
              aria-label={t('gemini.showKeyAria')}
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              data-testid="settings-gemini-save-btn"
              onClick={handleSaveKey}
              className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white active:scale-95"
            >
              {t('gemini.saveKeyBtn')}
            </button>
            <button
              type="button"
              data-testid="settings-gemini-test-btn"
              disabled={testing}
              onClick={() => void handleTest()}
              className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 ring-1 ring-slate-200 active:scale-95 disabled:opacity-60"
            >
              {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{testing ? t('gemini.testingBtn') : t('gemini.testBtn')}</span>
            </button>
            {hasActiveKey && (
              <button
                type="button"
                onClick={handleClearKey}
                className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-expense ring-1 ring-rose-200 active:scale-95"
              >
                {t('gemini.clearKeyBtn')}
              </button>
            )}
          </div>

          {statusMsg && (
            <div
              data-testid="settings-gemini-status"
              className={`flex items-start gap-1.5 rounded-2xl px-3 py-2 text-xs font-medium ${
                statusMsg.ok
                  ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                  : 'bg-rose-50 text-expense ring-1 ring-rose-200'
              }`}
            >
              {statusMsg.ok && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
              <span>{statusMsg.text}</span>
            </div>
          )}
        </div>

        {/* Model Selector Trigger */}
        <div className="mt-3.5 border-t border-slate-100 pt-3">
          <button
            type="button"
            data-testid="gemini-model-picker-trigger"
            onClick={() => setShowModelPicker(true)}
            className="flex w-full items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70 transition active:scale-[0.99]"
          >
            <div className="min-w-0 text-left">
              <div className="text-xs font-semibold text-slate-800">{t('gemini.modelLabel')}</div>
              <div className="text-[10px] text-slate-500">
                {config.autoFallback ? t('gemini.autoFallbackOn') : t('gemini.autoFallbackOff')}
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-transfer shadow-sm ring-1 ring-slate-200/80">
              <span className="max-w-[155px] truncate">{activeModelDisplay}</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </span>
          </button>
        </div>

        {/* Camera Compression Quality */}
        <div className="mt-3 border-t border-slate-100 pt-3">
          <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
            {t('gemini.compressionLabel')}
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                {
                  id: 'compact',
                  title: t('gemini.compCompactTitle'),
                  desc: t('gemini.compCompactDesc'),
                },
                {
                  id: 'balanced',
                  title: t('gemini.compBalancedTitle'),
                  desc: t('gemini.compBalancedDesc'),
                },
              ] as const
            ).map((mode) => {
              const selected = config.compressionMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => handleCompressionChange(mode.id)}
                  className={`rounded-2xl p-2.5 text-left ring-1 transition active:scale-[0.98] ${
                    selected
                      ? 'bg-slate-900 text-white ring-slate-900'
                      : 'bg-slate-50 text-slate-700 ring-slate-200/80'
                  }`}
                >
                  <div className="text-[11px] font-bold leading-tight">{mode.title}</div>
                  <p
                    className={`mt-1 text-[10px] leading-snug ${
                      selected ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {mode.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Storage Stats & Orphan Cleanup */}
        <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200/70">
          <span className="text-[11px] font-medium text-slate-600">
            {t('gemini.storageSummary', {
              count: storageStats.fileCount,
              size: formatStorageBytes(storageStats.totalBytes),
            })}
          </span>
          <button
            type="button"
            onClick={() => void handleCleanup()}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200 active:scale-95"
          >
            <Trash2 className="h-3 w-3" />
            <span>{t('gemini.cleanupBtn')}</span>
          </button>
        </div>

        <p className="mt-2.5 text-[10px] leading-relaxed text-slate-400">
          {t('gemini.privacyNote')}
        </p>
      </div>

      {showModelPicker && (
        <GeminiModelPickerModal
          config={config}
          initialProvider={activeProvider}
          onSelectModel={(modelId, provider) => {
            handleModelChange(modelId, provider);
            setShowModelPicker(false);
          }}
          onToggleAutoFallback={handleAutoFallbackToggle}
          onToggleCrossProviderFallback={handleCrossProviderFallbackToggle}
          onConfigChange={(next) => setConfig(next)}
          onClose={() => {
            setShowModelPicker(false);
            const updated = loadGeminiAiConfig();
            setConfig(updated);
            setKeyInput(getProviderApiKey(updated));
          }}
        />
      )}

      {showGuide && (
        <GeminiGuideModal
          initialProvider={activeProvider}
          onClose={() => {
            setShowGuide(false);
            const updated = loadGeminiAiConfig();
            setConfig(updated);
            setKeyInput(getProviderApiKey(updated));
          }}
          onSaved={(savedKey, savedProvider) => {
            const updated = loadGeminiAiConfig();
            setConfig(updated);
            setKeyInput(savedKey);
            setShowGuide(false);
            setStatusMsg({
              ok: true,
              text:
                savedProvider === 'deepseek'
                  ? t('ai.deepseekKeySavedToast')
                  : t('gemini.keySavedToast'),
            });
          }}
        />
      )}
    </>
  );
}
