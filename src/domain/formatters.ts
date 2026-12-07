export { formatMoney, formatNumberWithSep } from '../i18n/currency';
export { formatActiveMoney } from '../i18n';

export function removeVietnameseTones(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function formatNumberInputDots(amount: number): string {
  const safe = Math.trunc(Math.abs(amount));
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatVnd(
  amount: number,
  options?: { showPlus?: boolean; hidden?: boolean }
): string {
  if (options?.hidden) {
    return '****** đ';
  }
  const intAmount = Math.trunc(amount);
  const absFormatted = formatNumberInputDots(intAmount);
  if (intAmount < 0) {
    return `-${absFormatted} đ`;
  }
  if (intAmount > 0 && options?.showPlus) {
    return `+${absFormatted} đ`;
  }
  return `${absFormatted} đ`;
}

export function isValidIsoDate(dateStr: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function isValidMonthKey(monthKey: string): boolean {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return false;
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

export function getPreviousMonthKey(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) {
    throw new Error(`Invalid monthKey: ${monthKey}`);
  }
  const [yStr, mStr] = monthKey.split('-');
  let year = Number(yStr);
  let month = Number(mStr) - 1;
  if (month === 0) {
    month = 12;
    year -= 1;
  }
  return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}`;
}

export function getNextMonthKey(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) {
    throw new Error(`Invalid monthKey: ${monthKey}`);
  }
  const [yStr, mStr] = monthKey.split('-');
  let year = Number(yStr);
  let month = Number(mStr) + 1;
  if (month === 13) {
    month = 1;
    year += 1;
  }
  return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}`;
}

export function addDaysIso(dateStr: string, deltaDays: number): string {
  if (!isValidIsoDate(dateStr)) {
    throw new Error(`Invalid ISO date: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear().toString().padStart(4, '0');
  const mm = (dt.getUTCMonth() + 1).toString().padStart(2, '0');
  const dd = dt.getUTCDate().toString().padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getTodayIsoDate(now: Date = new Date()): string {
  const yy = now.getFullYear().toString().padStart(4, '0');
  const mm = (now.getMonth() + 1).toString().padStart(2, '0');
  const dd = now.getDate().toString().padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getIsoWeekInfo(dateStr: string): {
  weekKey: string;
  startDate: string;
  endDate: string;
} {
  if (!isValidIsoDate(dateStr)) {
    throw new Error(`Invalid ISO date: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7; // Monday=1 .. Sunday=7
  const monday = new Date(dt.getTime());
  monday.setUTCDate(dt.getUTCDate() - (dayNum - 1));
  const sunday = new Date(monday.getTime());
  sunday.setUTCDate(monday.getUTCDate() + 6);

  // Thursday in current week determines ISO week-year
  const thursday = new Date(monday.getTime());
  thursday.setUTCDate(monday.getUTCDate() + 3);
  const isoYear = thursday.getUTCFullYear();
  const jan1 = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((thursday.getTime() - jan1.getTime()) / 86_400_000 + 1) / 7);

  const fmt = (val: Date) =>
    `${val.getUTCFullYear().toString().padStart(4, '0')}-${(val.getUTCMonth() + 1)
      .toString()
      .padStart(2, '0')}-${val.getUTCDate().toString().padStart(2, '0')}`;

  return {
    weekKey: `${isoYear}-W${weekNo.toString().padStart(2, '0')}`,
    startDate: fmt(monday),
    endDate: fmt(sunday),
  };
}
