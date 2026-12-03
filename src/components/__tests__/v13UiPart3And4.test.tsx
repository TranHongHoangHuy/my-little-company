// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getTodayIsoDate } from '../../domain/formatters';
import { useAppStore } from '../../store/useAppStore';
import { SavingGoalsSection } from '../goals/SavingGoalsSection';
import { DueRecurringBanner } from '../recurring/RecurringBannerAndModal';
import { ReportsScreen } from '../reports/ReportsScreen';

describe('v1.3 Part 3 & Part 4 UI Components (jsdom)', () => {
  beforeEach(async () => {
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    cleanup();
    await useAppStore.getState().closeAppDb();
  });

  it('renders DueRecurringBanner for due items and applies transaction on 1-tap Duyệt', async () => {
    const today = getTodayIsoDate();
    await useAppStore.getState().createRecurringTemplate({
      title: 'Tiền Internet',
      type: 'EXPENSE',
      amount: 250_000,
      categoryId: 'cat_exp_bills',
      accountId: 'acc_bank',
      frequency: 'MONTHLY',
      startDate: today,
    });

    render(<DueRecurringBanner />);
    expect(screen.getByText('Tiền Internet')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Duyệt/i }));

    await waitFor(() => {
      expect(screen.queryByText('Tiền Internet')).not.toBeInTheDocument();
    });
    expect(useAppStore.getState().totalSummary.totalAssets).toBe(-250_000);
  });

  it('creates a Saving Goal and allocates cash updating progress percentage', async () => {
    await useAppStore.getState().saveTransaction({
      type: 'INCOME',
      amount: 10_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: getTodayIsoDate(),
    });

    render(<SavingGoalsSection />);

    fireEvent.click(screen.getByRole('button', { name: /Tạo Hũ/i }));
    fireEvent.change(screen.getByPlaceholderText(/Mua Laptop/i), {
      target: { value: 'Mua Laptop Pro' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo Hũ Tiết Kiệm' }));

    await waitFor(() => {
      expect(screen.getByText('Mua Laptop Pro')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Nạp hũ/i }));
    fireEvent.change(screen.getByPlaceholderText(/Nhập số tiền/i), {
      target: { value: '2500000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận Nạp hũ' }));

    await waitFor(() => {
      expect(screen.getByText('50%')).toBeInTheDocument();
    });
  });

  it('renders 6-month trend chart and opens CEO Report Card Modal from ReportsScreen', async () => {
    const today = getTodayIsoDate();
    await useAppStore.getState().saveTransaction({
      type: 'INCOME',
      amount: 18_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: today,
    });
    await useAppStore.getState().saveTransaction({
      type: 'EXPENSE',
      amount: 4_000_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: today,
    });

    render(<ReportsScreen />);

    expect(screen.getByText(/Xu hướng Thu & Chi 6 tháng/i)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Biểu đồ xu hướng 6 tháng/i })).toBeInTheDocument();
    expect(screen.getByText(/Tổng kết CEO/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Mở Thiệp CEO/i }));
    expect(screen.getByText(/Báo cáo HĐQT/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Xuất Thiệp Tổng Kết/i })).toBeInTheDocument();
  });
});
