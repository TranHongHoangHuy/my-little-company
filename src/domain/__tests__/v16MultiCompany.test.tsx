// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TopHud } from '../../components/hud/TopHud';
import { SettingsScreen } from '../../components/settings/SettingsScreen';
import { MAX_COMPANIES } from '../companyRegistry';
import { getTodayIsoDate } from '../formatters';
import { useAppStore } from '../../store/useAppStore';

describe('v1.6.2 Multi-Company Workspace (Isolation, Global Prefs, Limits & Settings UI)', () => {
  beforeEach(async () => {
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    cleanup();
    await useAppStore.getState().closeAppDb();
  });

  it('strictly isolates wallets, transactions, budgets, and currency between companies', async () => {
    const today = getTodayIsoDate();

    // 1. Default company: record VND income & expense
    await useAppStore.getState().saveTransaction({
      type: 'INCOME',
      amount: 10_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: today,
      note: 'Luong cong ty chinh',
    });
    await useAppStore.getState().saveTransaction({
      type: 'EXPENSE',
      amount: 500_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: today,
      note: 'An trua',
    });

    expect(useAppStore.getState().totalSummary.totalAssets).toBe(9_500_000);
    expect(useAppStore.getState().settings.currency).toBe('VND');

    // 2. Create 2nd company with USD -> completely clean ledger & independent currency
    const family = await useAppStore.getState().createCompany({
      name: 'Quỹ Gia Đình',
      color: '#2563eb',
      currency: 'USD',
    });

    let state = useAppStore.getState();
    expect(state.activeCompanyId).toBe(family.id);
    expect(state.companies).toHaveLength(2);
    expect(state.settings.currency).toBe('USD');
    expect(state.totalSummary.totalAssets).toBe(0);
    expect(state.historyGroups).toHaveLength(0);

    await useAppStore.getState().saveTransaction({
      type: 'INCOME',
      amount: 2_000,
      categoryId: 'cat_inc_gift',
      accountId: 'acc_cash',
      txDate: today,
      note: 'Tien me gui',
    });
    expect(useAppStore.getState().totalSummary.totalAssets).toBe(2_000);

    // 3. Switch back to default company -> VND balances & transactions intact
    await useAppStore.getState().switchCompany('default');
    state = useAppStore.getState();
    expect(state.activeCompanyId).toBe('default');
    expect(state.settings.currency).toBe('VND');
    expect(state.totalSummary.totalAssets).toBe(9_500_000);
    expect(state.historyGroups.flatMap((g) => g.items)).toHaveLength(2);

    // 4. Switch back to Quỹ Gia Đình -> USD data persisted cleanly
    await useAppStore.getState().switchCompany(family.id);
    state = useAppStore.getState();
    expect(state.activeCompanyId).toBe(family.id);
    expect(state.settings.currency).toBe('USD');
    expect(state.totalSummary.totalAssets).toBe(2_000);
    expect(state.historyGroups.flatMap((g) => g.items)).toHaveLength(1);
  });

  it('shares global prefs (PIN, language, SFX/BGM/batterySaver) across companies while keeping currency & hideBalance per-company', async () => {
    // Configure global prefs & PIN + per-company hideBalance on Company 1
    await useAppStore.getState().setupPin('1234');
    await useAppStore.getState().setLanguage('en');
    await useAppStore.getState().setBooleanSetting('sfx_enabled', false);
    await useAppStore.getState().setBooleanSetting('hide_balance', true);

    expect(useAppStore.getState().pinEnabled).toBe(true);
    expect(useAppStore.getState().settings.language).toBe('en');
    expect(useAppStore.getState().settings.currency).toBe('USD');
    expect(useAppStore.getState().settings.sfxEnabled).toBe(false);
    expect(useAppStore.getState().settings.hideBalance).toBe(true);

    // Create Company 2 with JPY currency
    const second = await useAppStore.getState().createCompany({
      name: 'Family Office',
      currency: 'JPY',
    });

    // Global settings carry over, switching does NOT lock the app, currency & hideBalance stay per-company
    let state = useAppStore.getState();
    expect(state.pinEnabled).toBe(true);
    expect(state.isLocked).toBe(false);
    expect(await useAppStore.getState().verifyAndUnlockPin('1234')).toBe(true);
    expect(state.settings.language).toBe('en');
    expect(state.settings.sfxEnabled).toBe(false);
    expect(state.settings.currency).toBe('JPY');
    expect(state.settings.hideBalance).toBe(false);

    // Restore backup in Company 2 without wiping global PIN or affecting Company 1
    const backupInSecond = await useAppStore.getState().exportBackupJson();
    await useAppStore.getState().saveTransaction({
      type: 'INCOME',
      amount: 5_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_cash',
      txDate: getTodayIsoDate(),
    });
    expect(useAppStore.getState().totalSummary.totalAssets).toBe(5_000);

    await useAppStore.getState().restoreBackupJson(backupInSecond);
    expect(useAppStore.getState().totalSummary.totalAssets).toBe(0);
    expect(useAppStore.getState().pinEnabled).toBe(true);
    expect(await useAppStore.getState().verifyAndUnlockPin('1234')).toBe(true);

    await useAppStore.getState().switchCompany('default');
    state = useAppStore.getState();
    expect(state.settings.hideBalance).toBe(true);
    expect(state.settings.currency).toBe('USD');
    expect(state.activeCompanyId).toBe('default');
    expect(second.id).not.toBe('default');
  });

  it('enforces MAX_COMPANIES (5) limit and safely deletes active/last companies', async () => {
    for (let i = 2; i <= MAX_COMPANIES; i += 1) {
      await useAppStore.getState().createCompany({ name: `Cty ${i}` });
    }
    expect(useAppStore.getState().companies).toHaveLength(MAX_COMPANIES);

    await expect(
      useAppStore.getState().createCompany({ name: 'Cty 6 Overflow' })
    ).rejects.toThrow('MAX_COMPANIES_REACHED');

    // Delete currently active company (Cty 5) -> cleanly switches back to remaining company
    const activeId = useAppStore.getState().activeCompanyId;
    await useAppStore.getState().deleteCompany(activeId);
    expect(useAppStore.getState().companies).toHaveLength(MAX_COMPANIES - 1);
    expect(useAppStore.getState().activeCompanyId).not.toBe(activeId);

    // Delete until only 1 company remains -> deleting last company must fail
    while (useAppStore.getState().companies.length > 1) {
      const target = useAppStore.getState().companies[useAppStore.getState().companies.length - 1];
      await useAppStore.getState().deleteCompany(target.id);
    }
    expect(useAppStore.getState().companies).toHaveLength(1);

    await expect(
      useAppStore.getState().deleteCompany(useAppStore.getState().companies[0].id)
    ).rejects.toThrow('CANNOT_DELETE_LAST_COMPANY');
  });

  it('manages companies exclusively inside SettingsScreen without adding a company badge on TopHud', async () => {
    render(
      <>
        <TopHud />
        <SettingsScreen />
      </>
    );

    expect(screen.getByTestId('settings-company-card')).toBeInTheDocument();
    expect(screen.getByTestId('active-company-banner')).toHaveTextContent('Công ty của tôi');

    // TopHud stays clean: does NOT show the company name badge
    const headerEl = screen.getByRole('banner');
    expect(headerEl).not.toHaveTextContent('Công ty của tôi');

    // Create 2nd company via Settings modal
    fireEvent.click(screen.getByTestId('company-create-trigger'));
    fireEvent.change(screen.getByTestId('company-name-input'), {
      target: { value: 'Quỹ Gia Đình' },
    });
    fireEvent.click(screen.getByTestId('company-curr-USD'));
    fireEvent.click(screen.getByTestId('company-form-submit'));

    await waitFor(() => {
      expect(screen.getByTestId('active-company-banner')).toHaveTextContent('Quỹ Gia Đình');
    });
    expect(screen.getByTestId('active-company-banner')).toHaveTextContent('USD ($)');
    expect(headerEl).not.toHaveTextContent('Quỹ Gia Đình');

    // Open Switch/Manage modal and switch back to default company
    fireEvent.click(screen.getByTestId('company-switcher-trigger'));
    fireEvent.click(screen.getByTestId('company-switch-default'));

    await waitFor(() => {
      expect(screen.getByTestId('active-company-banner')).toHaveTextContent('Công ty của tôi');
    });

    // Rename default company to "Cty Cá Nhân"
    fireEvent.click(screen.getByTestId('company-switcher-trigger'));
    fireEvent.click(screen.getByTestId('company-edit-default'));
    fireEvent.change(screen.getByTestId('company-name-input'), {
      target: { value: 'Cty Cá Nhân' },
    });
    fireEvent.click(screen.getByTestId('company-form-submit'));

    await waitFor(() => {
      expect(screen.getByTestId('active-company-banner')).toHaveTextContent('Cty Cá Nhân');
    });

    // Delete 2nd company via 2-step confirmation modal
    fireEvent.click(screen.getByTestId('company-switcher-trigger'));
    const secondCompany = useAppStore.getState().companies.find((c) => c.id !== 'default')!;
    fireEvent.click(screen.getByTestId(`company-delete-${secondCompany.id}`));
    expect(screen.getByTestId('company-delete-confirm')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('company-delete-confirm'));

    await waitFor(() => {
      expect(useAppStore.getState().companies).toHaveLength(1);
    });
  });
});
