import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  Building2,
  Check,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Globe,
  KeyRound,
  Pencil,
  Plus,
  RotateCcw,
  Scale,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  COMPANY_COLORS,
  getDisplayCompanyName,
  MAX_COMPANIES,
  sanitizeCompanySlug,
  type CompanyProfile,
} from '../../domain/companyRegistry';
import { getTodayIsoDate } from '../../domain/formatters';
import {
  APP_VERSION,
  OPEN_SOURCE_LICENSES,
} from '../../domain/legalInfo';
import type { AccountType, AccountWithBalance, GraphicsQuality } from '../../domain/types';
import {
  CURRENCY_LIST,
  CURRENCY_SPECS,
  SUPPORTED_LANGUAGES,
  type CurrencyCode,
  type TranslationKey,
} from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore } from '../../store/useAppStore';
import { registerBackHandler } from '../../utils/backNavigation';
import { exportTextFile } from '../../utils/fileExport';
import { CategoryIcon } from '../common/CategoryIcon';
import { RecurringManagerCard } from '../recurring/RecurringBannerAndModal';
import { CategoryManagerCard } from './CategoryManagerCard';
import { GeminiSettingsCard } from './GeminiSettingsCard';

type PinModalMode = 'SETUP' | 'CHANGE' | 'DISABLE' | null;

