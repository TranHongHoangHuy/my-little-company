export type LanguageCode = 'vi' | 'en' | 'ja' | 'ko' | 'zh-CN' | 'es';

export type CurrencyCode = 'VND' | 'USD' | 'EUR' | 'JPY' | 'KRW' | 'CNY';

export interface LanguageOption {
  code: LanguageCode;
  nativeName: string;
  englishName: string;
  flag: string;
  defaultCurrency: CurrencyCode;
}

export interface CurrencySpec {
  code: CurrencyCode;
  symbol: string;
  position: 'prefix' | 'suffix';
  space: boolean;
  thousandSep: string;
  label: string;
  quickChips: ReadonlyArray<{ label: string; amount: number }>;
  keypadZeroKey: '000' | '00';
  spikeMinThreshold: number;
  tierMediumThreshold: number;
  tierLargeThreshold: number;
  vaultStackUnit: number;
  treasuryLedThresholds: readonly [number, number, number, number];
  minGoalAmount: number;
}

export type TranslationParams = Record<string, string | number>;
