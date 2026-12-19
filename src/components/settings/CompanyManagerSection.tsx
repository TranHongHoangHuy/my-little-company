import {
  ArrowLeftRight,
  Building2,
  Check,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  COMPANY_COLORS,
  getDisplayCompanyName,
  MAX_COMPANIES,
  type CompanyProfile,
} from '../../domain/companyRegistry';
import { CURRENCY_LIST, type CurrencyCode, type CurrencySpec } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';

interface CompanyManagerCardProps {
  companies: CompanyProfile[];
  activeCompany: CompanyProfile | undefined;
  activeCompanyDisplayName: string;
  currentCurrencySpec: CurrencySpec;
  isSwitchingCompany: boolean;
  onOpenManage: () => void;
  onOpenCreate: () => void;
}

export function CompanyManagerCard({
  companies,
  activeCompany,
  activeCompanyDisplayName,
  currentCurrencySpec,
  isSwitchingCompany,
  onOpenManage,
  onOpenCreate,
}: CompanyManagerCardProps) {
  const { t } = useI18n();

  return (
    <div
      data-testid="settings-company-card"
      className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-transfer" />
          <h3 className="text-sm font-bold text-slate-900">{t('company.sectionTitle')}</h3>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
          {t('company.countBadge', {
            count: Math.max(companies.length, 1),
            max: MAX_COMPANIES,
          })}
        </span>
      </div>

      <div
        data-testid="active-company-banner"
        className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/80"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white"
            style={{ backgroundColor: activeCompany?.color ?? COMPANY_COLORS[0] }}
          />
          <span className="truncate text-xs font-bold text-slate-900">
            {activeCompanyDisplayName}
          </span>
          <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
            {t('company.activeLabel')}
          </span>
        </div>
        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-transfer ring-1 ring-slate-200">
          {currentCurrencySpec.label}
        </span>
      </div>

      <div className="mt-2.5 flex gap-2">
        <button
          type="button"
          data-testid="company-switcher-trigger"
          disabled={isSwitchingCompany}
          onClick={onOpenManage}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 transition active:scale-[0.99] disabled:opacity-50"
        >
          <ArrowLeftRight className="h-3.5 w-3.5 text-transfer" />
          <span>{t('company.switchBtn')}</span>
        </button>

        <button
          type="button"
          data-testid="company-create-trigger"
          disabled={isSwitchingCompany || companies.length >= MAX_COMPANIES}
          onClick={onOpenCreate}
          className="flex items-center justify-center gap-1 rounded-2xl bg-slate-900 px-3 py-2 text-xs font-bold text-white transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t('company.createBtn')}</span>
        </button>
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-slate-400">
        {companies.length >= MAX_COMPANIES
          ? t('company.maxReachedHint', { max: MAX_COMPANIES })
          : t('company.isolationHint')}
      </p>
    </div>
  );
}

interface CompanyManagerModalsProps {
  companies: CompanyProfile[];
  activeCompanyId: string;
  isSwitchingCompany: boolean;
  companyModalMode: 'MANAGE' | 'CREATE' | 'EDIT' | null;
  companyNameInput: string;
  companyColorInput: string;
  companyCurrencyInput: CurrencyCode;
  companyError: string | null;
  deletingCompany: CompanyProfile | null;
  setCompanyModalMode: (mode: 'MANAGE' | 'CREATE' | 'EDIT' | null) => void;
  setCompanyNameInput: (val: string) => void;
  setCompanyColorInput: (val: string) => void;
  setCompanyCurrencyInput: (val: CurrencyCode) => void;
  setDeletingCompany: (c: CompanyProfile | null) => void;
  onOpenCreate: () => void;
  onOpenEdit: (c: CompanyProfile) => void;
  onSwitchCompany: (c: CompanyProfile) => void;
  onSubmitForm: () => void;
  onConfirmDelete: () => void;
}

