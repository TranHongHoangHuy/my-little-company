import type { CurrencyCode, CurrencySpec } from './types';

export const CURRENCY_SPECS: Readonly<Record<CurrencyCode, CurrencySpec>> = {
  VND: {
    code: 'VND',
    symbol: 'đ',
    position: 'suffix',
    space: true,
    thousandSep: '.',
    label: 'VND (đ)',
    quickChips: [
      { label: '+10k', amount: 10_000 },
      { label: '+50k', amount: 50_000 },
      { label: '+100k', amount: 100_000 },
      { label: '+500k', amount: 500_000 },
    ],
    keypadZeroKey: '000',
    spikeMinThreshold: 200_000,
    tierMediumThreshold: 100_000,
    tierLargeThreshold: 1_000_000,
    vaultStackUnit: 500_000,
    treasuryLedThresholds: [1_000_000, 5_000_000, 15_000_000, 50_000_000],
    minGoalAmount: 10_000,
  },
  USD: {
    code: 'USD',
    symbol: '$',
    position: 'prefix',
    space: false,
    thousandSep: ',',
    label: 'USD ($)',
    quickChips: [
      { label: '+$5', amount: 5 },
      { label: '+$20', amount: 20 },
      { label: '+$50', amount: 50 },
      { label: '+$100', amount: 100 },
    ],
    keypadZeroKey: '00',
    spikeMinThreshold: 20,
    tierMediumThreshold: 20,
    tierLargeThreshold: 100,
    vaultStackUnit: 50,
    treasuryLedThresholds: [100, 500, 2_000, 10_000],
    minGoalAmount: 1,
  },
  EUR: {
    code: 'EUR',
    symbol: '€',
    position: 'prefix',
    space: false,
    thousandSep: '.',
    label: 'EUR (€)',
    quickChips: [
      { label: '+€5', amount: 5 },
      { label: '+€20', amount: 20 },
      { label: '+€50', amount: 50 },
      { label: '+€100', amount: 100 },
    ],
    keypadZeroKey: '00',
    spikeMinThreshold: 20,
    tierMediumThreshold: 20,
    tierLargeThreshold: 100,
    vaultStackUnit: 50,
    treasuryLedThresholds: [100, 500, 2_000, 10_000],
    minGoalAmount: 1,
  },
  JPY: {
    code: 'JPY',
    symbol: '¥',
    position: 'prefix',
    space: false,
    thousandSep: ',',
    label: 'JPY (¥)',
    quickChips: [
      { label: '+¥500', amount: 500 },
      { label: '+¥1k', amount: 1_000 },
      { label: '+¥5k', amount: 5_000 },
      { label: '+¥10k', amount: 10_000 },
    ],
    keypadZeroKey: '00',
    spikeMinThreshold: 3_000,
    tierMediumThreshold: 2_000,
    tierLargeThreshold: 15_000,
    vaultStackUnit: 5_000,
    treasuryLedThresholds: [15_000, 80_000, 250_000, 1_000_000],
    minGoalAmount: 100,
  },
  KRW: {
    code: 'KRW',
    symbol: '₩',
    position: 'prefix',
    space: false,
    thousandSep: ',',
    label: 'KRW (₩)',
    quickChips: [
      { label: '+₩1k', amount: 1_000 },
      { label: '+₩5k', amount: 5_000 },
      { label: '+₩10k', amount: 10_000 },
      { label: '+₩50k', amount: 50_000 },
    ],
    keypadZeroKey: '000',
    spikeMinThreshold: 30_000,
    tierMediumThreshold: 15_000,
    tierLargeThreshold: 100_000,
    vaultStackUnit: 50_000,
    treasuryLedThresholds: [100_000, 500_000, 2_000_000, 10_000_000],
    minGoalAmount: 1_000,
  },
  CNY: {
    code: 'CNY',
    symbol: 'CN¥',
    position: 'prefix',
    space: false,
    thousandSep: ',',
    label: 'CNY (CN¥)',
    quickChips: [
      { label: '+¥10', amount: 10 },
      { label: '+¥50', amount: 50 },
      { label: '+¥100', amount: 100 },
      { label: '+¥500', amount: 500 },
    ],
    keypadZeroKey: '00',
    spikeMinThreshold: 100,
    tierMediumThreshold: 100,
    tierLargeThreshold: 1_000,
    vaultStackUnit: 500,
    treasuryLedThresholds: [1_000, 5_000, 15_000, 50_000],
    minGoalAmount: 10,
  },
};

export const CURRENCY_LIST: readonly CurrencySpec[] = [
  CURRENCY_SPECS.VND,
  CURRENCY_SPECS.USD,
  CURRENCY_SPECS.EUR,
  CURRENCY_SPECS.JPY,
  CURRENCY_SPECS.KRW,
  CURRENCY_SPECS.CNY,
];

export function isValidCurrencyCode(raw: string | undefined): raw is CurrencyCode {
  return (
    raw === 'VND' ||
    raw === 'USD' ||
    raw === 'EUR' ||
    raw === 'JPY' ||
    raw === 'KRW' ||
    raw === 'CNY'
  );
}

export function formatNumberWithSep(amount: number, thousandSep = '.'): string {
  const safe = Math.trunc(Math.abs(amount));
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, thousandSep);
}

export function formatMoney(
  amount: number,
  currency: CurrencyCode = 'VND',
  options?: { showPlus?: boolean; hidden?: boolean }
): string {
  const spec = CURRENCY_SPECS[currency] ?? CURRENCY_SPECS.VND;
  const gap = spec.space ? ' ' : '';

  if (options?.hidden) {
    return spec.position === 'suffix'
      ? `******${gap}${spec.symbol}`
      : `${spec.symbol}${gap}******`;
  }

  const intAmount = Math.trunc(amount);
  const absFormatted = formatNumberWithSep(intAmount, spec.thousandSep);
  const core =
    spec.position === 'suffix'
      ? `${absFormatted}${gap}${spec.symbol}`
      : `${spec.symbol}${gap}${absFormatted}`;

  if (intAmount < 0) {
    return `-${core}`;
  }
  if (intAmount > 0 && options?.showPlus) {
    return `+${core}`;
  }
  return core;
}
