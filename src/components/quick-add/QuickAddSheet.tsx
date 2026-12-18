import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Delete,
  Image as ImageIcon,
  Loader2,
  Minus,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  addDaysIso,
  formatNumberWithSep,
  getTodayIsoDate,
} from '../../domain/formatters';
import {
  analyzeReceiptWithProvider,
  getDeepSeekModelDisplayName,
} from '../../domain/deepseekReceiptService';
import {
  GeminiReceiptError,
  getGeminiModelDisplayName,
} from '../../domain/geminiReceiptService';
import type { ReceiptSource, TransactionType } from '../../domain/types';
import type { TranslationKey } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore } from '../../store/useAppStore';
import {
  captureReceiptPhoto,
  deleteReceiptFile,
  formatStorageBytes,
  getProviderApiKey,
  loadGeminiAiConfig,
  markDeepSeekModelCooldown,
  markModelCooldown,
  pickReceiptFromGallery,
  readReceiptImage,
  saveGeminiAiConfig,
  type AiProviderId,
  type GeminiAiConfig,
  type ReceiptCaptureResult,
} from '../../utils/receiptMedia';
import {
  CategoryIcon,
  CUSTOM_COLOR_OPTIONS,
  CUSTOM_ICON_OPTIONS,
} from '../common/CategoryIcon';
import { CameraPermissionGuideModal } from '../receipt/CameraPermissionGuideModal';
import { GeminiGuideModal } from '../receipt/GeminiGuideModal';
import { GeminiModelPickerModal } from '../receipt/GeminiModelPickerModal';
import { ReceiptLightboxModal } from '../receipt/ReceiptLightboxModal';
import { getGeminiErrorTranslationKey } from '../receipt/geminiErrorHelper';
import {
  applyKeypadAction,
  createInitialKeypadState,
  getDisplayAmount,
  getEffectiveAmount,
  getExpressionPreview,
  hasPendingOperator,
  type KeypadCalcState,
} from './amountKeypadEngine';