export function CompanyManagerModals({
  companies,
  activeCompanyId,
  isSwitchingCompany,
  companyModalMode,
  companyNameInput,
  companyColorInput,
  companyCurrencyInput,
  companyError,
  deletingCompany,
  setCompanyModalMode,
  setCompanyNameInput,
  setCompanyColorInput,
  setCompanyCurrencyInput,
  setDeletingCompany,
  onOpenCreate,
  onOpenEdit,
  onSwitchCompany,
  onSubmitForm,
  onConfirmDelete,
}: CompanyManagerModalsProps) {
  const { t } = useI18n();

  return (
    <>
      {companyModalMode === 'MANAGE' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setCompanyModalMode(null)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-transfer" />
                <h4 className="text-sm font-bold text-slate-900">
                  {t('company.modalManageTitle')}
                </h4>
              </div>
              <button
                type="button"
                aria-label={t('app.close')}
                onClick={() => setCompanyModalMode(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
              {companies.map((c) => {
                const isActive = c.id === activeCompanyId;
                const displayName = getDisplayCompanyName(c, t('company.defaultName'));
                return (
                  <div
                    key={c.id}
                    data-testid={`company-row-${c.id}`}
                    className={`flex items-center justify-between gap-2 rounded-2xl px-3 py-2.5 ring-1 ${
                      isActive
                        ? 'bg-emerald-50/70 ring-emerald-200'
                        : 'bg-slate-50 ring-slate-200/80'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white"
                        style={{ backgroundColor: c.color }}
                      />
                      <span className="truncate text-xs font-bold text-slate-900">
                        {displayName}
                      </span>
                      {isActive && (
                        <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          {t('company.activeLabel')}
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {!isActive && (
                        <button
                          type="button"
                          data-testid={`company-switch-${c.id}`}
                          disabled={isSwitchingCompany}
                          onClick={() => onSwitchCompany(c)}
                          className="rounded-xl bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white active:scale-95 disabled:opacity-50"
                        >
                          {t('company.switchAction')}
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`company-edit-${c.id}`}
                        aria-label={t('app.edit')}
                        onClick={() => onOpenEdit(c)}
                        className="rounded-xl bg-white p-1.5 text-slate-600 ring-1 ring-slate-200 active:scale-95"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {companies.length > 1 && (
                        <button
                          type="button"
                          data-testid={`company-delete-${c.id}`}
                          aria-label={t('app.delete')}
                          onClick={() => setDeletingCompany(c)}
                          className="rounded-xl bg-white p-1.5 text-rose-500 ring-1 ring-rose-200 active:scale-95"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {companies.length < MAX_COMPANIES && (
              <button
                type="button"
                onClick={onOpenCreate}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white active:scale-[0.99]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('company.createBtn')}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {(companyModalMode === 'CREATE' || companyModalMode === 'EDIT') && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setCompanyModalMode(null)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {companyModalMode === 'CREATE'
                  ? t('company.modalCreateTitle')
                  : t('company.modalEditTitle')}
              </h4>
              <button
                type="button"
                aria-label={t('app.close')}
                onClick={() => setCompanyModalMode(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-500">
                  {t('company.nameLabel')}
                </label>
                <input
                  type="text"
                  data-testid="company-name-input"
                  maxLength={40}
                  value={companyNameInput}
                  onChange={(e) => setCompanyNameInput(e.target.value)}
                  placeholder={t('company.namePlaceholder')}
                  className="mt-1 w-full rounded-2xl bg-slate-50 px-3 py-2 text-xs font-semibold ring-1 ring-slate-200"
                />
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
                  {t('company.colorLabel')}
                </p>
                <div className="flex gap-2">
                  {COMPANY_COLORS.map((hex) => {
                    const selected = companyColorInput === hex;
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={hex}
                        onClick={() => setCompanyColorInput(hex)}
                        className={`flex h-7 w-7 items-center justify-center rounded-full transition ${
                          selected ? 'ring-2 ring-slate-900 ring-offset-2' : 'opacity-80'
                        }`}
                        style={{ backgroundColor: hex }}
                      >
                        {selected && <Check className="h-3.5 w-3.5 text-white" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {companyModalMode === 'CREATE' && (
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
                    {t('company.initialCurrencyLabel')}
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {CURRENCY_LIST.map((spec) => {
                      const selected = spec.code === companyCurrencyInput;
                      return (
                        <button
                          key={spec.code}
                          type="button"
                          data-testid={`company-curr-${spec.code}`}
                          onClick={() => setCompanyCurrencyInput(spec.code)}
                          className={`rounded-xl px-2 py-1.5 text-[11px] font-bold transition ${
                            selected
                              ? 'bg-transfer text-white shadow-sm'
                              : 'bg-slate-50 text-slate-700 ring-1 ring-slate-200'
                          }`}
                        >
                          {spec.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {companyError && <p className="text-xs font-medium text-expense">{companyError}</p>}

              <button
                type="button"
                data-testid="company-form-submit"
                disabled={isSwitchingCompany}
                onClick={onSubmitForm}
                className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                {t('app.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingCompany && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.cancel')}
            onClick={() => setDeletingCompany(null)}
            className="absolute inset-0 bg-slate-900/55"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <h4 className="text-sm font-bold text-slate-900">
              {t('company.deleteConfirmTitle', {
                name: getDisplayCompanyName(deletingCompany, t('company.defaultName')),
              })}
            </h4>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              {t('company.deleteConfirmBody', {
                name: getDisplayCompanyName(deletingCompany, t('company.defaultName')),
              })}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setDeletingCompany(null)}
                className="flex-1 rounded-2xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700"
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                data-testid="company-delete-confirm"
                disabled={isSwitchingCompany}
                onClick={onConfirmDelete}
                className="flex-1 rounded-2xl bg-expense py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                {t('company.deleteConfirmBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
