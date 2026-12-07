import { CURRENCY_SPECS, formatMoney, isValidCurrencyCode } from './currency';
import { en } from './locales/en';
import { es } from './locales/es';
import { ja } from './locales/ja';
import { ko } from './locales/ko';
import { LOCALIZED_NOTE_SUGGESTIONS } from './locales/noteSuggestions';
import { vi, type TranslationKey } from './locales/vi';
import { zhCN } from './locales/zh-CN';
import type {
  CurrencyCode,
  CurrencySpec,
  LanguageCode,
  LanguageOption,
  TranslationParams,
} from './types';

export type { CurrencyCode, CurrencySpec, LanguageCode, LanguageOption, TranslationKey, TranslationParams };
export { CURRENCY_LIST, CURRENCY_SPECS, formatMoney, formatNumberWithSep, isValidCurrencyCode } from './currency';
export { LOCALIZED_NOTE_SUGGESTIONS } from './locales/noteSuggestions';

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: 'vi', nativeName: 'Tiếng Việt', englishName: 'Vietnamese', flag: '🇻🇳', defaultCurrency: 'VND' },
  { code: 'en', nativeName: 'English', englishName: 'English', flag: '🇺🇸', defaultCurrency: 'USD' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', flag: '🇯🇵', defaultCurrency: 'JPY' },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', flag: '🇰🇷', defaultCurrency: 'KRW' },
  { code: 'zh-CN', nativeName: '简体中文', englishName: 'Chinese (Simplified)', flag: '🇨🇳', defaultCurrency: 'CNY' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', flag: '🇪🇸', defaultCurrency: 'EUR' },
];

export const LOCALE_DICTIONARIES: Readonly<Record<LanguageCode, Record<TranslationKey, string>>> = {
  vi,
  en,
  ja,
  ko,
  'zh-CN': zhCN,
  es,
};

const DEFAULT_ACCOUNT_IDS = new Set(['acc_cash', 'acc_bank', 'acc_ewallet']);

const DEFAULT_CATEGORY_IDS = new Set([
  'cat_inc_salary',
  'cat_inc_bonus',
  'cat_inc_business',
  'cat_inc_invest',
  'cat_inc_gift',
  'cat_inc_other',
  'cat_exp_food',
  'cat_exp_shopping',
  'cat_exp_transport',
  'cat_exp_bills',
  'cat_exp_entertainment',
  'cat_exp_housing',
  'cat_exp_education',
  'cat_exp_health',
  'cat_exp_other',
]);

let activeLanguage: LanguageCode = 'vi';
let activeCurrency: CurrencyCode = 'VND';

export function isValidLanguageCode(raw: string | undefined): raw is LanguageCode {
  return (
    raw === 'vi' ||
    raw === 'en' ||
    raw === 'ja' ||
    raw === 'ko' ||
    raw === 'zh-CN' ||
    raw === 'es'
  );
}

export function detectSystemLanguage(navLang?: string): LanguageCode {
  const raw =
    navLang ??
    (typeof navigator !== 'undefined' ? navigator.language || navigator.languages?.[0] : undefined) ??
    'en';
  const normalized = raw.trim().toLowerCase();
  if (normalized.startsWith('vi')) return 'vi';
  if (normalized.startsWith('ja')) return 'ja';
  if (normalized.startsWith('ko')) return 'ko';
  if (normalized.startsWith('zh')) return 'zh-CN';
  if (normalized.startsWith('es')) return 'es';
  if (normalized.startsWith('en')) return 'en';
  return 'en';
}

export function getDefaultCurrencyForLanguage(lang: LanguageCode): CurrencyCode {
  const matched = SUPPORTED_LANGUAGES.find((l) => l.code === lang);
  return matched?.defaultCurrency ?? 'USD';
}

export function setActiveLocale(lang: LanguageCode, currency: CurrencyCode): void {
  activeLanguage = isValidLanguageCode(lang) ? lang : 'vi';
  activeCurrency = isValidCurrencyCode(currency) ? currency : 'VND';
}

export function getActiveLanguage(): LanguageCode {
  return activeLanguage;
}

export function getActiveCurrency(): CurrencyCode {
  return activeCurrency;
}

export function getActiveCurrencySpec(): CurrencySpec {
  return CURRENCY_SPECS[activeCurrency] ?? CURRENCY_SPECS.VND;
}

export function t(
  key: TranslationKey,
  params?: TranslationParams,
  langOverride?: LanguageCode
): string {
  const lang = langOverride ?? activeLanguage;
  const dict = LOCALE_DICTIONARIES[lang] ?? en;
  let text = dict[key] ?? en[key] ?? vi[key] ?? key;

  if (params) {
    for (const [paramKey, paramVal] of Object.entries(params)) {
      text = text.replace(new RegExp(`\\{\\{${paramKey}\\}\\}`, 'g'), String(paramVal));
    }
  }
  return text;
}

export function formatActiveMoney(
  amount: number,
  options?: { showPlus?: boolean; hidden?: boolean; currency?: CurrencyCode }
): string {
  const cur = options?.currency ?? activeCurrency;
  return formatMoney(amount, cur, {
    showPlus: options?.showPlus,
    hidden: options?.hidden,
  });
}

function matchesAnyBuiltInValue(key: TranslationKey, candidateName: string): boolean {
  const trimmed = candidateName.trim();
  for (const dict of Object.values(LOCALE_DICTIONARIES)) {
    if (dict[key] === trimmed) return true;
  }
  return false;
}

export function localizeAccountName(
  id: string,
  storedName: string,
  lang?: LanguageCode
): string {
  if (!DEFAULT_ACCOUNT_IDS.has(id)) {
    return storedName;
  }
  const key = `account.default.${id}` as TranslationKey;
  if (!matchesAnyBuiltInValue(key, storedName)) {
    return storedName;
  }
  return t(key, undefined, lang);
}

export function localizeCategoryName(
  id: string | null,
  storedName: string | null,
  lang?: LanguageCode
): string {
  if (!storedName) return '';
  if (!id || !DEFAULT_CATEGORY_IDS.has(id)) {
    return storedName;
  }
  const key = `category.default.${id}` as TranslationKey;
  if (!matchesAnyBuiltInValue(key, storedName)) {
    return storedName;
  }
  return t(key, undefined, lang);
}

export function localizeLevelTitle(
  level: number,
  fallbackTitle: string,
  lang?: LanguageCode
): string {
  if (level >= 1 && level <= 7) {
    return t(`level.${level}` as TranslationKey, undefined, lang);
  }
  return fallbackTitle;
}

export function getLocalizedNoteSuggestions(
  categoryId: string,
  lang?: LanguageCode
): readonly string[] {
  const active = lang ?? activeLanguage;
  const map = LOCALIZED_NOTE_SUGGESTIONS[active] ?? LOCALIZED_NOTE_SUGGESTIONS.en;
  return map[categoryId] ?? [];
}