function buildMonthCalendarCells(monthKey: string): Array<string | null> {
  const [year, month] = monthKey.split('-').map(Number);
  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const leadingBlanks = (firstDay.getUTCDay() + 6) % 7; // Monday = 0
  const cells: Array<string | null> = [];
  for (let i = 0; i < leadingBlanks; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(`${monthKey}-${day.toString().padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function QuickAddSheet() {
  const isOpen = useAppStore((s) => s.quickAddOpen);
  const editingTx = useAppStore((s) => s.editingTransaction);
  const presetDate = useAppStore((s) => s.quickAddPresetDate);
  const accounts = useAppStore((s) => s.accounts);
  const categories = useAppStore((s) => s.categories);
  const settings = useAppStore((s) => s.settings);
  const closeQuickAdd = useAppStore((s) => s.closeQuickAdd);
  const saveTransaction = useAppStore((s) => s.saveTransaction);
  const removeTransaction = useAppStore((s) => s.removeTransaction);
  const createCategory = useAppStore((s) => s.createCategory);
  const getNoteSuggestions = useAppStore((s) => s.getNoteSuggestions);
  const {
    t,
    language,
    currency,
    currencySpec,
    formatMoney,
    localizeAccountName,
    localizeCategoryName,
  } = useI18n();

  const [txType, setTxType] = useState<TransactionType>('EXPENSE');
  const [calcState, setCalcState] = useState<KeypadCalcState>(() => createInitialKeypadState(0));
  const [accountId, setAccountId] = useState<string>('acc_cash');
  const [toAccountId, setToAccountId] = useState<string>('acc_bank');
  const [categoryId, setCategoryId] = useState<string>('cat_exp_food');
  const [txDate, setTxDate] = useState<string>(getTodayIsoDate());
  const [showMiniCalendar, setShowMiniCalendar] = useState(false);
  const [note, setNote] = useState<string>('');
  const [noteSuggestions, setNoteSuggestions] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState<string>(CUSTOM_COLOR_OPTIONS[0]);
  const [newCatIcon, setNewCatIcon] = useState<string>(CUSTOM_ICON_OPTIONS[8]);

  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [receiptSource, setReceiptSource] = useState<ReceiptSource | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [receiptBase64, setReceiptBase64] = useState<string | null>(null);
  const [receiptMimeType, setReceiptMimeType] = useState<string | null>(null);
  const [receiptSizeBytes, setReceiptSizeBytes] = useState<number | undefined>(undefined);
  const [aiConfig, setAiConfig] = useState<GeminiAiConfig>(() => loadGeminiAiConfig());
  const [autoScanOnAttach, setAutoScanOnAttach] = useState<boolean>(
    () => loadGeminiAiConfig().autoScanOnAttach
  );
  const [aiScanning, setAiScanning] = useState(false);
  const [scanningProvider, setScanningProvider] = useState<AiProviderId>('gemini');
  const [switchingModelLabel, setSwitchingModelLabel] = useState<string | null>(null);
  const [aiBanner, setAiBanner] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
    action?: 'GUIDE' | 'MODEL_PICKER';
  } | null>(null);
  const [showGeminiGuide, setShowGeminiGuide] = useState(false);
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [camPermGuide, setCamPermGuide] = useState<{ permanentlyDenied: boolean } | null>(null);
  const [showLightbox, setShowLightbox] = useState(false);

  const unsavedCameraUrisRef = useRef<Set<string>>(new Set());
  const scanAbortRef = useRef<AbortController | null>(null);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'EXPENSE'),
    [categories]
  );
  const incomeCategories = useMemo(
    () => categories.filter((c) => c.type === 'INCOME'),
    [categories]
  );

  useEffect(() => {
    if (isOpen) return;
    scanAbortRef.current?.abort();
    for (const orphanUri of unsavedCameraUrisRef.current) {
      void deleteReceiptFile(orphanUri, 'CAMERA').catch(() => undefined);
    }
    unsavedCameraUrisRef.current.clear();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setConfirmDelete(false);
    setSubmitting(false);
    setShowNewCat(false);
    setNewCatName('');
    setShowMiniCalendar(false);
    const freshAiConfig = loadGeminiAiConfig();
    setAiConfig(freshAiConfig);
    setAutoScanOnAttach(freshAiConfig.autoScanOnAttach);
    setScanningProvider(freshAiConfig.activeProvider);
    setAiScanning(false);
    setSwitchingModelLabel(null);
    setAiBanner(null);
    setShowGeminiGuide(false);
    setShowModelPicker(false);
    setCamPermGuide(null);
    setShowLightbox(false);
    unsavedCameraUrisRef.current.clear();

    if (editingTx) {
      setTxType(editingTx.type);
      setCalcState(createInitialKeypadState(editingTx.amount));
      setAccountId(editingTx.accountId);
      setToAccountId(
        editingTx.toAccountId ??
          accounts.find((a) => a.id !== editingTx.accountId)?.id ??
          'acc_bank'
      );
      setCategoryId(
        editingTx.categoryId ??
          (editingTx.type === 'INCOME'
            ? settings.lastIncomeCategoryId
            : settings.lastExpenseCategoryId)
      );
      setTxDate(editingTx.txDate);
      setNote(editingTx.note);
      setReceiptUri(editingTx.receiptUri ?? null);
      setReceiptSource(editingTx.receiptSource ?? null);
      setReceiptPreviewUrl(null);
      setReceiptBase64(null);
      setReceiptMimeType(null);
      setReceiptSizeBytes(undefined);
    } else {
      const defaultAcc =
        accounts.find((a) => a.id === settings.lastAccountId)?.id ??
        accounts[0]?.id ??
        'acc_cash';
      const defaultOtherAcc =
        accounts.find((a) => a.id !== defaultAcc)?.id ?? defaultAcc;
      setTxType('EXPENSE');
      setCalcState(createInitialKeypadState(0));
      setAccountId(defaultAcc);
      setToAccountId(defaultOtherAcc);
      setCategoryId(settings.lastExpenseCategoryId);
      setTxDate(presetDate ?? getTodayIsoDate());
      setNote('');
      setReceiptUri(null);
      setReceiptSource(null);
      setReceiptPreviewUrl(null);
      setReceiptBase64(null);
      setReceiptMimeType(null);
      setReceiptSizeBytes(undefined);
    }
  }, [isOpen, editingTx, presetDate, accounts, settings]);

  useEffect(() => {
    let active = true;
    if (!isOpen || !receiptUri || !receiptSource || receiptPreviewUrl) return;
    void readReceiptImage(receiptUri, receiptSource, 600)
      .then((res) => {
        if (!active || res.missing || !res.dataUrl) return;
        setReceiptPreviewUrl(res.dataUrl);
        if (res.base64) setReceiptBase64(res.base64);
        if (res.mimeType) setReceiptMimeType(res.mimeType);
        if (typeof res.sizeBytes === 'number') setReceiptSizeBytes(res.sizeBytes);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isOpen, receiptUri, receiptSource, receiptPreviewUrl]);

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!isOpen || txType === 'TRANSFER' || !categoryId) {
      setNoteSuggestions([]);
      return;
    }
    void getNoteSuggestions(categoryId, 6).then((items) => {
      if (active) setNoteSuggestions(items);
    });
    return () => {
      active = false;
    };
  }, [isOpen, txType, categoryId, getNoteSuggestions]);

  const calendarMonthKey = txDate.slice(0, 7);
  const calendarCells = useMemo(
    () => (showMiniCalendar ? buildMonthCalendarCells(calendarMonthKey) : []),
    [showMiniCalendar, calendarMonthKey]
  );

  const handleCloseSheet = useCallback(() => {
    scanAbortRef.current?.abort();
    for (const orphanUri of unsavedCameraUrisRef.current) {
      void deleteReceiptFile(orphanUri, 'CAMERA').catch(() => undefined);
    }
    unsavedCameraUrisRef.current.clear();
    closeQuickAdd();
  }, [closeQuickAdd]);

  const toggleAutoScanMode = () => {
    const next = !autoScanOnAttach;
    setAutoScanOnAttach(next);
    saveGeminiAiConfig({ autoScanOnAttach: next });
  };

  const runAiScan = async (
    base64Input: string | null = receiptBase64,
    mimeInput: string | null = receiptMimeType
  ) => {
    const config = loadGeminiAiConfig();
    setAiConfig(config);
    const activeProvider = config.activeProvider;
    const providerDisplayName =
      activeProvider === 'deepseek' ? t('ai.providerDeepSeek') : t('ai.providerGemini');

    if (!getProviderApiKey(config, activeProvider)) {
      setAiBanner({
        tone: 'warning',
        text: t('receipt.errMissingKeyProvider', { provider: providerDisplayName }),
        action: 'GUIDE',
      });
      setShowGeminiGuide(true);
      return;
    }

    let b64 = base64Input;
    let mime = mimeInput || 'image/jpeg';
    if (!b64 && receiptUri && receiptSource) {
      const loaded = await readReceiptImage(receiptUri, receiptSource, 1280).catch(() => ({
        missing: true as const,
      }));
      if (!loaded.missing && loaded.base64) {
        b64 = loaded.base64;
        mime = loaded.mimeType || mime;
        setReceiptBase64(b64);
        setReceiptMimeType(mime);
        if (loaded.dataUrl) setReceiptPreviewUrl(loaded.dataUrl);
      }
    }
    if (!b64) {
      setAiBanner({ tone: 'error', text: t('receipt.errParse') });
      return;
    }

    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;
    setAiScanning(true);
    setScanningProvider(activeProvider);
    setSwitchingModelLabel(null);
    setAiBanner(null);

    const resolveModelName = (id: string, provider: AiProviderId) =>
      provider === 'deepseek'
        ? getDeepSeekModelDisplayName(id, config.deepseekSyncedModels)
        : getGeminiModelDisplayName(id, config.syncedModels);

    try {
      const result = await analyzeReceiptWithProvider(
        {
          config,
          imageBase64: b64,
          mimeType: mime,
          categories,
          currency,
          language,
          todayIso: getTodayIsoDate(),
          onGeminiModelCooldown: (modelId) => {
            markModelCooldown(modelId);
          },
          onDeepSeekModelCooldown: (modelId) => {
            markDeepSeekModelCooldown(modelId);
          },
          onProviderSwitch: (_fromProv, toProv) => {
            setScanningProvider(toProv);
          },
          onModelSwitch: (_fromId, toId, toProvider) => {
            setSwitchingModelLabel(resolveModelName(toId, toProvider));
          },
        },
        undefined,
        controller.signal
      );

      setTxType(result.type);
      if (result.amount && result.amount > 0) {
        setCalcState(createInitialKeypadState(result.amount));
      }
      if (result.categoryId) {
        setCategoryId(result.categoryId);
      } else {
        const fallbackList =
          result.type === 'INCOME' ? incomeCategories : expenseCategories;
        if (!fallbackList.some((c) => c.id === categoryId)) {
          setCategoryId(fallbackList[0]?.id ?? '');
        }
      }
      if (result.txDate) {
        setTxDate(result.txDate);
      }
      if (result.note) {
        setNote(result.note);
      }

      if (result.amount && result.amount > 0) {
        const confLabel = t(
          `receipt.confidence.${result.confidence}` as TranslationKey
        );
        if (result.switchedFromProvider) {
          const fromLabel =
            result.switchedFromProvider === 'deepseek'
              ? t('ai.providerDeepSeek')
              : t('ai.providerGemini');
          const toLabel =
            result.usedProvider === 'deepseek'
              ? t('ai.providerDeepSeek')
              : t('ai.providerGemini');
          setAiBanner({
            tone: 'success',
            text: t('receipt.aiSwitchedProviderBanner', {
              from: fromLabel,
              to: toLabel,
              confidence: confLabel,
            }),
          });
        } else if (result.switchedFromModel) {
          setAiBanner({
            tone: 'success',
            text: t('receipt.aiSwitchedModelBanner', {
              from: resolveModelName(result.switchedFromModel, result.usedProvider),
              to: resolveModelName(result.usedModel, result.usedProvider),
              confidence: confLabel,
            }),
          });
        } else {
          setAiBanner({
            tone: 'success',
            text: t('receipt.aiFilledBanner', { confidence: confLabel }),
          });
        }
      } else {
        setAiBanner({ tone: 'warning', text: t('receipt.aiPartialBanner') });
      }
    } catch (err) {
      const code = err instanceof GeminiReceiptError ? err.code : 'UNKNOWN';
      const errText =
        code === 'MISSING_KEY'
          ? t('receipt.errMissingKeyProvider', { provider: providerDisplayName })
          : code === 'INVALID_KEY'
            ? t('receipt.errInvalidKeyProvider', { provider: providerDisplayName })
            : t(getGeminiErrorTranslationKey(code));
      setAiBanner({
        tone: code === 'ABORTED' ? 'warning' : 'error',
        text: errText,
        action:
          code === 'INVALID_KEY' || code === 'MISSING_KEY'
            ? 'GUIDE'
            : code === 'QUOTA_EXCEEDED' ||
                code === 'INSUFFICIENT_BALANCE' ||
                code === 'MODEL_UNAVAILABLE' ||
                code === 'VISION_UNSUPPORTED' ||
                code === 'SERVICE_OVERLOADED' ||
                code === 'TIMEOUT'
              ? 'MODEL_PICKER'
              : undefined,
      });
    } finally {
      if (scanAbortRef.current === controller) {
        scanAbortRef.current = null;
      }
      setSwitchingModelLabel(null);
      setAiScanning(false);
    }
  };

  const applyCapturedReceipt = async (res: ReceiptCaptureResult) => {
    if (res.permissionDenied) {
      setCamPermGuide({ permanentlyDenied: Boolean(res.permanentlyDenied) });
      return;
    }
    if (res.cancelled || !res.uri || !res.source) return;

    if (
      receiptSource === 'CAMERA' &&
      receiptUri &&
      receiptUri !== res.uri &&
      unsavedCameraUrisRef.current.has(receiptUri)
    ) {
      unsavedCameraUrisRef.current.delete(receiptUri);
      void deleteReceiptFile(receiptUri, 'CAMERA').catch(() => undefined);
    }

    if (res.source === 'CAMERA') {
      unsavedCameraUrisRef.current.add(res.uri);
    }

    const mime = res.mimeType || (res.source === 'CAMERA' ? 'image/webp' : 'image/jpeg');
    const preview = res.base64 ? `data:${mime};base64,${res.base64}` : null;
    const aiPayloadB64 = res.aiBase64 ?? res.base64 ?? null;
    const aiPayloadMime = res.aiMimeType ?? mime;

    setReceiptUri(res.uri);
    setReceiptSource(res.source);
    setReceiptPreviewUrl(preview);
    setReceiptBase64(aiPayloadB64);
    setReceiptMimeType(aiPayloadMime);
    setReceiptSizeBytes(res.sizeBytes);
    setShowLightbox(false);

    if (!autoScanOnAttach) {
      setAiBanner({ tone: 'warning', text: t('receipt.attachedManualBanner') });
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setAiBanner({ tone: 'warning', text: t('receipt.attachedOfflineBanner') });
      return;
    }

    if (editingTx) {
      setAiBanner({ tone: 'warning', text: t('receipt.attachedManualBanner') });
      return;
    }

    if (aiPayloadB64) {
      await runAiScan(aiPayloadB64, aiPayloadMime);
    }
  };

  const handleCaptureCamera = async () => {
    const config = loadGeminiAiConfig();
    const res = await captureReceiptPhoto(config.compressionMode).catch(() => ({
      cancelled: true as const,
    }));
    await applyCapturedReceipt(res);
  };

  const handlePickGallery = async () => {
    const res = await pickReceiptFromGallery().catch(() => ({
      cancelled: true as const,
    }));
    await applyCapturedReceipt(res);
  };

  const handleDetachReceipt = () => {
    scanAbortRef.current?.abort();
    if (
      receiptSource === 'CAMERA' &&
      receiptUri &&
      unsavedCameraUrisRef.current.has(receiptUri)
    ) {
      unsavedCameraUrisRef.current.delete(receiptUri);
      void deleteReceiptFile(receiptUri, 'CAMERA').catch(() => undefined);
    }
    setReceiptUri(null);
    setReceiptSource(null);
    setReceiptPreviewUrl(null);
    setReceiptBase64(null);
    setReceiptMimeType(null);
    setReceiptSizeBytes(undefined);
    setAiBanner(null);
    setShowLightbox(false);
  };

  if (!isOpen) return null;

  const activeCategories = txType === 'INCOME' ? incomeCategories : expenseCategories;
  const displayAmount = getDisplayAmount(calcState);
  const effectiveAmount = getEffectiveAmount(calcState);
  const exprPreview = getExpressionPreview(calcState, currency);
  const pendingOp = hasPendingOperator(calcState);

  const handleTypeSwitch = (nextType: TransactionType) => {
    setTxType(nextType);
    setErrorMsg(null);
    if (nextType === 'EXPENSE') {
      setCategoryId(
        expenseCategories.find((c) => c.id === settings.lastExpenseCategoryId)?.id ??
          expenseCategories[0]?.id ??
          ''
      );
    } else if (nextType === 'INCOME') {
      setCategoryId(
        incomeCategories.find((c) => c.id === settings.lastIncomeCategoryId)?.id ??
          incomeCategories[0]?.id ??
          ''
      );
    } else if (toAccountId === accountId) {
      const other = accounts.find((a) => a.id !== accountId);
      if (other) setToAccountId(other.id);
    }
  };

  const dispatchKeypad = (action: Parameters<typeof applyKeypadAction>[1]) => {
    setErrorMsg(null);
    setCalcState((prev) => applyKeypadAction(prev, action));
  };

  const handleSave = async () => {
    const finalAmount = effectiveAmount;
    if (finalAmount <= 0) {
      setErrorMsg(t('quickAdd.errAmount'));
      return;
    }
    if (txType === 'TRANSFER' && accountId === toAccountId) {
      setErrorMsg(t('quickAdd.errSameWallet'));
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    const savedNewCameraUri =
      receiptSource === 'CAMERA' && receiptUri && unsavedCameraUrisRef.current.has(receiptUri)
        ? receiptUri
        : null;
    if (savedNewCameraUri) {
      unsavedCameraUrisRef.current.delete(savedNewCameraUri);
    }
    try {
      await saveTransaction(
        {
          type: txType,
          amount: finalAmount,
          categoryId: txType === 'TRANSFER' ? null : categoryId,
          accountId,
          toAccountId: txType === 'TRANSFER' ? toAccountId : null,
          txDate,
          note,
          receiptUri,
          receiptSource,
        },
        editingTx?.id
      );
      for (const uri of unsavedCameraUrisRef.current) {
        if (uri !== receiptUri) {
          void deleteReceiptFile(uri, 'CAMERA').catch(() => undefined);
        }
      }
      unsavedCameraUrisRef.current.clear();
    } catch (err) {
      if (savedNewCameraUri) {
        unsavedCameraUrisRef.current.add(savedNewCameraUri);
      }
      setErrorMsg(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTx) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSubmitting(true);
    try {
      await removeTransaction(editingTx.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('quickAdd.errSaveFailed'));
      setSubmitting(false);
    }
  };

  const today = getTodayIsoDate();
  const amountColor =
    txType === 'INCOME'
      ? 'text-income'
      : txType === 'EXPENSE'
        ? 'text-expense'
        : 'text-transfer';
  const [calYear, calMonth] = calendarMonthKey.split('-');
  const weekdayHeaders = [
    t('quickAdd.weekday.mon'),
    t('quickAdd.weekday.tue'),
    t('quickAdd.weekday.wed'),
    t('quickAdd.weekday.thu'),
    t('quickAdd.weekday.fri'),
    t('quickAdd.weekday.sat'),
    t('quickAdd.weekday.sun'),
  ];

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end">
      {/* Backdrop */}
      <button
        type="button"
        aria-label={t('app.close')}
        onClick={handleCloseSheet}
        className="absolute inset-0 bg-slate-900/45 backdrop-blur-[1px]"
      />

      {/* Ergonomic 3-Tier Bottom Sheet (Fixed Top + Scrollable Middle + Fixed 4x4 Numpad) */}
      <div
        className="relative z-10 flex h-[90vh] max-h-[90vh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl"
        style={{ paddingBottom: 'calc(var(--sab) + 8px)' }}
      >
        {/* TIER 1 — FIXED HEADER & AMOUNT DISPLAY */}
        <div className="shrink-0 border-b border-slate-100 bg-white px-4 pb-2.5 pt-3">
          <div className="flex items-center justify-between">
            <div className="flex flex-1 gap-1 rounded-2xl bg-slate-100 p-1">
              {(
                [
                  {
                    id: 'EXPENSE',
                    label: t('quickAdd.expense'),
                    activeClass: 'bg-expense text-white shadow-sm',
                  },
                  {
                    id: 'INCOME',
                    label: t('quickAdd.income'),
                    activeClass: 'bg-income text-white shadow-sm',
                  },
                  {
                    id: 'TRANSFER',
                    label: t('quickAdd.transfer'),
                    activeClass: 'bg-transfer text-white shadow-sm',
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTypeSwitch(tab.id)}
                  className={`flex-1 rounded-xl py-1.5 text-xs font-semibold transition ${
                    txType === tab.id ? tab.activeClass : 'text-slate-600'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCloseSheet}
              aria-label={t('app.close')}
              className="ml-2 rounded-full bg-slate-100 p-2 text-slate-500 active:scale-95"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Fixed Large Amount Readout */}
          <div className="mt-2.5 rounded-2xl bg-slate-50 px-3.5 py-2 text-right ring-1 ring-slate-200/80">
            {exprPreview && (
              <div
                data-testid="keypad-expression-preview"
                className="text-xs font-semibold text-slate-500"
              >
                {exprPreview}
              </div>
            )}
            <div className={`text-3xl font-extrabold tracking-tight ${amountColor}`}>
              {currencySpec.position === 'prefix' && (
                <span className="mr-0.5 text-xl font-bold text-slate-500">
                  {currencySpec.symbol}
                </span>
              )}
              {formatNumberWithSep(displayAmount, currencySpec.thousandSep)}
              {currencySpec.position === 'suffix' && (
                <span className="ml-1 text-lg font-semibold text-slate-500">
                  {currencySpec.symbol}
                </span>
              )}
            </div>
          </div>

          {/* Quick Amount Chips */}
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
            {currencySpec.quickChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => dispatchKeypad({ type: 'QUICK_ADD', amount: chip.amount })}
                className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/70 transition active:scale-95"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {errorMsg && (
            <p className="mt-2 rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-expense">
              {errorMsg}
            </p>
          )}
        </div>

        {/* TIER 2 — INDEPENDENTLY SCROLLABLE MIDDLE OPTIONS */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3">
          {/* AI Receipt Scan & Smart Attachment */}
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
                    setShowModelPicker(true);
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
                  onClick={toggleAutoScanMode}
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
                  onClick={() => void handleCaptureCamera()}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-xs font-bold text-slate-800 shadow-sm ring-1 ring-slate-200 active:scale-95 disabled:opacity-50"
                >
                  <Camera className="h-3.5 w-3.5 text-transfer" />
                  <span>{t('receipt.cameraBtn')}</span>
                </button>
                <button
                  type="button"
                  data-testid="receipt-gallery-btn"
                  disabled={aiScanning}
                  onClick={() => void handlePickGallery()}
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
                  onClick={() => setShowLightbox(true)}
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
                        onClick={() => scanAbortRef.current?.abort()}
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
                        onClick={() => void runAiScan()}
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
                        onClick={() => void handleCaptureCamera()}
                        className="inline-flex items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 active:scale-95"
                      >
                        <Camera className="h-3 w-3" />
                        <span>{t('receipt.changeBtn')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePickGallery()}
                        className="inline-flex items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 active:scale-95"
                      >
                        <ImageIcon className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('receipt.removeBtn')}
                        onClick={handleDetachReceipt}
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
                    ? () => setShowGeminiGuide(true)
                    : aiBanner.action === 'MODEL_PICKER'
                      ? () => setShowModelPicker(true)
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

          {/* Wallet Selector */}
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {txType === 'TRANSFER' ? t('quickAdd.fromWallet') : t('quickAdd.selectWallet')}
            </p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {accounts.map((acc) => {
                const selected = acc.id === accountId;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      setAccountId(acc.id);
                      if (txType === 'TRANSFER' && toAccountId === acc.id) {
                        const other = accounts.find((a) => a.id !== acc.id);
                        if (other) setToAccountId(other.id);
                      }
                    }}
                    className={`flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-left ring-1 transition active:scale-95 ${
                      selected
                        ? 'bg-slate-900 text-white ring-slate-900'
                        : 'bg-slate-50 text-slate-700 ring-slate-200'
                    }`}
                  >
                    <CategoryIcon name={acc.icon} className="h-4 w-4" />
                    <div>
                      <div className="text-xs font-semibold leading-tight">
                        {localizeAccountName(acc.id, acc.name)}
                      </div>
                      <div
                        className={`text-[10px] ${
                          selected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {formatMoney(acc.balance, { hidden: settings.hideBalance })}
                      </div>
                      {(acc.allocatedGoalAmount ?? 0) > 0 && (
                        <div
                          className={`text-[9px] font-medium ${
                            selected ? 'text-amber-300' : 'text-amber-600'
                          }`}
                        >
                          {t('hud.available')}:{' '}
                          {formatMoney(acc.availableBalance ?? acc.balance, {
                            hidden: settings.hideBalance,
                          })}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Destination Wallet in Transfer mode OR Category Grid */}
          {txType === 'TRANSFER' ? (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t('quickAdd.toWallet')}
              </p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {accounts
                  .filter((a) => a.id !== accountId)
                  .map((acc) => {
                    const selected = acc.id === toAccountId;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => setToAccountId(acc.id)}
                        className={`flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-left ring-1 transition active:scale-95 ${
                          selected
                            ? 'bg-transfer text-white ring-transfer'
                            : 'bg-slate-50 text-slate-700 ring-slate-200'
                        }`}
                      >
                        <CategoryIcon name={acc.icon} className="h-4 w-4" />
                        <div>
                          <div className="text-xs font-semibold leading-tight">
                            {localizeAccountName(acc.id, acc.name)}
                          </div>
                          <div
                            className={`text-[10px] ${
                              selected ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            {formatMoney(acc.balance, { hidden: settings.hideBalance })}
                          </div>
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          ) : (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t('quickAdd.selectCategory')}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {activeCategories.map((cat) => {
                  const selected = cat.id === categoryId;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(cat.id)}
                      className={`flex items-center gap-1.5 rounded-2xl px-2.5 py-2 text-left ring-1 transition active:scale-95 ${
                        selected
                          ? 'bg-slate-900 text-white ring-slate-900'
                          : 'bg-slate-50 text-slate-700 ring-slate-200/80'
                      }`}
                    >
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: cat.color }}
                      >
                        <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate text-[11px] font-semibold">
                        {localizeCategoryName(cat.id, cat.name)}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setShowNewCat(!showNewCat)}
                  className="flex items-center justify-center gap-1 rounded-2xl border border-dashed border-slate-300 bg-white px-2.5 py-2 text-[11px] font-bold text-slate-600 active:scale-95"
                >
                  <span className="truncate">{t('quickAdd.addCategory')}</span>
                </button>
              </div>

              {showNewCat && (
                <div className="mt-2 space-y-2 rounded-2xl bg-slate-50 p-2.5 ring-1 ring-slate-200">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder={t('quickAdd.newCategoryPlaceholder')}
                      maxLength={40}
                      className="flex-1 rounded-xl bg-white px-2.5 py-1.5 text-xs text-slate-900 ring-1 ring-slate-200"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg(null);
                        try {
                          const catType = txType === 'INCOME' ? 'INCOME' : 'EXPENSE';
                          const created = await createCategory({
                            name: newCatName,
                            type: catType,
                            color: newCatColor,
                            icon: newCatIcon,
                          });
                          setCategoryId(created.id);
                          setNewCatName('');
                          setShowNewCat(false);
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error ? err.message : t('quickAdd.errSaveFailed')
                          );
                        }
                      }}
                      className="rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white"
                    >
                      {t('app.add')}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CUSTOM_COLOR_OPTIONS.slice(0, 6).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewCatColor(c)}
                        aria-label={`Color ${c}`}
                        className={`h-5 w-5 rounded-full ${
                          newCatColor === c ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <span className="mx-0.5 text-slate-300">|</span>
                    {CUSTOM_ICON_OPTIONS.slice(0, 6).map((ic) => (
                      <button
                        key={ic}
                        type="button"
                        onClick={() => setNewCatIcon(ic)}
                        aria-label={`Icon ${ic}`}
                        className={`flex h-6 w-6 items-center justify-center rounded-lg ring-1 ${
                          newCatIcon === ic
                            ? 'bg-slate-900 text-white ring-slate-900'
                            : 'bg-white text-slate-600 ring-slate-200'
                        }`}
                      >
                        <CategoryIcon name={ic} className="h-3 w-3" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Smart Date Picker + Mini Calendar & Note Input */}
          <div>
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-5 flex items-center justify-between rounded-2xl bg-slate-50 px-1 py-1.5 ring-1 ring-slate-200">
                <button
                  type="button"
                  aria-label="<"
                  onClick={() => setTxDate(addDaysIso(txDate, -1))}
                  className="rounded-xl p-1 text-slate-600 active:bg-slate-200"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowMiniCalendar((v) => !v)}
                  aria-label={t('quickAdd.dateLabel')}
                  className="inline-flex items-center gap-1 rounded-xl px-1.5 py-0.5 text-[11px] font-semibold text-slate-800 active:bg-slate-200"
                >
                  <CalendarDays className="h-3.5 w-3.5 text-transfer" />
                  <span>
                    {txDate === today ? t('app.today') : txDate.slice(5).split('-').reverse().join('/')}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label=">"
                  onClick={() => setTxDate(addDaysIso(txDate, 1))}
                  className="rounded-xl p-1 text-slate-600 active:bg-slate-200"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('quickAdd.notePlaceholder')}
                maxLength={120}
                className="col-span-7 rounded-2xl bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-transfer"
              />
            </div>

            {showMiniCalendar && (
              <div className="mt-2 rounded-2xl bg-slate-50 p-2.5 ring-1 ring-slate-200">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-700">
                  <span>
                    {t('reports.monthShortLabel', { month: Number(calMonth), year: calYear })}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTxDate(today);
                      setShowMiniCalendar(false);
                    }}
                    className="rounded-lg bg-white px-2 py-0.5 text-[10px] font-bold text-transfer ring-1 ring-slate-200"
                  >
                    {t('app.today')}
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center">
                  {weekdayHeaders.map((wd) => (
                    <div key={wd} className="text-[10px] font-semibold text-slate-400">
                      {wd}
                    </div>
                  ))}
                  {calendarCells.map((cellDate, idx) =>
                    cellDate ? (
                      <button
                        key={cellDate}
                        type="button"
                        onClick={() => {
                          setTxDate(cellDate);
                          setShowMiniCalendar(false);
                        }}
                        className={`rounded-lg py-1 text-[11px] font-semibold transition active:scale-95 ${
                          cellDate === txDate
                            ? 'bg-slate-900 text-white'
                            : cellDate === today
                              ? 'bg-blue-50 text-transfer ring-1 ring-blue-200'
                              : 'bg-white text-slate-700'
                        }`}
                      >
                        {Number(cellDate.slice(8, 10))}
                      </button>
                    ) : (
                      <div key={`blank_${idx}`} />
                    )
                  )}
                </div>
              </div>
            )}

            {/* 1-Tap Note Suggestions */}
            {txType !== 'TRANSFER' && noteSuggestions.length > 0 && (
              <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                {noteSuggestions.map((sugg) => (
                  <button
                    key={sugg}
                    type="button"
                    onClick={() => setNote(sugg)}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition active:scale-95 ${
                      note === sugg
                        ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
                        : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200/70'
                    }`}
                  >
                    {sugg}
                  </button>
                ))}
              </div>
            )}
          </div>

          {editingTx && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleDelete()}
              className={`flex w-full items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-bold transition active:scale-[0.99] ${
                confirmDelete
                  ? 'bg-expense text-white'
                  : 'bg-rose-50 text-expense ring-1 ring-rose-200'
              }`}
            >
              <Trash2 className="h-4 w-4" />
              <span>{confirmDelete ? t('quickAdd.deleteConfirm') : t('quickAdd.deleteBtn')}</span>
            </button>
          )}
        </div>

        {/* TIER 3 — FIXED LARGE 4x4 ERGONOMIC KEYPAD AT BOTTOM */}
        <div className="shrink-0 border-t border-slate-200 bg-slate-100/95 px-3 pt-2.5">
          <div className="grid grid-cols-4 gap-2">
            {/* Row 1: 1 | 2 | 3 | Backspace */}
            {['1', '2', '3'].map((d) => (
              <NumpadKey
                key={d}
                label={d}
                onClick={() => dispatchKeypad({ type: 'DIGIT', digit: d })}
              />
            ))}
            <button
              type="button"
              onClick={() => dispatchKeypad({ type: 'BACKSPACE' })}
              aria-label={t('quickAdd.backspaceAria')}
              className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-slate-300 bg-slate-200/90 text-slate-700 shadow-sm active:translate-y-0.5 active:bg-slate-300"
            >
              <Delete className="h-5 w-5" />
            </button>

            {/* Row 2: 4 | 5 | 6 | Lưu (or "=" when expression pending) */}
            {['4', '5', '6'].map((d) => (
              <NumpadKey
                key={d}
                label={d}
                onClick={() => dispatchKeypad({ type: 'DIGIT', digit: d })}
              />
            ))}
            {pendingOp ? (
              <button
                type="button"
                aria-label={t('quickAdd.evaluate')}
                onClick={() => dispatchKeypad({ type: 'EVALUATE' })}
                className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-amber-700 bg-gradient-to-br from-amber-500 to-orange-500 text-2xl font-extrabold text-white shadow-sm transition active:translate-y-0.5 active:scale-95"
              >
                =
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSave()}
                className={`flex h-[52px] items-center justify-center rounded-2xl border-b-2 text-base font-extrabold text-white shadow-sm transition active:translate-y-0.5 active:scale-95 disabled:opacity-60 ${
                  txType === 'INCOME'
                    ? 'border-emerald-700 bg-gradient-to-br from-emerald-500 to-teal-600'
                    : txType === 'EXPENSE'
                      ? 'border-rose-700 bg-gradient-to-br from-rose-500 to-pink-600'
                      : 'border-blue-700 bg-gradient-to-br from-blue-500 to-indigo-600'
                }`}
              >
                {submitting ? '...' : t('quickAdd.save')}
              </button>
            )}

            {/* Row 3: 7 | 8 | 9 | + */}
            {['7', '8', '9'].map((d) => (
              <NumpadKey
                key={d}
                label={d}
                onClick={() => dispatchKeypad({ type: 'DIGIT', digit: d })}
              />
            ))}
            <button
              type="button"
              aria-label={t('quickAdd.plusAria')}
              onClick={() => dispatchKeypad({ type: 'OPERATOR', operator: '+' })}
              className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-blue-200 bg-blue-50 text-transfer shadow-sm active:translate-y-0.5 active:bg-blue-100"
            >
              <Plus className="h-5 w-5 stroke-[2.5]" />
            </button>

            {/* Row 4: C | 0 | 000 or 00 | - */}
            <button
              type="button"
              aria-label={t('quickAdd.clearAria')}
              onClick={() => dispatchKeypad({ type: 'CLEAR' })}
              className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-rose-200 bg-rose-50 text-base font-extrabold text-expense shadow-sm active:translate-y-0.5 active:bg-rose-100"
            >
              C
            </button>
            <NumpadKey
              label="0"
              onClick={() => dispatchKeypad({ type: 'DIGIT', digit: '0' })}
            />
            <button
              type="button"
              onClick={() =>
                dispatchKeypad({
                  type: currencySpec.keypadZeroKey === '00' ? 'DOUBLE_ZERO' : 'TRIPLE_ZERO',
                })
              }
              className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-slate-200 bg-white text-base font-extrabold text-slate-700 shadow-sm ring-1 ring-slate-200/80 active:translate-y-0.5 active:bg-slate-100"
            >
              {currencySpec.keypadZeroKey}
            </button>
            <button
              type="button"
              aria-label={t('quickAdd.minusAria')}
              onClick={() => dispatchKeypad({ type: 'OPERATOR', operator: '-' })}
              className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-blue-200 bg-blue-50 text-transfer shadow-sm active:translate-y-0.5 active:bg-blue-100"
            >
              <Minus className="h-5 w-5 stroke-[2.5]" />
            </button>
          </div>
        </div>
      </div>

      {showLightbox && receiptUri && receiptSource && (
        <ReceiptLightboxModal
          uri={receiptUri}
          source={receiptSource}
          initialDataUrl={receiptPreviewUrl}
          initialSizeBytes={receiptSizeBytes}
          scanning={aiScanning}
          onClose={() => setShowLightbox(false)}
          onRescan={() => {
            setShowLightbox(false);
            void runAiScan();
          }}
          onReplaceCamera={() => void handleCaptureCamera()}
          onReplaceGallery={() => void handlePickGallery()}
          onDetach={handleDetachReceipt}
        />
      )}

      {showGeminiGuide && (
        <GeminiGuideModal
          initialProvider={aiConfig.activeProvider}
          allowSkipAi={Boolean(receiptUri)}
          onClose={() => {
            setShowGeminiGuide(false);
            setAiConfig(loadGeminiAiConfig());
          }}
          onSaved={() => {
            setAiConfig(loadGeminiAiConfig());
            setShowGeminiGuide(false);
            if (receiptUri) {
              void runAiScan();
            }
          }}
          onSkipAi={() => {
            setShowGeminiGuide(false);
            setAiBanner({ tone: 'warning', text: t('receipt.savedNoAiBanner') });
          }}
        />
      )}

      {showModelPicker && (
        <GeminiModelPickerModal
          config={aiConfig}
          initialProvider={aiConfig.activeProvider}
          onSelectModel={(modelId, provider) => {
            const next =
              provider === 'deepseek'
                ? saveGeminiAiConfig({ activeProvider: 'deepseek', deepseekModel: modelId })
                : saveGeminiAiConfig({ activeProvider: 'gemini', model: modelId });
            setAiConfig(next);
            setShowModelPicker(false);
            if (receiptUri && getProviderApiKey(next, provider)) {
              void runAiScan();
            }
          }}
          onToggleAutoFallback={(autoFallback) => {
            setAiConfig(saveGeminiAiConfig({ autoFallback }));
          }}
          onToggleCrossProviderFallback={(crossProviderFallback) => {
            setAiConfig(saveGeminiAiConfig({ crossProviderFallback }));
          }}
          onConfigChange={(next) => setAiConfig(next)}
          onClose={() => {
            setAiConfig(loadGeminiAiConfig());
            setShowModelPicker(false);
          }}
        />
      )}

      {camPermGuide && (
        <CameraPermissionGuideModal
          permanentlyDenied={camPermGuide.permanentlyDenied}
          onClose={() => setCamPermGuide(null)}
          onRetry={() => {
            setCamPermGuide(null);
            void handleCaptureCamera();
          }}
        />
      )}
    </div>
  );
}

function NumpadKey({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-[52px] items-center justify-center rounded-2xl border-b-2 border-slate-200 bg-white text-xl font-bold text-slate-900 shadow-sm ring-1 ring-slate-200/80 active:translate-y-0.5 active:bg-slate-100"
    >
      {label}
    </button>
  );
}
