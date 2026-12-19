import type { ChangeEvent, RefObject } from 'react';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Scale,
  Shield,
  Upload,
  X,
} from 'lucide-react';
import { OPEN_SOURCE_LICENSES } from '../../domain/legalInfo';
import { useI18n } from '../../i18n/useI18n';

interface BackupRestoreCardProps {
  fileInputRef: RefObject<HTMLInputElement>;
  onExportJson: () => void;
  onExportCsv: () => void;
  onSelectRestoreFile: (e: ChangeEvent<HTMLInputElement>) => void;
}

export function BackupRestoreCard({
  fileInputRef,
  onExportJson,
  onExportCsv,
  onSelectRestoreFile,
}: BackupRestoreCardProps) {
  const { t } = useI18n();

  return (
    <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
      <h3 className="mb-2.5 text-sm font-bold text-slate-900">{t('settings.backupTitle')}</h3>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onExportJson}
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white active:scale-95"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{t('settings.exportJson')}</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-slate-100 py-2.5 text-xs font-bold text-slate-800 ring-1 ring-slate-200 active:scale-95"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>{t('settings.restoreJson')}</span>
        </button>

        <button
          type="button"
          onClick={onExportCsv}
          className="col-span-2 flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-50 py-2.5 text-xs font-bold text-income ring-1 ring-emerald-200 active:scale-95"
        >
          <FileSpreadsheet className="h-4 w-4" />
          <span>{t('settings.exportCsv')}</span>
        </button>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={onSelectRestoreFile}
        className="hidden"
      />
    </div>
  );
}

interface RestoreConfirmModalProps {
  visible: boolean;
  activeCompanyDisplayName: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function RestoreConfirmModal({
  visible,
  activeCompanyDisplayName,
  onCancel,
  onConfirm,
}: RestoreConfirmModalProps) {
  const { t } = useI18n();
  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label={t('app.cancel')}
        onClick={onCancel}
        className="absolute inset-0 bg-slate-900/45"
      />
      <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
        <h4 className="text-sm font-bold text-slate-900">{t('settings.restoreConfirmTitle')}</h4>
        <p className="mt-2 rounded-xl bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">
          {t('company.restoreTargetNotice', { name: activeCompanyDisplayName })}
        </p>
        <p className="mt-2 text-xs text-slate-600">{t('settings.restoreConfirmBody')}</p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-2xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700"
          >
            {t('app.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 rounded-2xl bg-expense py-2.5 text-xs font-bold text-white"
          >
            {t('settings.restoreConfirmBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}

interface LegalCardProps {
  onOpenPrivacy: () => void;
  onOpenLicenses: () => void;
}

export function LegalCard({ onOpenPrivacy, onOpenLicenses }: LegalCardProps) {
  const { t } = useI18n();

  return (
    <div
      data-testid="settings-legal-card"
      className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80"
    >
      <div className="mb-2.5 flex items-center gap-2">
        <Scale className="h-4 w-4 text-transfer" />
        <h3 className="text-sm font-bold text-slate-900">{t('settings.legalTitle')}</h3>
      </div>
      <div className="space-y-2">
        <button
          type="button"
          data-testid="open-privacy-policy-btn"
          onClick={onOpenPrivacy}
          className="flex w-full items-center justify-between rounded-2xl bg-slate-50 px-3 py-2.5 text-left ring-1 ring-slate-200/70 transition active:scale-[0.99]"
        >
          <span className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Shield className="h-3.5 w-3.5 text-emerald-600" />
            <span>{t('settings.privacyPolicyBtn')}</span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 -rotate-90 text-slate-400" />
        </button>

        <button
          type="button"
          data-testid="open-licenses-btn"
          onClick={onOpenLicenses}
          className="flex w-full items-center justify-between rounded-2xl bg-slate-50 px-3 py-2.5 text-left ring-1 ring-slate-200/70 transition active:scale-[0.99]"
        >
          <span className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <FileText className="h-3.5 w-3.5 text-transfer" />
            <span>{t('settings.openSourceLicensesBtn')}</span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 -rotate-90 text-slate-400" />
        </button>
      </div>
    </div>
  );
}

interface LegalModalProps {
  legalModalMode: 'PRIVACY' | 'LICENSES' | null;
  onClose: () => void;
}

export function LegalModal({ legalModalMode, onClose }: LegalModalProps) {
  const { t } = useI18n();
  if (!legalModalMode) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label={t('app.close')}
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/45"
      />
      <div
        data-testid={
          legalModalMode === 'PRIVACY' ? 'privacy-policy-modal' : 'open-source-licenses-modal'
        }
        className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {legalModalMode === 'PRIVACY' ? (
              <Shield className="h-4 w-4 text-emerald-600" />
            ) : (
              <FileText className="h-4 w-4 text-transfer" />
            )}
            <h4 className="text-sm font-bold text-slate-900">
              {legalModalMode === 'PRIVACY'
                ? t('settings.privacyModalTitle')
                : t('settings.licensesModalTitle')}
            </h4>
          </div>
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={onClose}
            className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {legalModalMode === 'PRIVACY' ? (
          <div className="max-h-80 space-y-2.5 overflow-y-auto pr-0.5 text-xs leading-relaxed text-slate-600">
            <div className="rounded-2xl bg-emerald-50/80 p-3 ring-1 ring-emerald-200/80">
              <p className="font-bold text-emerald-900">{t('settings.privacyOfflineTitle')}</p>
              <p className="mt-1 text-[11px] text-emerald-800">
                {t('settings.privacyOfflineBody')}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200/80">
              <p className="font-bold text-slate-900">{t('settings.privacyFinanceTitle')}</p>
              <p className="mt-1 text-[11px] text-slate-600">
                {t('settings.privacyFinanceBody')}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200/80">
              <p className="font-bold text-slate-900">{t('settings.privacyControlTitle')}</p>
              <p className="mt-1 text-[11px] text-slate-600">
                {t('settings.privacyControlBody')}
              </p>
            </div>
          </div>
        ) : (
          <div className="max-h-80 space-y-2 overflow-y-auto pr-0.5">
            <p className="text-[11px] text-slate-500">{t('settings.licensesIntro')}</p>
            {OPEN_SOURCE_LICENSES.map((item) => (
              <div
                key={item.name}
                className="flex items-start justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200/80"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900">
                    {item.name} <span className="font-normal text-slate-400">({item.version})</span>
                  </p>
                  <p className="text-[10px] text-slate-500">{item.author}</p>
                </div>
                <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-transfer ring-1 ring-slate-200">
                  {item.license}
                </span>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-3 w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
        >
          {t('app.close')}
        </button>
      </div>
    </div>
  );
}
