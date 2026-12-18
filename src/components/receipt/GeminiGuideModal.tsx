import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DEEPSEEK_PLATFORM_URL,
  testDeepSeekConnection,
} from '../../domain/deepseekReceiptService';
import {
  GEMINI_API_STUDIO_URL,
  GeminiReceiptError,
  resolveLiveModelId,
  testGeminiConnection,
} from '../../domain/geminiReceiptService';
import { useI18n } from '../../i18n/useI18n';
import { registerBackHandler } from '../../utils/backNavigation';
import {
  getProviderApiKey,
  loadGeminiAiConfig,
  openExternalLink,
  saveGeminiAiConfig,
  type AiProviderId,
} from '../../utils/receiptMedia';
import { getGeminiErrorTranslationKey } from './geminiErrorHelper';

interface GeminiGuideModalProps {
  initialProvider?: AiProviderId;
  onClose: () => void;
  onSaved?: (apiKey: string, provider: AiProviderId) => void;
  allowSkipAi?: boolean;
  onSkipAi?: () => void;
}

export function GeminiGuideModal({
  initialProvider,
  onClose,
  onSaved,
  allowSkipAi = false,
  onSkipAi,
}: GeminiGuideModalProps) {
  const { t } = useI18n();
  const [initialConfig] = useState(() => loadGeminiAiConfig());
  const [provider, setProvider] = useState<AiProviderId>(
    initialProvider ?? initialConfig.activeProvider
  );
  const [apiKeyInput, setApiKeyInput] = useState(() =>
    getProviderApiKey(initialConfig, initialProvider ?? initialConfig.activeProvider)
  );
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    return registerBackHandler(() => {
      onClose();
      return true;
    });
  }, [onClose]);

  const isDeepSeek = provider === 'deepseek';
  const providerLabel = isDeepSeek ? t('ai.providerDeepSeek') : t('ai.providerGemini');

  const handleSwitchProvider = (nextProvider: AiProviderId) => {
    if (nextProvider === provider) return;
    const latest = loadGeminiAiConfig();
    setProvider(nextProvider);
    setApiKeyInput(getProviderApiKey(latest, nextProvider));
    setTestResult(null);
  };

  const handleTest = async () => {
    const clean = apiKeyInput.trim();
    if (!clean) {
      setTestResult({
        ok: false,
        text: t('receipt.errMissingKeyProvider', { provider: providerLabel }),
      });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const latest = loadGeminiAiConfig();
      if (isDeepSeek) {
        const res = await testDeepSeekConnection(clean, latest.deepseekModel);
        setTestResult({ ok: true, text: t('gemini.testSuccess', { ms: res.latencyMs }) });
      } else {
        const targetModel = resolveLiveModelId(latest.model, latest.syncedModels);
        const res = await testGeminiConnection(clean, targetModel);
        setTestResult({ ok: true, text: t('gemini.testSuccess', { ms: res.latencyMs }) });
      }
    } catch (err) {
      const code = err instanceof GeminiReceiptError ? err.code : 'UNKNOWN';
      if (code === 'INVALID_KEY') {
        setTestResult({
          ok: false,
          text: t('receipt.errInvalidKeyProvider', { provider: providerLabel }),
        });
      } else {
        setTestResult({ ok: false, text: t(getGeminiErrorTranslationKey(code)) });
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    const clean = apiKeyInput.trim();
    if (!clean) {
      setTestResult({
        ok: false,
        text: t('receipt.errMissingKeyProvider', { provider: providerLabel }),
      });
      return;
    }
    if (isDeepSeek) {
      saveGeminiAiConfig({ activeProvider: 'deepseek', deepseekApiKey: clean });
    } else {
      saveGeminiAiConfig({ activeProvider: 'gemini', apiKey: clean });
    }
    onSaved?.(clean, provider);
  };

  const steps = isDeepSeek
    ? [
        t('ai.deepseekGuideStep1'),
        t('ai.deepseekGuideStep2'),
        t('ai.deepseekGuideStep3'),
        t('ai.deepseekGuideStep4'),
        t('ai.deepseekGuideStep5'),
      ]
    : [
        t('gemini.guideStep1'),
        t('gemini.guideStep2'),
        t('gemini.guideStep3'),
        t('gemini.guideStep4'),
        t('gemini.guideStep5'),
      ];

  return (
    <div
      data-testid="gemini-guide-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label={t('app.close')}
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/55 backdrop-blur-[1px]"
      />

      <div className="relative z-10 flex max-h-[86vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-blue-50 text-transfer">
              <Sparkles className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-bold text-slate-900">
              {isDeepSeek ? t('ai.deepseekGuideTitle') : t('gemini.guideModalTitle')}
            </h3>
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

        <div className="space-y-3 overflow-y-auto px-4 py-3">
          {/* Provider Switcher Tabs */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
            {(
              [
                { id: 'gemini' as const, label: t('ai.providerGemini') },
                { id: 'deepseek' as const, label: t('ai.providerDeepSeek') },
              ] as const
            ).map((tab) => {
              const active = provider === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`guide-provider-tab-${tab.id}`}
                  onClick={() => handleSwitchProvider(tab.id)}
                  className={`rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                    active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <p className="text-xs leading-relaxed text-slate-600">
            {isDeepSeek ? t('ai.deepseekGuideSubtitle') : t('gemini.guideSubtitle')}
          </p>

          <button
            type="button"
            data-testid="open-ai-studio-btn"
            onClick={() =>
              void openExternalLink(isDeepSeek ? DEEPSEEK_PLATFORM_URL : GEMINI_API_STUDIO_URL)
            }
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white shadow-sm active:scale-[0.99]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>
              {isDeepSeek ? t('ai.deepseekOpenPlatformBtn') : t('gemini.openAiStudioBtn')}
            </span>
          </button>

          <ol className="space-y-2 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200/80">
            {steps.map((stepText, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-700">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-transfer text-[11px] font-bold text-white">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{stepText}</span>
              </li>
            ))}
          </ol>

          <div className="space-y-2">
            <label className="block text-[11px] font-bold text-slate-600">
              {isDeepSeek ? t('ai.deepseekKeyLabel') : t('gemini.apiKeyLabel')}
            </label>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type={showKey ? 'text' : 'password'}
                  data-testid="guide-gemini-key-input"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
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
            </div>

            {testResult && (
              <div
                className={`flex items-start gap-1.5 rounded-2xl px-3 py-2 text-xs font-medium ${
                  testResult.ok
                    ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                    : 'bg-rose-50 text-expense ring-1 ring-rose-200'
                }`}
              >
                {testResult.ok && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                <span>{testResult.text}</span>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={testing}
                onClick={() => void handleTest()}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200 active:scale-95 disabled:opacity-60"
              >
                {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{testing ? t('gemini.testingBtn') : t('gemini.testBtn')}</span>
              </button>
              <button
                type="button"
                data-testid="guide-save-key-btn"
                onClick={handleSave}
                className="flex-1 rounded-2xl bg-transfer py-2.5 text-xs font-bold text-white shadow-sm active:scale-95"
              >
                {onSaved ? t('gemini.saveAndScanBtn') : t('gemini.saveKeyBtn')}
              </button>
            </div>

            {allowSkipAi && onSkipAi && (
              <button
                type="button"
                onClick={onSkipAi}
                className="w-full rounded-2xl py-2 text-xs font-semibold text-slate-500 active:bg-slate-100"
              >
                {t('gemini.attachWithoutAiBtn')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
