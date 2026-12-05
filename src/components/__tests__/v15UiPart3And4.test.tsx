// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getTodayIsoDate } from '../../domain/formatters';
import { useAppStore } from '../../store/useAppStore';
import { HistoryScreen } from '../history/HistoryScreen';
import { TopHud } from '../hud/TopHud';
import { ReportsScreen } from '../reports/ReportsScreen';

describe('v1.5 Part 3 & Part 4 UI Components (jsdom)', () => {
  beforeEach(async () => {
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    cleanup();
    await useAppStore.getState().closeAppDb();
  });

  it('opens TopHud quick wallet drawer, displays Net Worth & Receivables, and jumps to Debts tab', async () => {
    await useAppStore.getState().saveTransaction({
      type: 'INCOME',
      amount: 10_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: getTodayIsoDate(),
    });
    await useAppStore.getState().createDebt({
      type: 'LEND',
      personName: 'Bạn An',
      principalAmount: 2_000_000,
      accountId: 'acc_bank',
    });

    render(<TopHud />);

    expect(screen.getByText(/Tài sản ròng/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mở ngăn kéo ví nhanh' }));

    expect(screen.getByText('Tiền mặt')).toBeInTheDocument();
    expect(screen.getByText('Ngân hàng')).toBeInTheDocument();
    expect(screen.getByText('Ví điện tử')).toBeInTheDocument();
    expect(screen.getByText(/Phải thu:/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Sổ công nợ/i }));
    await waitFor(() => {
      expect(useAppStore.getState().activeTab).toBe('REPORTS');
      expect(useAppStore.getState().reportsSubTab).toBe('DEBTS');
    });
  });

  it('switches HistoryScreen to Calendar Heatmap mode and opens QuickAdd preset on selected day', async () => {
    const today = getTodayIsoDate();
    const targetDay = `${today.slice(0, 7)}-05`;

    await useAppStore.getState().saveTransaction({
      type: 'EXPENSE',
      amount: 120_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: targetDay,
      note: 'Ăn trưa team',
    });

    render(<HistoryScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Xem lịch tháng' }));

    expect(screen.getByText(/Nhiệt độ chi tiêu Tháng/i)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId(`cal-day-${targetDay}`));
    expect(screen.getByText(/Ăn trưa team/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Ghi ngày này/i }));
    expect(useAppStore.getState().quickAddOpen).toBe(true);
    expect(useAppStore.getState().quickAddPresetDate).toBe(targetDay);
  });

  it('renders CfoInsightsCard and creates + settles a Debt in ReportsScreen without distorting monthly expense', async () => {
    await useAppStore.getState().saveTransaction({
      type: 'INCOME',
      amount: 12_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: getTodayIsoDate(),
    });

    render(<ReportsScreen />);

    // Analytics & CFO card visible by default
    expect(screen.getByText('Trợ lý CFO Nội bộ')).toBeInTheDocument();
    expect(screen.getByText(/Hạn mức chi an toàn hôm nay/i)).toBeInTheDocument();

    // Switch to Debts sub-tab
    fireEvent.click(screen.getByRole('button', { name: /Sổ Công Nợ/i }));
    expect(screen.getByText(/Sổ Công Nợ \(Cho vay \/ Đi vay\)/i)).toBeInTheDocument();

    // Create a LEND debt of 1.000.000 đ
    fireEvent.click(screen.getByRole('button', { name: /Ghi công nợ/i }));
    fireEvent.change(screen.getByPlaceholderText(/Bạn Tuấn/i), {
      target: { value: 'Bạn Tuấn' },
    });
    const modalAmountInputs = screen.getAllByRole('textbox');
    const numericInput = modalAmountInputs.find(
      (el) => (el as HTMLInputElement).inputMode === 'numeric'
    )!;
    fireEvent.change(numericInput, { target: { value: '1000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu khoản công nợ' }));

    await waitFor(() => {
      expect(screen.getByText('Bạn Tuấn')).toBeInTheDocument();
    });
    expect(useAppStore.getState().totalSummary.totalAssets).toBe(11_000_000);
    expect(useAppStore.getState().selectedMonthReport?.totalExpense).toBe(0);

    // Collect full repayment -> settles debt & restores balance
    fireEvent.click(screen.getByRole('button', { name: 'Thu nợ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận Thu nợ' }));

    await waitFor(() => {
      expect(screen.getByText(/Đã tất toán xong khoản công nợ với "Bạn Tuấn"/i)).toBeInTheDocument();
    });
    expect(useAppStore.getState().totalSummary.totalAssets).toBe(12_000_000);
    expect(useAppStore.getState().debts[0].isSettled).toBe(true);
  });
});
