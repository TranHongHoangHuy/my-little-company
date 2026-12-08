import { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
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
  clearModelCooldowns,
  isModelOnCooldown,
  saveGeminiAiConfig,
  type GeminiAiConfig,
} from '../../utils/receiptMedia';
import { getGeminiErrorTranslationKey } from './geminiErrorHelper';

interface GeminiModelPickerModalProps {
  config: GeminiAiConfig;
  onSelectModel: (modelId: string) => void;
  onToggleAutoFallback: (enabled: boolean) => void;
  onConfigChange: (next: GeminiAiConfig) => void;
  onClose: () => void;
}

export function GeminiModelPickerModal({
  config,
  onSelectModel,
  onToggleAutoFallback,
  onConfigChange,
  onClose,
}: GeminiModelPickerModalProps) {
  const { t } = useI18n();
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [customModelInput, setCustomModelInput] = useState<string>(() => {
    const isCurated = GEMINI_MODEL_OPTIONS.some((o) => o.id === config.model);
    return isCurated ? '' : config.model;
  });

  useEffect(() => {
    return registerBackHandler(() => {
      onClose();
      return true;
    });
  }, [onClose]);

  const activeCooldownCount = Object.keys(config.modelCooldowns).filter((id) =>
    isModelOnCooldown(config, id)
  ).length;

  const handleSyncModels = async () => {
    if (!config.apiKey.trim()) {
      setSyncStatus({ ok: false, text: t('receipt.errMissingKey') });
      return;
    }
    setSyncing(true);
    setSyncStatus(null);
    try {
      const models = await fetchAvailableGeminiModels(config.apiKey);
      const next = saveGeminiAiConfig({ syncedModels: models });
      onConfigChange(next);
      setSyncStatus({
        ok: true,
        text: t('gemini.syncSuccess', { count: models.length }),
      });
    } catch (err) {
      const code = err instanceof GeminiReceiptError ? err.code : 'UNKNOWN';
      setSyncStatus({ ok: false, text: t(getGeminiErrorTranslationKey(code)) });
    } finally {
      setSyncing(false);
    }
  };

  const handleClearCooldowns = () => {
    const next = clearModelCooldowns();
    onConfigChange(next);
    setSyncStatus(null);
  };

  const handleApplyCustom = () => {
    const clean = customModelInput.trim().replace(/^models\//i, '');
    if (!clean) return;
    onSelectModel(clean);
  };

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
              <h3 className="text-sm font-bold text-slate-900">{t('gemini.modelPickerTitle')}</h3>
              <p className="text-[10px] text-slate-500">{t('gemini.modelPickerSubtitle')}</p>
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
          {/* Auto-Fallback Toggle */}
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
              <span>{syncing ? t('gemini.syncingModelsBtn') : t('gemini.syncModelsBtn')}</span>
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

          {/* 7 Curated Free-Tier Models */}
          <div className="space-y-1.5">
            {GEMINI_MODEL_OPTIONS.map((opt) => {
              const resolvedId = resolveLiveModelId(opt.id, config.syncedModels);
              const selected =
                config.model === opt.id || config.model === resolvedId;
              const cooling =
                isModelOnCooldown(config, opt.id) ||
                isModelOnCooldown(config, resolvedId);

              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`gemini-model-opt-${opt.id}`}
                  onClick={() => onSelectModel(opt.id)}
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
                placeholder={t('gemini.customModelPlaceholder')}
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
