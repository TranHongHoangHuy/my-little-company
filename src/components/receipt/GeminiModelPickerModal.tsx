import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Eye,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DEEPSEEK_MODEL_OPTIONS,
  fetchAvailableDeepSeekModels,
  isDeepSeekVisionModel,
} from '../../domain/deepseekReceiptService';
import {
  fetchAvailableGeminiModels,
  GEMINI_MODEL_OPTIONS,
  GeminiReceiptError,
  resolveLiveModelId,
} from '../../domain/geminiReceiptService';
import type { TranslationKey } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { registerBackHandler } from '../../utils/backNavigation';
import {
  clearDeepSeekModelCooldowns,
  clearModelCooldowns,
  isDeepSeekModelOnCooldown,
  isModelOnCooldown,
  saveGeminiAiConfig,
  type AiProviderId,
  type GeminiAiConfig,
} from '../../utils/receiptMedia';
import { getGeminiErrorTranslationKey } from './geminiErrorHelper';

interface GeminiModelPickerModalProps {
  config: GeminiAiConfig;
  initialProvider?: AiProviderId;
  onSelectModel: (modelId: string, provider: AiProviderId) => void;
  onToggleAutoFallback: (enabled: boolean) => void;
  onToggleCrossProviderFallback?: (enabled: boolean) => void;
  onConfigChange: (next: GeminiAiConfig) => void;
  onClose: () => void;
}

