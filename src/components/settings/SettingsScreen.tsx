import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Globe,
  Sparkles,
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
import { APP_VERSION } from '../../domain/legalInfo';
import type { AccountType, AccountWithBalance, GraphicsQuality, ThemeMode } from '../../domain/types';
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
import { RecurringManagerCard } from '../recurring/RecurringBannerAndModal';
import {
  BackupRestoreCard,
  LegalCard,
  LegalModal,
  RestoreConfirmModal,
} from './BackupRestoreSection';
import { CategoryManagerCard } from './CategoryManagerCard';
import { CompanyManagerCard, CompanyManagerModals } from './CompanyManagerSection';
import { PinSecurityCard, PinSecurityModal } from './PinSecuritySection';
import { EditWalletModal, WalletManagerCard } from './WalletManagerSection';
import { GeminiSettingsCard } from './GeminiSettingsCard';

type PinModalMode = 'SETUP' | 'CHANGE' | 'DISABLE' | null;

export function SettingsScreen() {
  const allAccounts = useAppStore((s) => s.allAccounts);
  const settings = useAppStore((s) => s.settings);
  const pinEnabled = useAppStore((s) => s.pinEnabled);
  const setBooleanSetting = useAppStore((s) => s.setBooleanSetting);
  const setGraphicsQuality = useAppStore((s) => s.setGraphicsQuality);
  const setThemeMode = useAppStore((s) => s.setThemeMode);
  const setBiometricEnabled = useAppStore((s) => s.setBiometricEnabled);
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
  const { t, language, currency, localizeAccountName } = useI18n();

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
        <CompanyManagerCard
          companies={companies}
          activeCompany={activeCompany}
          activeCompanyDisplayName={activeCompanyDisplayName}
          currentCurrencySpec={currentCurrencySpec}
          isSwitchingCompany={isSwitchingCompany}
          onOpenManage={() => setCompanyModalMode('MANAGE')}
          onOpenCreate={openCreateCompanyModal}
        />

        <WalletManagerCard
          allAccounts={allAccounts}
          hideBalance={settings.hideBalance}
          showAddForm={showAddForm}
          name={name}
          type={type}
          initialBalanceText={initialBalanceText}
          errorMsg={errorMsg}
          onToggleAddForm={() => setShowAddForm(!showAddForm)}
          setName={setName}
          setType={setType}
          setInitialBalanceText={setInitialBalanceText}
          onCreateWallet={() => void handleCreateWallet()}
          onOpenEditWallet={openEditWallet}
          onToggleArchiveWallet={(id, archived) => void toggleArchiveWallet(id, archived)}
        />

        <RecurringManagerCard />

        <CategoryManagerCard />

        <BackupRestoreCard
          fileInputRef={fileInputRef}
          onExportJson={() => void handleExportJson()}
          onExportCsv={() => void handleExportCsv()}
          onSelectRestoreFile={(e) => void handleSelectRestoreFile(e)}
        />

        <PinSecurityCard
          pinEnabled={pinEnabled}
          biometricEnabled={settings.biometricEnabled}
          onToggleBiometric={(val) => void setBiometricEnabled(val)}
          onOpenPinModal={openPinModal}
        />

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

            <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200/70">
              <span className="text-xs font-semibold text-slate-800">
                {t('settings.themeLabel')}
              </span>
              <select
                data-testid="theme-mode-select"
                value={settings.themeMode}
                onChange={(e) => void setThemeMode(e.target.value as ThemeMode)}
                className="rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-slate-900 ring-1 ring-slate-200"
              >
                <option value="SYSTEM">{t('settings.theme.SYSTEM')}</option>
                <option value="LIGHT">{t('settings.theme.LIGHT')}</option>
                <option value="DARK">{t('settings.theme.DARK')}</option>
                <option value="OFFICE_SYNC">{t('settings.theme.OFFICE_SYNC')}</option>
              </select>
            </div>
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

        <LegalCard
          onOpenPrivacy={() => setLegalModalMode('PRIVACY')}
          onOpenLicenses={() => setLegalModalMode('LICENSES')}
        />

        <p className="pt-1 text-center text-[11px] font-medium text-slate-400">
          {t('settings.versionFooter', { version: APP_VERSION })}
        </p>
      </div>

      <EditWalletModal
        editingWallet={editingWallet}
        editWalletName={editWalletName}
        editWalletInitial={editWalletInitial}
        errorMsg={errorMsg}
        setEditWalletName={setEditWalletName}
        setEditWalletInitial={setEditWalletInitial}
        onClose={() => setEditingWallet(null)}
        onSave={() => void handleUpdateWallet()}
      />

      <RestoreConfirmModal
        visible={Boolean(pendingRestoreJson)}
        activeCompanyDisplayName={activeCompanyDisplayName}
        onCancel={() => setPendingRestoreJson(null)}
        onConfirm={() => void confirmRestore()}
      />

      <PinSecurityModal
        pinMode={pinMode}
        pinOld={pinOld}
        pinNew={pinNew}
        pinConfirm={pinConfirm}
        pinError={pinError}
        setPinOld={setPinOld}
        setPinNew={setPinNew}
        setPinConfirm={setPinConfirm}
        onClose={() => setPinMode(null)}
        onSubmit={() => void handlePinSubmit()}
      />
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
      <CompanyManagerModals
        companies={companies}
        activeCompanyId={activeCompanyId}
        isSwitchingCompany={isSwitchingCompany}
        companyModalMode={companyModalMode}
        companyNameInput={companyNameInput}
        companyColorInput={companyColorInput}
        companyCurrencyInput={companyCurrencyInput}
        companyError={companyError}
        deletingCompany={deletingCompany}
        setCompanyModalMode={setCompanyModalMode}
        setCompanyNameInput={setCompanyNameInput}
        setCompanyColorInput={setCompanyColorInput}
        setCompanyCurrencyInput={setCompanyCurrencyInput}
        setDeletingCompany={setDeletingCompany}
        onOpenCreate={openCreateCompanyModal}
        onOpenEdit={openEditCompanyModal}
        onSwitchCompany={(c) => void handleSwitchCompany(c)}
        onSubmitForm={() => void handleSubmitCompanyForm()}
        onConfirmDelete={() => void handleConfirmDeleteCompany()}
      />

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

      <LegalModal legalModalMode={legalModalMode} onClose={() => setLegalModalMode(null)} />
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
