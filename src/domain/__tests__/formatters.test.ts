import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  formatMoney,
  formatNumberInputDots,
  getNextMonthKey,
  getPreviousMonthKey,
  isValidIsoDate,
  removeVietnameseTones,
} from '../formatters';

describe('formatters', () => {
  it('removes Vietnamese accents including đ/Đ', () => {
    expect(removeVietnameseTones('Mua cà phê đá đường')).toBe('mua ca phe da duong');
    expect(removeVietnameseTones('Đóng tiền điện tháng 12')).toBe('dong tien dien thang 12');
  });

  it('formats VND amounts with dot separators and hidden mask', () => {
    expect(formatMoney(15000000, 'VND')).toBe('15.000.000 đ');
    expect(formatMoney(15000000, 'VND', { showPlus: true })).toBe('+15.000.000 đ');
    expect(formatMoney(-35000, 'VND')).toBe('-35.000 đ');
    expect(formatMoney(0, 'VND', { showPlus: true })).toBe('0 đ');
    expect(formatMoney(999999, 'VND', { hidden: true })).toBe('****** đ');
    expect(formatNumberInputDots(150000)).toBe('150.000');
  });

  it('validates real calendar dates including leap years', () => {
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('2026-12-02')).toBe(true);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
  });

  it('computes previous/next month and day offsets across year boundaries', () => {
    expect(getPreviousMonthKey('2026-01')).toBe('2025-12');
    expect(getNextMonthKey('2025-12')).toBe('2026-01');
    expect(addDaysIso('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysIso('2024-03-01', -1)).toBe('2024-02-29');
  });
});
