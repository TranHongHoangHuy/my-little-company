import { useEffect, useState } from 'react';
import { Fingerprint, KeyRound, Shield, X } from 'lucide-react';
import { useI18n } from '../../i18n/useI18n';
import { isBiometricAvailable } from '../../utils/nativeBridges';

export type PinModalMode = 'SETUP' | 'CHANGE' | 'DISABLE' | null;

interface PinSecurityCardProps {
  pinEnabled: boolean;
  biometricEnabled?: boolean;
  onToggleBiometric?: (enabled: boolean) => void;
  onOpenPinModal: (mode: 'SETUP' | 'CHANGE' | 'DISABLE') => void;
}

export function PinSecurityCard({
  pinEnabled,
  biometricEnabled = false,
  onToggleBiometric,
  onOpenPinModal,
}: PinSecurityCardProps) {
  const { t } = useI18n();
  const [bioAvailable, setBioAvailable] = useState(false);

  useEffect(() => {
    let active = true;
    void isBiometricAvailable().then((avail) => {
      if (active) setBioAvailable(avail);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-800">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-transfer" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('settings.pinTitle')}</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {pinEnabled ? t('settings.pinEnabledDesc') : t('settings.pinDisabledDesc')}
            </p>
          </div>
        </div>

        {pinEnabled ? (
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => onOpenPinModal('CHANGE')}
              className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700"
            >
              {t('settings.changePin')}
            </button>
            <button
              type="button"
              onClick={() => onOpenPinModal('DISABLE')}
              className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-bold text-expense ring-1 ring-rose-200 dark:bg-rose-950/50 dark:ring-rose-800"
            >
              {t('settings.disablePin')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onOpenPinModal('SETUP')}
            className="inline-flex items-center gap-1 rounded-xl bg-transfer px-3 py-1.5 text-xs font-bold text-white"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>{t('settings.enablePin')}</span>
          </button>
        )}
      </div>

      {pinEnabled && bioAvailable && onToggleBiometric && (
        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <Fingerprint className="h-4 w-4 text-indigo-500" />
            <span>{t('settings.biometricToggle')}</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={biometricEnabled}
            onClick={() => onToggleBiometric(!biometricEnabled)}
            className={`relative h-6 w-11 rounded-full transition ${
              biometricEnabled ? 'bg-income' : 'bg-slate-200 dark:bg-slate-700'
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${
                biometricEnabled ? 'left-5' : 'left-0.5'
              }`}
            />
          </button>
        </div>
      )}
    </div>
  );
}

interface PinSecurityModalProps {
  pinMode: PinModalMode;
  pinOld: string;
  pinNew: string;
  pinConfirm: string;
  pinError: string | null;
  setPinOld: (val: string) => void;
  setPinNew: (val: string) => void;
  setPinConfirm: (val: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

export function PinSecurityModal({
  pinMode,
  pinOld,
  pinNew,
  pinConfirm,
  pinError,
  setPinOld,
  setPinNew,
  setPinConfirm,
  onClose,
  onSubmit,
}: PinSecurityModalProps) {
  const { t } = useI18n();
  if (!pinMode) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label={t('app.close')}
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/45"
      />
      <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-bold text-slate-900">
            {pinMode === 'SETUP'
              ? t('settings.pinSetupTitle')
              : pinMode === 'CHANGE'
                ? t('settings.pinChangeTitle')
                : t('settings.pinDisableTitle')}
          </h4>
          <button type="button" onClick={onClose}>
            <X className="h-4 w-4 text-slate-400" />
          </button>
        </div>

        <div className="mt-3 space-y-2.5">
          {(pinMode === 'CHANGE' || pinMode === 'DISABLE') && (
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinOld}
              onChange={(e) => setPinOld(e.target.value.replace(/\D/g, ''))}
              placeholder={t('settings.pinCurrentPlaceholder')}
              className="w-full rounded-2xl bg-slate-50 px-3 py-2.5 text-sm font-bold tracking-widest ring-1 ring-slate-200"
            />
          )}

          {(pinMode === 'SETUP' || pinMode === 'CHANGE') && (
            <>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinNew}
                onChange={(e) => setPinNew(e.target.value.replace(/\D/g, ''))}
                placeholder={t('settings.pinNewPlaceholder')}
                className="w-full rounded-2xl bg-slate-50 px-3 py-2.5 text-sm font-bold tracking-widest ring-1 ring-slate-200"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinConfirm}
                onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))}
                placeholder={t('settings.pinConfirmPlaceholder')}
                className="w-full rounded-2xl bg-slate-50 px-3 py-2.5 text-sm font-bold tracking-widest ring-1 ring-slate-200"
              />
            </>
          )}

          {pinError && <p className="text-xs font-medium text-expense">{pinError}</p>}

          <button
            type="button"
            onClick={onSubmit}
            className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
          >
            {t('app.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