export function GeminiModelPickerModal({
  config,
  initialProvider,
  onSelectModel,
  onToggleAutoFallback,
  onToggleCrossProviderFallback,
  onConfigChange,
  onClose,
}: GeminiModelPickerModalProps) {
  const { t } = useI18n();
  const [viewProvider, setViewProvider] = useState<AiProviderId>(
    initialProvider ?? config.activeProvider
  );
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [customModelInput, setCustomModelInput] = useState<string>(() => {
    if ((initialProvider ?? config.activeProvider) === 'deepseek') {
      const isCurated = DEEPSEEK_MODEL_OPTIONS.some((o) => o.id === config.deepseekModel);
      return isCurated ? '' : config.deepseekModel;
    }
    const isCurated = GEMINI_MODEL_OPTIONS.some((o) => o.id === config.model);
    return isCurated ? '' : config.model;
  });

  useEffect(() => {
    return registerBackHandler(() => {
      onClose();
      return true;
    });
  }, [onClose]);

  const isDeepSeek = viewProvider === 'deepseek';
  const activeCooldownCount = isDeepSeek
    ? Object.keys(config.deepseekModelCooldowns).filter((id) =>
        isDeepSeekModelOnCooldown(config, id)
      ).length
    : Object.keys(config.modelCooldowns).filter((id) => isModelOnCooldown(config, id)).length;

  const handleSwitchProviderTab = (nextProvider: AiProviderId) => {
    if (nextProvider === viewProvider) return;
    setViewProvider(nextProvider);
    setSyncStatus(null);
    if (nextProvider === 'deepseek') {
      const isCurated = DEEPSEEK_MODEL_OPTIONS.some((o) => o.id === config.deepseekModel);
      setCustomModelInput(isCurated ? '' : config.deepseekModel);
    } else {
      const isCurated = GEMINI_MODEL_OPTIONS.some((o) => o.id === config.model);
      setCustomModelInput(isCurated ? '' : config.model);
    }
  };

  const handleSyncModels = async () => {
    const key = isDeepSeek ? config.deepseekApiKey.trim() : config.apiKey.trim();
    const providerLabel = isDeepSeek ? t('ai.providerDeepSeek') : t('ai.providerGemini');
    if (!key) {
      setSyncStatus({
        ok: false,
        text: t('receipt.errMissingKeyProvider', { provider: providerLabel }),
      });
      return;
    }
    setSyncing(true);
    setSyncStatus(null);
    try {
      if (isDeepSeek) {
        const models = await fetchAvailableDeepSeekModels(key);
        const next = saveGeminiAiConfig({ deepseekSyncedModels: models });
        onConfigChange(next);
        setSyncStatus({
          ok: true,
          text: t('gemini.syncSuccess', { count: models.length }),
        });
      } else {
        const models = await fetchAvailableGeminiModels(key);
        const next = saveGeminiAiConfig({ syncedModels: models });
        onConfigChange(next);
        setSyncStatus({
          ok: true,
          text: t('gemini.syncSuccess', { count: models.length }),
        });
      }
    } catch (err) {
      const code = err instanceof GeminiReceiptError ? err.code : 'UNKNOWN';
      if (code === 'INVALID_KEY') {
        setSyncStatus({
          ok: false,
          text: t('receipt.errInvalidKeyProvider', { provider: providerLabel }),
        });
      } else {
        setSyncStatus({ ok: false, text: t(getGeminiErrorTranslationKey(code)) });
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleClearCooldowns = () => {
    const next = isDeepSeek ? clearDeepSeekModelCooldowns() : clearModelCooldowns();
    onConfigChange(next);
    setSyncStatus(null);
  };

  const handleApplyCustom = () => {
    const clean = customModelInput.trim().replace(/^models\//i, '');
    if (!clean) return;
    onSelectModel(clean, viewProvider);
  };

  const extraDeepSeekSynced = config.deepseekSyncedModels.filter(
    (s) => !DEEPSEEK_MODEL_OPTIONS.some((o) => o.id === s.id)
  );

  return (
    <div
      data-testid="gemini-model-picker-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label={t('app.close')}
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/55 backdrop-blur-[1px]"
      />

      <div className="relative z-10 flex max-h-[86vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-blue-50 text-transfer">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {isDeepSeek ? t('ai.deepseekModelPickerTitle') : t('gemini.modelPickerTitle')}
              </h3>
              <p className="text-[10px] text-slate-500">
                {isDeepSeek
                  ? t('ai.deepseekModelPickerSubtitle')
                  : t('gemini.modelPickerSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={onClose}
            className="rounded-full bg-slate-100 p-1.5 text-slate-500 active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-3 overflow-y-auto px-4 py-3">
          {/* Provider Tabs */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
            {(
              [
                {
                  id: 'gemini' as const,
                  label: t('ai.providerGemini'),
                  hasKey: config.apiKey.trim().length > 0,
                },
                {
                  id: 'deepseek' as const,
                  label: t('ai.providerDeepSeek'),
                  hasKey: config.deepseekApiKey.trim().length > 0,
                },
              ] as const
            ).map((prov) => {
              const active = viewProvider === prov.id;
              return (
                <button
                  key={prov.id}
                  type="button"
                  data-testid={`picker-provider-tab-${prov.id}`}
                  onClick={() => handleSwitchProviderTab(prov.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                    active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      prov.hasKey ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  />
                  <span>{prov.label}</span>
                </button>
              );
            })}
          </div>

          {/* Auto-Fallback Toggle (within provider) */}
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/80">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800">{t('gemini.autoFallbackLabel')}</p>
              <p className="text-[10px] leading-snug text-slate-500">
                {t('gemini.autoFallbackDesc')}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.autoFallback}
              data-testid="gemini-auto-fallback-toggle"
              onClick={() => onToggleAutoFallback(!config.autoFallback)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                config.autoFallback ? 'bg-transfer' : 'bg-slate-300'
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${
                  config.autoFallback ? 'left-[22px]' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          {/* Cross-Provider Fallback Toggle (Gemini <-> DeepSeek, default OFF) */}
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/80">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800">{t('ai.crossFallbackLabel')}</p>
              <p className="text-[10px] leading-snug text-slate-500">
                {t('ai.crossFallbackDesc')}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.crossProviderFallback}
              data-testid="ai-cross-provider-fallback-toggle"
              onClick={() => {
                const nextVal = !config.crossProviderFallback;
                if (onToggleCrossProviderFallback) {
                  onToggleCrossProviderFallback(nextVal);
                } else {
                  onConfigChange(saveGeminiAiConfig({ crossProviderFallback: nextVal }));
                }
              }}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                config.crossProviderFallback ? 'bg-transfer' : 'bg-slate-300'
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${
                  config.crossProviderFallback ? 'left-[22px]' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          {/* Sync & Cooldown Reset Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="gemini-sync-models-btn"
              disabled={syncing}
              onClick={() => void handleSyncModels()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-50 px-3 py-2 text-[11px] font-bold text-transfer ring-1 ring-blue-200/80 active:scale-95 disabled:opacity-60"
            >
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>
                {syncing
                  ? t('gemini.syncingModelsBtn')
                  : isDeepSeek
                    ? t('ai.deepseekSyncModelsBtn')
                    : t('gemini.syncModelsBtn')}
              </span>
            </button>

            {activeCooldownCount > 0 && (
              <button
                type="button"
                data-testid="gemini-clear-cooldowns-btn"
                onClick={handleClearCooldowns}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-50 px-2.5 py-2 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200 active:scale-95"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t('gemini.clearCooldownsBtn')}</span>
              </button>
            )}
          </div>

          {syncStatus && (
            <div
              data-testid="gemini-sync-status"
              className={`rounded-xl px-3 py-1.5 text-[11px] font-medium ${
                syncStatus.ok
                  ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                  : 'bg-rose-50 text-expense ring-1 ring-rose-200'
              }`}
            >
              {syncStatus.text}
            </div>
          )}

          {/* Model List by Selected Provider */}
          {!isDeepSeek ? (
            <div className="space-y-1.5">
              {GEMINI_MODEL_OPTIONS.map((opt) => {
                const resolvedId = resolveLiveModelId(opt.id, config.syncedModels);
                const selected =
                  config.activeProvider === 'gemini' &&
                  (config.model === opt.id || config.model === resolvedId);
                const cooling =
                  isModelOnCooldown(config, opt.id) ||
                  isModelOnCooldown(config, resolvedId);

                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`gemini-model-opt-${opt.id}`}
                    onClick={() => onSelectModel(opt.id, 'gemini')}
                    className={`flex w-full items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-left ring-1 transition active:scale-[0.99] ${
                      selected
                        ? 'bg-slate-900 text-white ring-slate-900'
                        : 'bg-slate-50 text-slate-800 ring-slate-200/80'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold">{opt.name}</span>
                        {opt.recommended && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                              selected ? 'bg-blue-500 text-white' : 'bg-blue-100 text-transfer'
                            }`}
                          >
                            {t('gemini.recommendedTag')}
                          </span>
                        )}
                        {cooling && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                            <Clock className="h-2.5 w-2.5" />
                            <span>{t('gemini.cooldownBadge')}</span>
                          </span>
                        )}
                      </div>
                      <p
                        className={`mt-0.5 text-[10px] ${
                          selected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {t(`gemini.tier.${opt.tier}` as TranslationKey)}
                        {resolvedId !== opt.id ? ` • ${resolvedId}` : ` • ${opt.id}`}
                      </p>
                    </div>

                    {selected && (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1.5">
              {[
                ...DEEPSEEK_MODEL_OPTIONS,
                ...extraDeepSeekSynced.map((s) => ({
                  id: s.id,
                  name: s.displayName,
                  tier: 'fast' as const,
                  supportsVision: isDeepSeekVisionModel(s.id),
                  fallbackPriority: 10,
                  recommended: false,
                })),
              ].map((opt) => {
                const selected =
                  config.activeProvider === 'deepseek' && config.deepseekModel === opt.id;
                const cooling = isDeepSeekModelOnCooldown(config, opt.id);

                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`deepseek-model-opt-${opt.id}`}
                    onClick={() => onSelectModel(opt.id, 'deepseek')}
                    className={`flex w-full items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-left ring-1 transition active:scale-[0.99] ${
                      selected
                        ? 'bg-slate-900 text-white ring-slate-900'
                        : 'bg-slate-50 text-slate-800 ring-slate-200/80'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold">{opt.name}</span>
                        {opt.recommended && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                              selected ? 'bg-blue-500 text-white' : 'bg-blue-100 text-transfer'
                            }`}
                          >
                            {t('gemini.recommendedTag')}
                          </span>
                        )}
                        {opt.supportsVision ? (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                              selected
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            <Eye className="h-2.5 w-2.5" />
                            <span>{t('ai.deepseekVisionSupported')}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                            <AlertTriangle className="h-2.5 w-2.5" />
                            <span>{t('ai.deepseekVisionUnsupported')}</span>
                          </span>
                        )}
                        {cooling && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                            <Clock className="h-2.5 w-2.5" />
                            <span>{t('gemini.cooldownBadge')}</span>
                          </span>
                        )}
                      </div>
                      <p
                        className={`mt-0.5 text-[10px] ${
                          selected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {opt.id}
                      </p>
                    </div>

                    {selected && (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Custom Model ID Override */}
          <div className="border-t border-slate-100 pt-2.5">
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
              {t('gemini.customModelLabel')}
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                data-testid="gemini-custom-model-input"
                value={customModelInput}
                onChange={(e) => setCustomModelInput(e.target.value)}
                placeholder={
                  isDeepSeek
                    ? t('ai.deepseekCustomPlaceholder')
                    : t('gemini.customModelPlaceholder')
                }
                className="min-w-0 flex-1 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-900 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-transfer"
              />
              <button
                type="button"
                data-testid="gemini-apply-custom-model-btn"
                onClick={handleApplyCustom}
                className="shrink-0 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white active:scale-95"
              >
                {t('gemini.applyCustomModelBtn')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
