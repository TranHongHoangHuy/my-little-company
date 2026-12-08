// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getTodayIsoDate } from '../../domain/formatters';
import { useAppStore } from '../../store/useAppStore';
import { BottomNav } from '../../components/hud/BottomNav';
import { TopHud } from '../../components/hud/TopHud';
import { QuickAddSheet } from '../../components/quick-add/QuickAddSheet';
import { SettingsScreen } from '../../components/settings/SettingsScreen';

describe('v1.6 UI Localization & Multi-Currency (jsdom)', () => {
  beforeEach(async () => {
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    cleanup();
    await useAppStore.getState().closeAppDb();
  });

  it('places compact Language & Currency card at the bottom of Settings, auto-links currency on language change, and supports manual currency override', async () => {
    await useAppStore.getState().saveTransaction({
      type: 'INCOME',
      amount: 1_250,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: getTodayIsoDate(),
    });

    render(
      <>
        <TopHud />
        <BottomNav />
        <SettingsScreen />
        <QuickAddSheet />
      </>
    );

    // 1. Initial Vietnamese defaults + compact triggers + card placed at bottom after Experience card
    expect(screen.getByText(/Tổng tài sản/i)).toBeInTheDocument();
    expect(screen.getByText('Lịch sử')).toBeInTheDocument();
    expect(screen.getByText('Cửa hàng')).toBeInTheDocument();

    const experienceHeading = screen.getByText('Âm thanh & Trải nghiệm');
    const langCard = screen.getByTestId('settings-language-currency-card');
    expect(
      experienceHeading.compareDocumentPosition(langCard) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    expect(screen.getByTestId('lang-picker-trigger')).toHaveTextContent('Tiếng Việt');
    expect(screen.getByTestId('curr-picker-trigger')).toHaveTextContent('VND (đ)');
    // Picker buttons are hidden until opened
    expect(screen.queryByTestId('lang-btn-en')).not.toBeInTheDocument();
    expect(screen.queryByTestId('curr-btn-USD')).not.toBeInTheDocument();

    // 2. Open compact Language picker -> select English -> modal closes & currency auto-switches to USD
    fireEvent.click(screen.getByTestId('lang-picker-trigger'));
    expect(screen.getByTestId('lang-btn-en')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('lang-btn-en'));

    await waitFor(() => {
      expect(screen.getByText(/Total Assets/i)).toBeInTheDocument();
      expect(screen.getAllByText('$1,250').length).toBeGreaterThan(0);
    });
    expect(screen.queryByTestId('lang-btn-en')).not.toBeInTheDocument();
    expect(screen.getByTestId('curr-picker-trigger')).toHaveTextContent('USD ($)');

    expect(screen.getByText('History')).toBeInTheDocument();
    expect(screen.getByText('Reports')).toBeInTheDocument();
    expect(screen.getByText('Shop')).toBeInTheDocument();
    expect(screen.getByText('Settings')).toBeInTheDocument();

    // Open wallet drawer -> localized account names
    fireEvent.click(screen.getByRole('button', { name: 'Open quick wallet drawer' }));
    expect(screen.getAllByText('Cash').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bank').length).toBeGreaterThan(0);
    expect(screen.getAllByText('E-Wallet').length).toBeGreaterThan(0);

    // Toggle hide balance -> verifies $******
    fireEvent.click(screen.getByRole('button', { name: 'Hide balance' }));
    await waitFor(() => {
      expect(screen.getAllByText('$******').length).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show balance' }));
    await waitFor(() => {
      expect(screen.getAllByText('$1,250').length).toBeGreaterThan(0);
    });

    // 3. Open QuickAddSheet under en + auto-linked USD
    act(() => {
      useAppStore.getState().openQuickAdd(null, getTodayIsoDate());
    });
    await waitFor(() => {
      expect(screen.getByText('+$5')).toBeInTheDocument();
    });
    expect(screen.getByText('+$20')).toBeInTheDocument();
    expect(screen.getByText('+$50')).toBeInTheDocument();
    expect(screen.getByText('+$100')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '00' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();

    // 4. Manual currency override via compact Currency picker: switch to EUR while keeping English
    fireEvent.click(screen.getByTestId('curr-picker-trigger'));
    expect(screen.getByTestId('curr-btn-EUR')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('curr-btn-EUR'));

    await waitFor(() => {
      expect(screen.getAllByText('€1.250').length).toBeGreaterThan(0);
    });
    expect(screen.queryByTestId('curr-btn-EUR')).not.toBeInTheDocument();
    expect(screen.getByText(/Total Assets/i)).toBeInTheDocument();
    expect(screen.getByTestId('curr-picker-trigger')).toHaveTextContent('EUR (€)');

    // 5. Switch to Japanese via picker -> currency auto-switches to JPY
    fireEvent.click(screen.getByTestId('lang-picker-trigger'));
    fireEvent.click(screen.getByTestId('lang-btn-ja'));
    await waitFor(() => {
      expect(screen.getByText(/総資産/i)).toBeInTheDocument();
      expect(screen.getAllByText('¥1,250').length).toBeGreaterThan(0);
    });
    expect(screen.getByTestId('curr-picker-trigger')).toHaveTextContent('JPY (¥)');

    // 6. Switch back to Vietnamese -> currency auto-switches back to VND
    fireEvent.click(screen.getByTestId('lang-picker-trigger'));
    fireEvent.click(screen.getByTestId('lang-btn-vi'));
    await waitFor(() => {
      expect(screen.getByText(/Tổng tài sản/i)).toBeInTheDocument();
      expect(screen.getAllByText('1.250 đ').length).toBeGreaterThan(0);
    });
    expect(screen.getByTestId('curr-picker-trigger')).toHaveTextContent('VND (đ)');
  }, 15000);
});
