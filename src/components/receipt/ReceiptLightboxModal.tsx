import { useEffect, useState } from 'react';
import {
  Camera,
  Image as ImageIcon,
  ImageOff,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ReceiptSource } from '../../domain/types';
import { useI18n } from '../../i18n/useI18n';
import { registerBackHandler } from '../../utils/backNavigation';
import { formatStorageBytes, readReceiptImage } from '../../utils/receiptMedia';

interface ReceiptLightboxModalProps {
  uri: string;
  source: ReceiptSource;
  initialDataUrl?: string | null;
  initialSizeBytes?: number;
  scanning?: boolean;
  onClose: () => void;
  onRescan?: () => void;
  onReplaceCamera?: () => void;
  onReplaceGallery?: () => void;
  onDetach?: () => void;
}

export function ReceiptLightboxModal({
  uri,
  source,
  initialDataUrl = null,
  initialSizeBytes,
  scanning = false,
  onClose,
  onRescan,
  onReplaceCamera,
  onReplaceGallery,
  onDetach,
}: ReceiptLightboxModalProps) {
  const { t } = useI18n();
  const [zoom, setZoom] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(!initialDataUrl);
  const [missing, setMissing] = useState<boolean>(false);
  const [dataUrl, setDataUrl] = useState<string | null>(initialDataUrl);
  const [sizeBytes, setSizeBytes] = useState<number | undefined>(initialSizeBytes);

  useEffect(() => {
    return registerBackHandler(() => {
      onClose();
      return true;
    });
  }, [onClose]);

  useEffect(() => {
    let active = true;
    setMissing(false);
    setZoom(1);
    if (initialDataUrl && initialDataUrl.startsWith('data:')) {
      setDataUrl(initialDataUrl);
      setLoading(false);
    } else {
      setLoading(true);
    }

    void readReceiptImage(uri, source, 1600)
      .then((res) => {
        if (!active) return;
        if (res.missing || !res.dataUrl) {
          if (!initialDataUrl) {
            setMissing(true);
            setDataUrl(null);
          }
        } else {
          setDataUrl(res.dataUrl);
          if (typeof res.sizeBytes === 'number') {
            setSizeBytes(res.sizeBytes);
          }
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        if (!initialDataUrl) {
          setMissing(true);
        }
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [uri, source, initialDataUrl]);

  const sourceLabel =
    source === 'CAMERA' ? t('receipt.sourceCamera') : t('receipt.sourceGallery');

  return (
    <div
      data-testid="receipt-lightbox-modal"
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 text-white"
      style={{
        paddingTop: 'calc(var(--sat) + 8px)',
        paddingBottom: 'calc(var(--sab) + 12px)',
      }}
    >
      {/* Top Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold">{t('receipt.lightboxTitle')}</h3>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
            <span>{sourceLabel}</span>
            {source === 'CAMERA' && typeof sizeBytes === 'number' && sizeBytes > 0 && (
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">
                {t('receipt.storageSizeBadge', { size: formatStorageBytes(sizeBytes) })}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          data-testid="close-receipt-lightbox-btn"
          aria-label={t('app.close')}
          onClick={onClose}
          className="rounded-full bg-white/15 p-2 text-white active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Image Viewport */}
      <div className="relative flex-1 overflow-auto p-3">
        {loading ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-slate-300">
            <Loader2 className="h-7 w-7 animate-spin" />
            <p className="text-xs">{t('receipt.loadingImage')}</p>
          </div>
        ) : missing || !dataUrl ? (
          <div
            data-testid="receipt-missing-notice"
            className="mx-auto flex h-full max-w-xs flex-col items-center justify-center text-center"
          >
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300">
              <ImageOff className="h-7 w-7" />
            </div>
            <p className="text-sm font-bold text-white">{t('receipt.missingTitle')}</p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              {t('receipt.missingBody')}
            </p>
          </div>
        ) : (
          <div className="flex min-h-full items-center justify-center">
            <img
              src={dataUrl}
              alt={t('receipt.lightboxTitle')}
              style={{
                width: `${zoom * 100}%`,
                maxWidth: zoom === 1 ? '100%' : 'none',
                maxHeight: zoom === 1 ? '72vh' : 'none',
              }}
              className="rounded-xl object-contain shadow-2xl transition-all duration-150"
            />
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="shrink-0 space-y-2 border-t border-white/10 px-4 pt-2.5">
        {!missing && dataUrl && (
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              aria-label="Zoom out"
              disabled={zoom <= 1}
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
              className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{zoom === 1 ? t('receipt.zoomReset') : `${zoom}x`}</span>
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              disabled={zoom >= 3}
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
              className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>
        )}

        {(onRescan || onReplaceCamera || onReplaceGallery || onDetach) && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onRescan && !missing && (
              <button
                type="button"
                disabled={scanning}
                onClick={onRescan}
                className="inline-flex items-center gap-1.5 rounded-xl bg-transfer px-3 py-2 text-xs font-bold text-white active:scale-95 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{scanning ? t('receipt.scanningStatus') : t('receipt.rescanBtn')}</span>
              </button>
            )}
            {onReplaceCamera && (
              <button
                type="button"
                onClick={onReplaceCamera}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-white active:scale-95"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{t('receipt.cameraBtn')}</span>
              </button>
            )}
            {onReplaceGallery && (
              <button
                type="button"
                onClick={onReplaceGallery}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-white active:scale-95"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>{t('receipt.galleryBtn')}</span>
              </button>
            )}
            {onDetach && (
              <button
                type="button"
                onClick={onDetach}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/25 px-3 py-2 text-xs font-semibold text-rose-200 active:scale-95"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t('receipt.removeBtn')}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
