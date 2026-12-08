import { useEffect } from 'react';
import { Camera, Settings, X } from 'lucide-react';
import { useI18n } from '../../i18n/useI18n';
import { registerBackHandler } from '../../utils/backNavigation';
import { openAndroidAppSettings } from '../../utils/receiptMedia';

interface CameraPermissionGuideModalProps {
  permanentlyDenied: boolean;
  onClose: () => void;
  onRetry: () => void;
}

export function CameraPermissionGuideModal({
  permanentlyDenied,
  onClose,
  onRetry,
}: CameraPermissionGuideModalProps) {
  const { t } = useI18n();

  useEffect(() => {
    return registerBackHandler(() => {
      onClose();
      return true;
    });
  }, [onClose]);

  const steps = [
    t('receipt.camPermStep1'),
    t('receipt.camPermStep2'),
    t('receipt.camPermStep3'),
  ];

  return (
    <div
      data-testid="camera-permission-guide-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label={t('app.close')}
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/55 backdrop-blur-[1px]"
      />

      <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Camera className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-bold text-slate-900">{t('receipt.camPermTitle')}</h3>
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

        <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
          {t('receipt.camPermIntro')}
        </p>

        <ol className="mt-3 space-y-2 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200/80">
          {steps.map((s, idx) => (
            <li key={idx} className="flex items-start gap-2 text-xs text-slate-700">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                {idx + 1}
              </span>
              <span className="leading-relaxed">{s}</span>
            </li>
          ))}
        </ol>

        <div className="mt-3.5 flex gap-2">
          {!permanentlyDenied && (
            <button
              type="button"
              onClick={onRetry}
              className="flex-1 rounded-2xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200 active:scale-95"
            >
              {t('receipt.camPermRetryBtn')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void openAndroidAppSettings()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-transfer py-2.5 text-xs font-bold text-white shadow-sm active:scale-95"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>{t('receipt.camPermOpenSettingsBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
