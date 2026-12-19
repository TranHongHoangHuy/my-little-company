import {
  Camera,
  ChevronDown,
  Image as ImageIcon,
  Loader2,
  Receipt,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { getDeepSeekModelDisplayName } from '../../domain/deepseekReceiptService';
import { getGeminiModelDisplayName } from '../../domain/geminiReceiptService';
import type { ReceiptSource } from '../../domain/types';
import { useI18n } from '../../i18n/useI18n';
import {
  formatStorageBytes,
  loadGeminiAiConfig,
  type AiProviderId,
  type GeminiAiConfig,
} from '../../utils/receiptMedia';

export interface ReceiptAiBannerState {
  tone: 'success' | 'warning' | 'error';
  text: string;
  action?: 'GUIDE' | 'MODEL_PICKER';
}

interface ReceiptScanPanelProps {
  aiConfig: GeminiAiConfig;
  setAiConfig: (cfg: GeminiAiConfig) => void;
  autoScanOnAttach: boolean;
  onToggleAutoScanMode: () => void;
  receiptUri: string | null;
  receiptSource: ReceiptSource | null;
  receiptSizeBytes: number | null;
  receiptPreviewUrl: string | null;
  aiScanning: boolean;
  scanningProvider: AiProviderId;
  switchingModelLabel: string | null;
  aiBanner: ReceiptAiBannerState | null;
  onOpenModelPicker: () => void;
  onOpenGeminiGuide: () => void;
  onOpenLightbox: () => void;
  onCaptureCamera: () => void;
  onPickGallery: () => void;
  onRunAiScan: () => void;
  onCancelScan: () => void;
  onDetachReceipt: () => void;
}

export function ReceiptScanPanel({
  aiConfig,
  setAiConfig,
  autoScanOnAttach,
  onToggleAutoScanMode,
  receiptUri,
  receiptSource,
  receiptSizeBytes,
  receiptPreviewUrl,
  aiScanning,
  scanningProvider,
  switchingModelLabel,
  aiBanner,
  onOpenModelPicker,
  onOpenGeminiGuide,
  onOpenLightbox,
  onCaptureCamera,
  onPickGallery,
  onRunAiScan,
  onCancelScan,
  onDetachReceipt,
}: ReceiptScanPanelProps) {
  const { t } = useI18n();

  return (
    <div className="rounded-2xl bg-slate-50 p-2.5 ring-1 ring-slate-200/80">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          <Receipt className="h-3.5 w-3.5 text-transfer" />
          <span>{t('receipt.scanSectionTitle')}</span>
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="quickadd-ai-provider-btn"
            aria-label={t('receipt.quickProviderAria')}
            onClick={() => {
              setAiConfig(loadGeminiAiConfig());
              onOpenModelPicker();
            }}
            className="inline-flex max-w-[140px] items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200 transition active:scale-95"
          >
            <span className="truncate">
              {aiConfig.activeProvider === 'deepseek'
                ? getDeepSeekModelDisplayName(
                    aiConfig.deepseekModel,
                    aiConfig.deepseekSyncedModels
                  )
                : getGeminiModelDisplayName(aiConfig.model, aiConfig.syncedModels)}
            </span>
            <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
          </button>
          <button
            type="button"
            data-testid="receipt-auto-scan-toggle"
            aria-pressed={autoScanOnAttach}
            onClick={onToggleAutoScanMode}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ring-1 transition active:scale-95 ${
              autoScanOnAttach
                ? 'bg-blue-50 text-transfer ring-blue-200'
                : 'bg-white text-slate-600 ring-slate-200'
            }`}
          >
            {autoScanOnAttach && <Sparkles className="h-3 w-3" />}
            <span>
              {autoScanOnAttach ? t('receipt.modeAutoAi') : t('receipt.modeManual')}
            </span>
          </button>
        </div>
      </div>

      {receiptSource && (
        <div className="mb-1.5">
          <span className="inline-block rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
            {receiptSource === 'CAMERA'
              ? `${t('receipt.sourceCamera')}${
                  typeof receiptSizeBytes === 'number' && receiptSizeBytes > 0
                    ? ` • ${formatStorageBytes(receiptSizeBytes)}`
                    : ''
                }`
              : t('receipt.sourceGallery')}
          </span>
        </div>
      )}

      {!receiptUri ? (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="receipt-camera-btn"
            disabled={aiScanning}
            onClick={onCaptureCamera}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-xs font-bold text-slate-800 shadow-sm ring-1 ring-slate-200 active:scale-95 disabled:opacity-50"
          >
            <Camera className="h-3.5 w-3.5 text-transfer" />
            <span>{t('receipt.cameraBtn')}</span>
          </button>
          <button
            type="button"
            data-testid="receipt-gallery-btn"
            disabled={aiScanning}
            onClick={onPickGallery}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-xs font-bold text-slate-800 shadow-sm ring-1 ring-slate-200 active:scale-95 disabled:opacity-50"
          >
            <ImageIcon className="h-3.5 w-3.5 text-emerald-600" />
            <span>{t('receipt.galleryBtn')}</span>
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-testid="quickadd-receipt-thumb-btn"
            aria-label={t('receipt.viewReceiptAria')}
            onClick={onOpenLightbox}
            className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white ring-1 ring-slate-200 active:scale-95"
          >
            {receiptPreviewUrl ? (
              <img
                src={receiptPreviewUrl}
                alt={t('receipt.lightboxTitle')}
                className="h-full w-full object-cover"
              />
            ) : (
              <Receipt className="h-5 w-5 text-slate-400" />
            )}
          </button>

          <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
            {aiScanning ? (
              <div className="flex w-full items-center justify-between gap-2 rounded-xl bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-transfer">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  <span className="truncate">
                    {switchingModelLabel
                      ? t('receipt.switchingModelStatus', { model: switchingModelLabel })
                      : t('receipt.scanningStatusProvider', {
                          provider:
                            scanningProvider === 'deepseek'
                              ? t('ai.providerDeepSeek')
                              : t('ai.providerGemini'),
                        })}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onCancelScan}
                  className="shrink-0 rounded-lg bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200"
                >
                  {t('receipt.cancelScanBtn')}
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="receipt-rescan-btn"
                  onClick={onRunAiScan}
                  className="inline-flex items-center gap-1 rounded-xl bg-transfer px-2.5 py-1.5 text-[11px] font-bold text-white active:scale-95"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>
                    {aiBanner?.tone === 'success'
                      ? t('receipt.rescanBtn')
                      : t('receipt.scanAiBtn')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onCaptureCamera}
                  className="inline-flex items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 active:scale-95"
                >
                  <Camera className="h-3 w-3" />
                  <span>{t('receipt.changeBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={onPickGallery}
                  className="inline-flex items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 active:scale-95"
                >
                  <ImageIcon className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  aria-label={t('receipt.removeBtn')}
                  onClick={onDetachReceipt}
                  className="inline-flex items-center gap-1 rounded-xl bg-rose-50 px-2 py-1.5 text-[11px] font-semibold text-expense ring-1 ring-rose-200 active:scale-95"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {aiBanner && (
        <div
          data-testid="receipt-ai-banner"
          onClick={
            aiBanner.action === 'GUIDE'
              ? onOpenGeminiGuide
              : aiBanner.action === 'MODEL_PICKER'
                ? onOpenModelPicker
                : undefined
          }
          className={`mt-2 flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[11px] font-medium ${
            aiBanner.action ? 'cursor-pointer' : ''
          } ${
            aiBanner.tone === 'success'
              ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
              : aiBanner.tone === 'warning'
                ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                : 'bg-rose-50 text-expense ring-1 ring-rose-200'
          }`}
        >
          <span>{aiBanner.text}</span>
        </div>
      )}
    </div>
  );
}