export function SettingsScreen() {
  const allAccounts = useAppStore((s) => s.allAccounts);
  const settings = useAppStore((s) => s.settings);
  const pinEnabled = useAppStore((s) => s.pinEnabled);
  const setBooleanSetting = useAppStore((s) => s.setBooleanSetting);
  const setGraphicsQuality = useAppStore((s) => s.setGraphicsQuality);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const setCurrency = useAppStore((s) => s.setCurrency);
  const createWallet = useAppStore((s) => s.createWallet);
  const updateWallet = useAppStore((s) => s.updateWallet);
  const toggleArchiveWallet = useAppStore((s) => s.toggleArchiveWallet);
  const exportBackupJson = useAppStore((s) => s.exportBackupJson);
  const restoreBackupJson = useAppStore((s) => s.restoreBackupJson);
  const exportTransactionsCsv = useAppStore((s) => s.exportTransactionsCsv);
  const setupPin = useAppStore((s) => s.setupPin);
  const changePin = useAppStore((s) => s.changePin);
  const disablePin = useAppStore((s) => s.disablePin);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const companies = useAppStore((s) => s.companies);
  const activeCompanyId = useAppStore((s) => s.activeCompanyId);
  const isSwitchingCompany = useAppStore((s) => s.isSwitchingCompany);
  const switchCompany = useAppStore((s) => s.switchCompany);
  const createCompany = useAppStore((s) => s.createCompany);
  const updateCompany = useAppStore((s) => s.updateCompany);
  const deleteCompany = useAppStore((s) => s.deleteCompany);
  const { t, language, currency, formatMoney, localizeAccountName } = useI18n();

  const activeCompany =
    companies.find((c) => c.id === activeCompanyId) ?? companies[0] ?? null;
  const activeCompanyDisplayName = activeCompany
    ? getDisplayCompanyName(activeCompany, t('company.defaultName'))
    : t('company.defaultName');

  // Multi-Company Workspace modal state
  const [companyModalMode, setCompanyModalMode] = useState<'MANAGE' | 'CREATE' | 'EDIT' | null>(
    null
  );
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [companyNameInput, setCompanyNameInput] = useState('');
  const [companyColorInput, setCompanyColorInput] = useState<string>(COMPANY_COLORS[1]);
  const [companyCurrencyInput, setCompanyCurrencyInput] = useState<CurrencyCode>(currency);
  const [companyError, setCompanyError] = useState<string | null>(null);
  const [deletingCompany, setDeletingCompany] = useState<CompanyProfile | null>(null);

  // Add / Edit Wallet state
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('EWALLET');
  const [initialBalanceText, setInitialBalanceText] = useState('0');
  const [editingWallet, setEditingWallet] = useState<AccountWithBalance | null>(null);
  const [editWalletName, setEditWalletName] = useState('');
  const [editWalletInitial, setEditWalletInitial] = useState('0');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Backup & Restore state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingRestoreJson, setPendingRestoreJson] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    text: string;
    tone: 'ok' | 'err';
  } | null>(null);

  // Compact Language & Currency picker modal state
  const [localePickerMode, setLocalePickerMode] = useState<'LANGUAGE' | 'CURRENCY' | null>(null);
  const [graphicsPickerOpen, setGraphicsPickerOpen] = useState(false);
  const [legalModalMode, setLegalModalMode] = useState<'PRIVACY' | 'LICENSES' | null>(null);
  const currentLangOption =
    SUPPORTED_LANGUAGES.find((opt) => opt.code === language) ?? SUPPORTED_LANGUAGES[0];
  const currentCurrencySpec = CURRENCY_SPECS[currency];

  // PIN Modal state
  const [pinMode, setPinMode] = useState<PinModalMode>(null);
  const [pinOld, setPinOld] = useState('');
  const [pinNew, setPinNew] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const hasOpenModal = Boolean(
    legalModalMode ||
      deletingCompany ||
      companyModalMode ||
      editingWallet ||
      pendingRestoreJson ||
      pinMode ||
      localePickerMode ||
      graphicsPickerOpen
  );

  useEffect(() => {
    if (!hasOpenModal) return;
    return registerBackHandler(() => {
      if (legalModalMode) {
        setLegalModalMode(null);
        return true;
      }
      if (deletingCompany) {
        setDeletingCompany(null);
        return true;
      }
      if (companyModalMode) {
        setCompanyModalMode(null);
        return true;
      }
      if (editingWallet) {
        setEditingWallet(null);
        return true;
      }
      if (pendingRestoreJson) {
        setPendingRestoreJson(null);
        return true;
      }
      if (pinMode) {
        setPinMode(null);
        return true;
      }
      if (localePickerMode) {
        setLocalePickerMode(null);
        return true;
      }
      if (graphicsPickerOpen) {
        setGraphicsPickerOpen(false);
        return true;
      }
      return false;
    });
  }, [
    hasOpenModal,
    legalModalMode,
    deletingCompany,
    companyModalMode,
    editingWallet,
    pendingRestoreJson,
    pinMode,
    localePickerMode,
    graphicsPickerOpen,
  ]);

  const handleCreateWallet = async () => {
    setErrorMsg(null);
    const parsed = Number(initialBalanceText.replace(/\D/g, '') || '0');
    try {
      await createWallet({ name, type, initialBalance: parsed });
      setName('');
      setInitialBalanceText('0');
      setShowAddForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('settings.walletCreateErr'));
    }
  };

  const openEditWallet = (acc: AccountWithBalance) => {
    setEditingWallet(acc);
    setEditWalletName(localizeAccountName(acc.id, acc.name));
    setEditWalletInitial(String(acc.initialBalance));
    setErrorMsg(null);
  };

  const handleUpdateWallet = async () => {
    if (!editingWallet) return;
    const parsed = Number(editWalletInitial.replace(/[^\d-]/g, '') || '0');
    try {
      await updateWallet(editingWallet.id, {
        name: editWalletName,
        initialBalance: Number.isSafeInteger(parsed) ? parsed : 0,
      });
      setEditingWallet(null);
      setStatusMessage({ text: t('settings.walletUpdatedMsg'), tone: 'ok' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('settings.walletUpdateErr'));
    }
  };

  const getExportPrefix = () => {
    const hasCustomOrMulti = companies.length > 1 || Boolean(activeCompany?.name.trim());
    return hasCustomOrMulti
      ? `MyLittleCompany-${sanitizeCompanySlug(activeCompanyDisplayName)}`
      : 'MyLittleCompany';
  };

  const handleExportJson = async () => {
    try {
      const json = await exportBackupJson();
      const today = getTodayIsoDate();
      await exportTextFile(
        `${getExportPrefix()}-Backup-${today}.json`,
        json,
        'application/json;charset=utf-8'
      );
      setStatusMessage({ text: t('settings.exportJsonOk'), tone: 'ok' });
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : t('settings.exportJsonErr'),
        tone: 'err',
      });
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = await exportTransactionsCsv();
      const today = getTodayIsoDate();
      await exportTextFile(
        `${getExportPrefix()}-Ledger-${today}.csv`,
        csv,
        'text/csv;charset=utf-8'
      );
      setStatusMessage({ text: t('settings.exportCsvOk'), tone: 'ok' });
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : t('settings.exportCsvErr'),
        tone: 'err',
      });
    }
  };

  const openCreateCompanyModal = () => {
    const nextColor =
      COMPANY_COLORS.find((col) => !companies.some((c) => c.color === col)) ??
      COMPANY_COLORS[companies.length % COMPANY_COLORS.length];
    setEditingCompanyId(null);
    setCompanyNameInput('');
    setCompanyColorInput(nextColor);
    setCompanyCurrencyInput(currency);
    setCompanyError(null);
    setCompanyModalMode('CREATE');
  };

  const openEditCompanyModal = (company: CompanyProfile) => {
    setEditingCompanyId(company.id);
    setCompanyNameInput(getDisplayCompanyName(company, t('company.defaultName')));
    setCompanyColorInput(company.color);
    setCompanyError(null);
    setCompanyModalMode('EDIT');
  };

  const handleSubmitCompanyForm = async () => {
    setCompanyError(null);
    const trimmed = companyNameInput.trim();
    if (!trimmed) {
      setCompanyError(t('company.errNameRequired'));
      return;
    }
    try {
      if (companyModalMode === 'CREATE') {
        const created = await createCompany({
          name: trimmed,
          color: companyColorInput,
          currency: companyCurrencyInput,
        });
        setCompanyModalMode(null);
        setStatusMessage({
          text: t('company.createdToast', { name: created.name }),
          tone: 'ok',
        });
      } else if (companyModalMode === 'EDIT' && editingCompanyId) {
        await updateCompany(editingCompanyId, {
          name: trimmed,
          color: companyColorInput,
        });
        setCompanyModalMode(null);
        setStatusMessage({ text: t('company.updatedToast'), tone: 'ok' });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'MAX_COMPANIES_REACHED') {
        setCompanyError(t('company.errMaxReached', { max: MAX_COMPANIES }));
      } else if (msg === 'COMPANY_NAME_REQUIRED') {
        setCompanyError(t('company.errNameRequired'));
      } else {
        setCompanyError(msg || t('company.errNameRequired'));
      }
    }
  };

  const handleSwitchCompany = async (company: CompanyProfile) => {
    try {
      await switchCompany(company.id);
      setCompanyModalMode(null);
      const displayName = getDisplayCompanyName(company, t('company.defaultName'));
      setStatusMessage({
        text: t('company.switchedToast', { name: displayName }),
        tone: 'ok',
      });
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Error',
        tone: 'err',
      });
    }
  };

  const handleConfirmDeleteCompany = async () => {
    if (!deletingCompany) return;
    const targetName = getDisplayCompanyName(deletingCompany, t('company.defaultName'));
    try {
      await deleteCompany(deletingCompany.id);
      setDeletingCompany(null);
      setCompanyModalMode(null);
      setStatusMessage({
        text: t('company.deletedToast', { name: targetName }),
        tone: 'ok',
      });
    } catch (err) {
      setDeletingCompany(null);
      setStatusMessage({
        text:
          err instanceof Error && err.message === 'CANNOT_DELETE_LAST_COMPANY'
            ? t('company.errCannotDeleteLast')
            : err instanceof Error
              ? err.message
              : t('company.errCannotDeleteLast'),
        tone: 'err',
      });
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    setPendingRestoreJson(text);
  };

  const confirmRestore = async () => {
    if (!pendingRestoreJson) return;
    try {
      const res = await restoreBackupJson(pendingRestoreJson);
      setPendingRestoreJson(null);
      setStatusMessage({
        text: t('settings.restoreOk', { accounts: res.accountCount, txs: res.transactionCount }),
        tone: 'ok',
      });
    } catch (err) {
      setPendingRestoreJson(null);
      setStatusMessage({
        text: err instanceof Error ? err.message : t('settings.restoreErr'),
        tone: 'err',
      });
    }
  };

  const openPinModal = (mode: PinModalMode) => {
    setPinMode(mode);
    setPinOld('');
    setPinNew('');
    setPinConfirm('');
    setPinError(null);
  };

  const handlePinSubmit = async () => {
    setPinError(null);
    try {
      if (pinMode === 'SETUP') {
        if (pinNew !== pinConfirm) {
          setPinError(t('settings.pinMismatchErr'));
          return;
        }
        await setupPin(pinNew);
        setStatusMessage({ text: t('settings.pinSetupOk'), tone: 'ok' });
      } else if (pinMode === 'CHANGE') {
        if (pinNew !== pinConfirm) {
          setPinError(t('settings.pinMismatchErr'));
          return;
        }
        await changePin(pinOld, pinNew);
        setStatusMessage({ text: t('settings.pinChangeOk'), tone: 'ok' });
      } else if (pinMode === 'DISABLE') {
        await disablePin(pinOld);
        setStatusMessage({ text: t('settings.pinDisableOk'), tone: 'ok' });
      }
      setPinMode(null);
    } catch (err) {
      setPinError(err instanceof Error ? err.message : t('settings.pinFailErr'));
    }
  };

  return (
    <section className="flex flex-1 flex-col overflow-hidden px-3 pb-3">
      <div className="flex items-center justify-between pb-2">
        <button
          type="button"
          onClick={() => void setActiveTab('OFFICE')}
          className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200 active:scale-95"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t('app.backToOffice')}</span>
        </button>
        <h2 className="text-sm font-bold text-slate-800">{t('settings.title')}</h2>
      </div>

      {statusMessage && (
        <div
          className={`mb-2 rounded-2xl px-3 py-2 text-xs font-semibold ring-1 ${
            statusMessage.tone === 'ok'
              ? 'bg-emerald-50 text-income ring-emerald-200'
              : 'bg-rose-50 text-expense ring-rose-200'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto pb-4">
        {/* Multi-Company Workspace Card (Settings-only switcher & indicator) */}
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
              onClick={() => setCompanyModalMode('MANAGE')}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 transition active:scale-[0.99] disabled:opacity-50"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-transfer" />
              <span>{t('company.switchBtn')}</span>
            </button>

            <button
              type="button"
              data-testid="company-create-trigger"
              disabled={isSwitchingCompany || companies.length >= MAX_COMPANIES}
              onClick={openCreateCompanyModal}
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

        {/* Wallet Management */}
        <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">{t('settings.walletsTitle')}</h3>
            <button
              type="button"
              onClick={() => setShowAddForm(!showAddForm)}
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
                onClick={() => void handleCreateWallet()}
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
                      {formatMoney(acc.balance, { hidden: settings.hideBalance })}
                    </p>
                    {(acc.allocatedGoalAmount ?? 0) > 0 && (
                      <p className="text-[10px] font-medium text-amber-700">
                        {t('hud.available')}:{' '}
                        {formatMoney(acc.availableBalance ?? acc.balance, {
                          hidden: settings.hideBalance,
                        })}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditWallet(acc)}
                    aria-label={t('settings.editWalletAria')}
                    className="rounded-xl bg-white p-2 text-slate-500 ring-1 ring-slate-200 active:scale-95"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleArchiveWallet(acc.id, !acc.isArchived)}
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

        <RecurringManagerCard />

        <CategoryManagerCard />

        {/* Backup & CSV Export */}
        <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
          <h3 className="mb-2.5 text-sm font-bold text-slate-900">{t('settings.backupTitle')}</h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleExportJson()}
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
              onClick={() => void handleExportCsv()}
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
            onChange={(e) => void handleSelectRestoreFile(e)}
            className="hidden"
          />
        </div>

        {/* PIN Security */}
        <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-transfer" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">{t('settings.pinTitle')}</h3>
                <p className="text-[11px] text-slate-500">
                  {pinEnabled ? t('settings.pinEnabledDesc') : t('settings.pinDisabledDesc')}
                </p>
              </div>
            </div>

            {pinEnabled ? (
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => openPinModal('CHANGE')}
                  className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 ring-1 ring-slate-200"
                >
                  {t('settings.changePin')}
                </button>
                <button
                  type="button"
                  onClick={() => openPinModal('DISABLE')}
                  className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-bold text-expense ring-1 ring-rose-200"
                >
                  {t('settings.disablePin')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openPinModal('SETUP')}
                className="inline-flex items-center gap-1 rounded-xl bg-transfer px-3 py-1.5 text-xs font-bold text-white"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{t('settings.enablePin')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Experience Switches */}
        <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
          <h3 className="mb-2.5 text-sm font-bold text-slate-900">
            {t('settings.experienceTitle')}
          </h3>
          <div className="space-y-2">
            <ToggleRow
              label={t('settings.hideBalanceToggle')}
              checked={settings.hideBalance}
              onToggle={(val) => void setBooleanSetting('hide_balance', val)}
            />
            <ToggleRow
              label={t('settings.sfxToggle')}
              checked={settings.sfxEnabled}
              onToggle={(val) => void setBooleanSetting('sfx_enabled', val)}
            />
            <ToggleRow
              label={t('settings.bgmToggle')}
              checked={settings.bgmEnabled}
              onToggle={(val) => void setBooleanSetting('bgm_enabled', val)}
            />
            <button
              type="button"
              data-testid="graphics-picker-trigger"
              onClick={() => setGraphicsPickerOpen(true)}
              className="flex w-full items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70 transition active:scale-[0.99]"
            >
              <span className="text-xs font-semibold text-slate-800">
                {t('settings.graphicsLabel')}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-slate-900 shadow-sm ring-1 ring-slate-200/80">
                <span>{t(`settings.graphics.${settings.graphicsQuality}.title` as TranslationKey)}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </span>
            </button>
          </div>
        </div>

        {/* Compact Language & Currency Selector */}
        <div
          data-testid="settings-language-currency-card"
          className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80"
        >
          <div className="mb-2.5 flex items-center gap-2">
            <Globe className="h-4 w-4 text-transfer" />
            <h3 className="text-sm font-bold text-slate-900">
              {t('settings.languageCurrencyTitle')}
            </h3>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              data-testid="lang-picker-trigger"
              onClick={() => setLocalePickerMode('LANGUAGE')}
              className="flex w-full items-center justify-between rounded-2xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70 transition active:scale-[0.99]"
            >
              <span className="text-xs font-semibold text-slate-800">
                {t('settings.languageLabel')}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-slate-900 shadow-sm ring-1 ring-slate-200/80">
                <span>{currentLangOption.flag}</span>
                <span>{currentLangOption.nativeName}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </span>
            </button>

            <button
              type="button"
              data-testid="curr-picker-trigger"
              onClick={() => setLocalePickerMode('CURRENCY')}
              className="flex w-full items-center justify-between rounded-2xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70 transition active:scale-[0.99]"
            >
              <span className="text-xs font-semibold text-slate-800">
                {t('settings.currencyLabel')}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-transfer shadow-sm ring-1 ring-slate-200/80">
                <span>{currentCurrencySpec.label}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </span>
            </button>
          </div>

          <p className="mt-2.5 text-[10px] leading-relaxed text-slate-400">
            {t('settings.currencyDisclaimer')}
          </p>
        </div>

        {/* AI Receipt Scan (Gemini BYOK) */}
        <GeminiSettingsCard />

        {/* Legal & Privacy Card */}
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
              onClick={() => setLegalModalMode('PRIVACY')}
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
              onClick={() => setLegalModalMode('LICENSES')}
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

        <p className="pt-1 text-center text-[11px] font-medium text-slate-400">
          {t('settings.versionFooter', { version: APP_VERSION })}
        </p>
      </div>

      {/* Edit Wallet Modal */}
      {editingWallet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setEditingWallet(null)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">{t('settings.editWalletTitle')}</h4>
              <button type="button" onClick={() => setEditingWallet(null)}>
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
                onClick={() => void handleUpdateWallet()}
                className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
              >
                {t('app.saveChanges')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Confirmation Modal */}
      {pendingRestoreJson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.cancel')}
            onClick={() => setPendingRestoreJson(null)}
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
                onClick={() => setPendingRestoreJson(null)}
                className="flex-1 rounded-2xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700"
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void confirmRestore()}
                className="flex-1 rounded-2xl bg-expense py-2.5 text-xs font-bold text-white"
              >
                {t('settings.restoreConfirmBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PIN Setup / Change / Disable Modal */}
      {pinMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setPinMode(null)}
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
              <button type="button" onClick={() => setPinMode(null)}>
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
                onClick={() => void handlePinSubmit()}
                className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
              >
                {t('app.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Compact Language / Currency Picker Modal */}
      {localePickerMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setLocalePickerMode(null)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-xs rounded-3xl bg-white p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-transfer" />
                <h4 className="text-sm font-bold text-slate-900">
                  {localePickerMode === 'LANGUAGE'
                    ? t('settings.languageLabel')
                    : t('settings.currencyLabel')}
                </h4>
              </div>
              <button
                type="button"
                aria-label={t('app.close')}
                onClick={() => setLocalePickerMode(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              {localePickerMode === 'LANGUAGE'
                ? SUPPORTED_LANGUAGES.map((opt) => {
                    const selected = opt.code === language;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        data-testid={`lang-btn-${opt.code}`}
                        onClick={() => {
                          void setLanguage(opt.code);
                          setLocalePickerMode(null);
                        }}
                        className={`flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-xs font-bold transition active:scale-[0.99] ${
                          selected
                            ? 'bg-slate-900 text-white shadow-sm'
                            : 'bg-slate-50 text-slate-700 ring-1 ring-slate-200/80'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span>{opt.flag}</span>
                          <span>{opt.nativeName}</span>
                        </span>
                        {selected && <Check className="h-4 w-4 text-emerald-400" />}
                      </button>
                    );
                  })
                : CURRENCY_LIST.map((spec) => {
                    const selected = spec.code === currency;
                    return (
                      <button
                        key={spec.code}
                        type="button"
                        data-testid={`curr-btn-${spec.code}`}
                        onClick={() => {
                          void setCurrency(spec.code);
                          setLocalePickerMode(null);
                        }}
                        className={`flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-xs font-bold transition active:scale-[0.99] ${
                          selected
                            ? 'bg-transfer text-white shadow-sm'
                            : 'bg-slate-50 text-slate-700 ring-1 ring-slate-200/80'
                        }`}
                      >
                        <span>{spec.label}</span>
                        {selected && <Check className="h-4 w-4 text-white" />}
                      </button>
                    );
                  })}
            </div>
          </div>
        </div>
      )}
      {/* Company Switch / Manage Modal */}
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
                          onClick={() => void handleSwitchCompany(c)}
                          className="rounded-xl bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white active:scale-95 disabled:opacity-50"
                        >
                          {t('company.switchAction')}
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`company-edit-${c.id}`}
                        aria-label={t('app.edit')}
                        onClick={() => openEditCompanyModal(c)}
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
                onClick={openCreateCompanyModal}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white active:scale-[0.99]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('company.createBtn')}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Company Modal */}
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
                onClick={() => void handleSubmitCompanyForm()}
                className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                {t('app.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2-Step Company Delete Confirmation Modal */}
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
                onClick={() => void handleConfirmDeleteCompany()}
                className="flex-1 rounded-2xl bg-expense py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                {t('company.deleteConfirmBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compact 3D Graphics Quality Picker Modal */}
      {graphicsPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setGraphicsPickerOpen(false)}
            className="absolute inset-0 bg-slate-900/45"
          />
          <div className="relative z-10 w-full max-w-xs rounded-3xl bg-white p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-transfer" />
                <h4 className="text-sm font-bold text-slate-900">
                  {t('settings.graphicsLabel')}
                </h4>
              </div>
              <button
                type="button"
                aria-label={t('app.close')}
                onClick={() => setGraphicsPickerOpen(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              {(['LOW', 'BALANCED', 'HIGH'] as GraphicsQuality[]).map((level) => {
                const selected = level === settings.graphicsQuality;
                return (
                  <button
                    key={level}
                    type="button"
                    data-testid={`graphics-btn-${level}`}
                    onClick={() => {
                      void setGraphicsQuality(level);
                      setGraphicsPickerOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-left transition active:scale-[0.99] ${
                      selected
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'bg-slate-50 text-slate-800 ring-1 ring-slate-200/80'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold">
                        {t(`settings.graphics.${level}.title` as TranslationKey)}
                      </p>
                      <p
                        className={`mt-0.5 text-[10px] leading-snug ${
                          selected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {t(`settings.graphics.${level}.desc` as TranslationKey)}
                      </p>
                    </div>
                    {selected && <Check className="h-4 w-4 shrink-0 text-emerald-400" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Privacy Policy & Open-Source Licenses Modal */}
      {legalModalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setLegalModalMode(null)}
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
                onClick={() => setLegalModalMode(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {legalModalMode === 'PRIVACY' ? (
              <div className="max-h-80 space-y-2.5 overflow-y-auto pr-0.5 text-xs leading-relaxed text-slate-600">
                <div className="rounded-2xl bg-emerald-50/80 p-3 ring-1 ring-emerald-200/80">
                  <p className="font-bold text-emerald-900">
                    {t('settings.privacyOfflineTitle')}
                  </p>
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
              onClick={() => setLegalModalMode(null)}
              className="mt-3 w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white"
            >
              {t('app.close')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function ToggleRow({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onToggle(!checked)}
      className="flex w-full items-center justify-between rounded-2xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70"
    >
      <span className="text-xs font-semibold text-slate-800">{label}</span>
      <span
        className={`flex h-5 w-9 items-center rounded-full p-0.5 transition ${
          checked ? 'justify-end bg-income' : 'justify-start bg-slate-300'
        }`}
      >
        <span className="h-4 w-4 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  );
}
