import { getActiveCurrencySpec } from '../i18n';

export function computeVaultStackCount(cashBalance: number): number {
  if (cashBalance <= 0) return 0;
  const unit = getActiveCurrencySpec().vaultStackUnit;
  return Math.min(24, Math.max(1, Math.ceil(cashBalance / unit)));
}

export function computeTreasuryLedLevel(digitalBalance: number): number {
  if (digitalBalance <= 0) return 0;
  const [t1, t2, t3, t4] = getActiveCurrencySpec().treasuryLedThresholds;
  if (digitalBalance < t1) return 1;
  if (digitalBalance < t2) return 2;
  if (digitalBalance < t3) return 3;
  if (digitalBalance < t4) return 4;
  return 5;
}
