import { useCallback } from 'react';
import { useAppStore } from '../store/useAppStore';
import {
  formatActiveMoney,
  getLocalizedNoteSuggestions,
  localizeAccountName,
  localizeCategoryName,
  localizeLevelTitle,
  t,
  type CurrencyCode,
  type LanguageCode,
  type TranslationKey,
  type TranslationParams,
} from './index';
import { CURRENCY_SPECS } from './currency';

export function useI18n() {
  const language = useAppStore((s) => s.settings.language);
  const currency = useAppStore((s) => s.settings.currency);

  const translate = useCallback(
    (key: TranslationKey, params?: TranslationParams) => t(key, params, language),
    [language]
  );

  const formatCurrency = useCallback(
    (amount: number, options?: { showPlus?: boolean; hidden?: boolean; currency?: CurrencyCode }) =>
      formatActiveMoney(amount, {
        ...options,
        currency: options?.currency ?? currency,
      }),
    [currency]
  );

  const accountName = useCallback(
    (id: string, storedName: string) => localizeAccountName(id, storedName, language),
    [language]
  );

  const categoryName = useCallback(
    (id: string | null, storedName: string | null) => localizeCategoryName(id, storedName, language),
    [language]
  );

  const levelTitle = useCallback(
    (level: number, fallback: string) => localizeLevelTitle(level, fallback, language),
    [language]
  );

  const noteSuggestions = useCallback(
    (categoryId: string) => getLocalizedNoteSuggestions(categoryId, language),
    [language]
  );

  return {
    language: language as LanguageCode,
    currency: currency as CurrencyCode,
    currencySpec: CURRENCY_SPECS[currency] ?? CURRENCY_SPECS.VND,
    t: translate,
    formatMoney: formatCurrency,
    localizeAccountName: accountName,
    localizeCategoryName: categoryName,
    localizeLevelTitle: levelTitle,
    getNoteSuggestions: noteSuggestions,
  };
}
