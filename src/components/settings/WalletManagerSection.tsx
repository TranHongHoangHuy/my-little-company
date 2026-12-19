import { Archive, Pencil, Plus, RotateCcw, X } from 'lucide-react';
import type { AccountType, AccountWithBalance } from '../../domain/types';
import type { TranslationKey } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { CategoryIcon } from '../common/CategoryIcon';

interface WalletManagerCardProps {
  allAccounts: AccountWithBalance[];
  hideBalance: boolean;
  showAddForm: boolean;
  name: string;
  type: AccountType;
  initialBalanceText: string;
  errorMsg: string | null;
  onToggleAddForm: () => void;
  setName: (val: string) => void;
  setType: (val: AccountType) => void;
  setInitialBalanceText: (val: string) => void;
  onCreateWallet: () => void;
  onOpenEditWallet: (acc: AccountWithBalance) => void;
  onToggleArchiveWallet: (id: string, archived: boolean) => void;
}

export function WalletManagerCard({
  allAccounts,
  hideBalance,
  showAddForm,
  name,
  type,
  initialBalanceText,
  errorMsg,
  onToggleAddForm,
  setName,
  setType,
  setInitialBalanceText,
  onCreateWallet,
  onOpenEditWallet,
  onToggleArchiveWallet,
}: WalletManagerCardProps) {
  const { t, formatMoney, localizeAccountName } = useI18n();

  return (
    <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900">{t('settings.walletsTitle')}</h3>
        <button
          type="button"
          onClick={onToggleAddForm}
          className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white active:scale-95"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t('settings.addWallet')}</span>
        </button>
      </div>

      {showAddForm && (
        <div className="mb-3 space-y-2 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('settings.walletNamePlaceholder')}
            className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-transfer"
          />
          <div className="flex gap-1.5">
            {(['CASH', 'BANK', 'EWALLET'] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setType(tp)}
                className={`flex-1 rounded-xl py-1.5 text-[11px] font-semibold ${
                  type === tp
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 ring-1 ring-slate-200'
                }`}
              >
                {t(`account.type.${tp}` as TranslationKey)}
              </button>
            ))}
          </div>
          <input
            type="text"
            inputMode="numeric"
            value={initialBalanceText}
            onChange={(e) => setInitialBalanceText(e.target.value.replace(/\D/g, ''))}
            placeholder={t('settings.initialBalancePlaceholder')}
            className="w-full rounded-xl bg-white px-3 py-2 text-xs text-slate-900 ring-1 ring-slate-200"
          />
          {errorMsg && <p className="text-[11px] font-medium text-expense">{errorMsg}</p>}
          <button
            type="button"
            onClick={onCreateWallet}
            className="w-full rounded-xl bg-transfer py-2 text-xs font-bold text-white"
          >
            {t('settings.createWalletBtn')}
          </button>
        </div>
      )}

      <div className="space-y-2">
        {allAccounts.map((acc) => (
          <div
            key={acc.id}
            className={`flex items-center justify-between rounded-2xl p-2.5 ring-1 ${
              acc.isArchived
                ? 'bg-slate-100 opacity-60 ring-slate-200'
                : 'bg-slate-50 ring-slate-200/80'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <span
                className="flex h-8 w-8 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: acc.color }}
              >
                <CategoryIcon name={acc.icon} className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-bold text-slate-900">
                  {localizeAccountName(acc.id, acc.name)}
                </p>
                <p className="text-[11px] text-slate-500">
                  {formatMoney(acc.balance, { hidden: hideBalance })}
                </p>
                {(acc.allocatedGoalAmount ?? 0) > 0 && (
                  <p className="text-[10px] font-medium text-amber-700">
                    {t('hud.available')}:{' '}
                    {formatMoney(acc.availableBalance ?? acc.balance, { hidden: hideBalance })}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenEditWallet(acc)}
                aria-label={t('settings.editWalletAria')}
                className="rounded-xl bg-white p-2 text-slate-500 ring-1 ring-slate-200 active:scale-95"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onToggleArchiveWallet(acc.id, !acc.isArchived)}
                aria-label={
                  acc.isArchived
                    ? t('settings.restoreWalletAria')
                    : t('settings.archiveWalletAria')
                }
                className="rounded-xl bg-white p-2 text-slate-500 ring-1 ring-slate-200 active:scale-95"
              >
                {acc.isArchived ? (
                  <RotateCcw className="h-3.5 w-3.5" />
                ) : (
                  <Archive className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface EditWalletModalProps {
  editingWallet: AccountWithBalance | null;
  editWalletName: string;
  editWalletInitial: string;
  errorMsg: string | null;
  setEditWalletName: (val: string) => void;
  setEditWalletInitial: (val: string) => void;
  onClose: () => void;
  onSave: () => void;
}

export function EditWalletModal({
  editingWallet,
  editWalletName,
  editWalletInitial,
  errorMsg,
  setEditWalletName,
  setEditWalletInitial,
  onClose,
  onSave,
}: EditWalletModalProps) {
  const { t } = useI18n();
  if (!editingWallet) return null;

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
          <h4 className="text-sm font-bold text-slate-900">{t('settings.editWalletTitle')}</h4>
          <button type="button" onClick={onClose}>
            <X className="h-4 w-4 text-slate-400" />
          </button>
        </div>
        <div className="mt-3 space-y-2.5">
          <div>
            <label className="text-[11px] font-semibold text-slate-500">
              {t('settings.walletNamePlaceholder')}
            </label>
            <input
              type="text"
              value={editWalletName}
              onChange={(e) => setEditWalletName(e.target.value)}
              className="mt-1 w-full rounded-2xl bg-slate-50 px-3 py-2 text-xs font-semibold ring-1 ring-slate-200"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-500">
              {t('settings.initialBalancePlaceholder')}
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={editWalletInitial}
              onChange={(e) => setEditWalletInitial(e.target.value.replace(/[^\d-]/g, ''))}
              className="mt-1 w-full rounded-2xl bg-slate-50 px-3 py-2 text-xs font-semibold ring-1 ring-slate-200"
            />
          </div>
          {errorMsg && <p className="text-xs text-expense">{errorMsg}</p>}
          <button
            type="button"
            onClick={onSave}
            className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
          >
            {t('app.saveChanges')}
          </button>
        </div>
      </div>
    </div>
  );
}
