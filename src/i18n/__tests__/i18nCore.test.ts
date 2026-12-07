import { afterEach, describe, expect, it } from 'vitest';
import { getTodayIsoDate } from '../../domain/formatters';
import { useAppStore } from '../../store/useAppStore';
import {
  LOCALE_DICTIONARIES,
  LOCALIZED_NOTE_SUGGESTIONS,
  SUPPORTED_LANGUAGES,
  detectSystemLanguage,
  formatMoney,
  getDefaultCurrencyForLanguage,
  localizeAccountName,
  localizeCategoryName,
  setActiveLocale,
} from '../index';

const DEFAULT_CATEGORY_IDS = [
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
] as const;

describe('v1.6 Stage 1 — Core i18n, 6 Locales & Multi-Currency Engine', () => {
  afterEach(async () => {
    setActiveLocale('vi', 'VND');
    if (useAppStore.getState().isReady) {
      await useAppStore.getState().closeAppDb();
    }
  });

  it('provides 6 complete locale dictionaries with identical keys, non-empty strings, and matching placeholders', () => {
    expect(SUPPORTED_LANGUAGES.map((l) => l.code)).toEqual([
      'vi',
      'en',
      'ja',
      'ko',
      'zh-CN',
      'es',
    ]);

    const baseKeys = Object.keys(LOCALE_DICTIONARIES.vi).sort();
    expect(baseKeys.length).toBeGreaterThan(200);

    const extractPlaceholders = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort();

    for (const lang of SUPPORTED_LANGUAGES) {
      const dict = LOCALE_DICTIONARIES[lang.code];
      const keys = Object.keys(dict).sort();
      expect(keys).toEqual(baseKeys);

      for (const key of baseKeys) {
        const val = dict[key as keyof typeof dict];
        expect(typeof val).toBe('string');
        expect(val.trim().length, `${lang.code}:${key} should not be empty`).toBeGreaterThan(0);

        const expectedVars = extractPlaceholders(
          LOCALE_DICTIONARIES.vi[key as keyof typeof LOCALE_DICTIONARIES.vi]
        );
        const actualVars = extractPlaceholders(val);
        expect(actualVars, `Placeholder mismatch at ${lang.code}:${key}`).toEqual(expectedVars);
      }
    }
  });

  it('provides non-empty localized note suggestions for all 15 default categories in all 6 languages', () => {
    for (const lang of SUPPORTED_LANGUAGES) {
      const suggestionsMap = LOCALIZED_NOTE_SUGGESTIONS[lang.code];
      for (const catId of DEFAULT_CATEGORY_IDS) {
        const list = suggestionsMap[catId];
        expect(Array.isArray(list), `${lang.code}:${catId} missing`).toBe(true);
        expect(list.length).toBeGreaterThanOrEqual(2);
        for (const item of list) {
          expect(item.trim().length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('detects supported system languages and resolves default currencies', () => {
    expect(detectSystemLanguage('vi-VN')).toBe('vi');
    expect(detectSystemLanguage('en-US')).toBe('en');
    expect(detectSystemLanguage('ja-JP')).toBe('ja');
    expect(detectSystemLanguage('ko-KR')).toBe('ko');
    expect(detectSystemLanguage('zh-CN')).toBe('zh-CN');
    expect(detectSystemLanguage('zh-Hans-CN')).toBe('zh-CN');
    expect(detectSystemLanguage('es-ES')).toBe('es');
    expect(detectSystemLanguage('es-MX')).toBe('es');
    expect(detectSystemLanguage('fr-FR')).toBe('en');

    expect(getDefaultCurrencyForLanguage('vi')).toBe('VND');
    expect(getDefaultCurrencyForLanguage('en')).toBe('USD');
    expect(getDefaultCurrencyForLanguage('ja')).toBe('JPY');
    expect(getDefaultCurrencyForLanguage('ko')).toBe('KRW');
    expect(getDefaultCurrencyForLanguage('zh-CN')).toBe('CNY');
    expect(getDefaultCurrencyForLanguage('es')).toBe('EUR');
  });

  it('formats all 6 currencies accurately (positive, showPlus, negative, zero, hidden)', () => {
    expect(formatMoney(150000, 'VND')).toBe('150.000 đ');
    expect(formatMoney(150000, 'VND', { showPlus: true })).toBe('+150.000 đ');
    expect(formatMoney(-35000, 'VND')).toBe('-35.000 đ');
    expect(formatMoney(0, 'VND', { showPlus: true })).toBe('0 đ');
    expect(formatMoney(999, 'VND', { hidden: true })).toBe('****** đ');

    expect(formatMoney(1250, 'USD')).toBe('$1,250');
    expect(formatMoney(1250, 'USD', { showPlus: true })).toBe('+$1,250');
    expect(formatMoney(-45, 'USD')).toBe('-$45');
    expect(formatMoney(0, 'USD', { showPlus: true })).toBe('$0');
    expect(formatMoney(50, 'USD', { hidden: true })).toBe('$******');

    expect(formatMoney(1200, 'EUR')).toBe('€1.200');
    expect(formatMoney(-30, 'EUR')).toBe('-€30');
    expect(formatMoney(10, 'EUR', { hidden: true })).toBe('€******');

    expect(formatMoney(15000, 'JPY')).toBe('¥15,000');
    expect(formatMoney(-500, 'JPY')).toBe('-¥500');
    expect(formatMoney(100, 'JPY', { hidden: true })).toBe('¥******');

    expect(formatMoney(50000, 'KRW')).toBe('₩50,000');
    expect(formatMoney(50000, 'KRW', { showPlus: true })).toBe('+₩50,000');
    expect(formatMoney(100, 'KRW', { hidden: true })).toBe('₩******');

    expect(formatMoney(880, 'CNY')).toBe('CN¥880');
    expect(formatMoney(-20, 'CNY')).toBe('-CN¥20');
    expect(formatMoney(10, 'CNY', { hidden: true })).toBe('CN¥******');
  });

  it('translates default account & category seed names across locales while preserving custom renames', () => {
    expect(localizeAccountName('acc_cash', 'Tiền mặt', 'en')).toBe('Cash');
    expect(localizeAccountName('acc_bank', 'Ngân hàng', 'ja')).toBe('銀行口座');
    expect(localizeAccountName('acc_ewallet', 'Ví điện tử', 'ko')).toBe('전자지갑');
    expect(localizeAccountName('acc_cash', 'My Secret Stash', 'en')).toBe('My Secret Stash');

    expect(localizeCategoryName('cat_exp_food', 'Ăn uống', 'en')).toBe('Food & Dining');
    expect(localizeCategoryName('cat_inc_salary', 'Lương', 'zh-CN')).toBe('工资');
    expect(localizeCategoryName('cat_exp_transport', 'Đi lại', 'es')).toBe('Transporte');
    expect(localizeCategoryName('cat_exp_food', 'Cafe Cuối Tuần', 'en')).toBe('Cafe Cuối Tuần');
    expect(localizeCategoryName('cat_custom_1', 'Side Hustle', 'ja')).toBe('Side Hustle');
  });

  it('updates store services (shop, quests, achievements, staff, CFO, CEO card, note chips) when switching language & currency', async () => {
    await useAppStore.getState().initApp({ inMemory: true });
    const today = getTodayIsoDate();

    await useAppStore.getState().saveTransaction({
      type: 'INCOME',
      amount: 5_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: today,
    });
    await useAppStore.getState().saveTransaction({
      type: 'EXPENSE',
      amount: 1_200,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: today,
    });

    // Switch to English -> currency auto-syncs to USD
    await useAppStore.getState().setLanguage('en');

    let state = useAppStore.getState();
    expect(state.settings.language).toBe('en');
    expect(state.settings.currency).toBe('USD');
    expect(state.shopItems.find((i) => i.id === 'item_plant_bonsai')?.name).toBe('Lucky Bonsai Tree');
    expect(state.quests.find((q) => q.key === 'daily_tx_1')?.title).toBe('Open the Books');
    expect(state.achievements.find((a) => a.id === 'ach_first_tx')?.title).toBe('Solid First Step');
    expect(state.staffStats.find((s) => s.staffId === 'staff_minh')?.roleTitle).toBe('Reception Lead');
    expect(state.cfoInsight?.advisories[0]?.title).toContain('$');
    expect(state.ceoReportCard?.highlights[0]).toContain('Monthly savings rate reached');
    expect(await useAppStore.getState().getNoteSuggestions('cat_exp_food')).toContain('Coffee');

    // Manual currency override while keeping English
    await useAppStore.getState().setCurrency('EUR');
    state = useAppStore.getState();
    expect(state.settings.language).toBe('en');
    expect(state.settings.currency).toBe('EUR');
    expect(state.cfoInsight?.advisories[0]?.title).toContain('€');

    // Switch to Japanese -> currency auto-syncs to JPY
    await useAppStore.getState().setLanguage('ja');

    state = useAppStore.getState();
    expect(state.settings.language).toBe('ja');
    expect(state.settings.currency).toBe('JPY');
    expect(state.shopItems.find((i) => i.id === 'item_plant_bonsai')?.name).toBe('開運盆栽ツリー');
    expect(state.quests.find((q) => q.key === 'daily_tx_1')?.title).toBe('帳簿スタート');
    expect(state.cfoInsight?.advisories[0]?.title).toContain('¥');
    expect(await useAppStore.getState().getNoteSuggestions('cat_exp_food')).toContain('コーヒー');

    // Restore back to Vietnamese -> currency auto-syncs back to VND
    await useAppStore.getState().setLanguage('vi');

    state = useAppStore.getState();
    expect(state.settings.language).toBe('vi');
    expect(state.settings.currency).toBe('VND');
    expect(state.shopItems.find((i) => i.id === 'item_plant_bonsai')?.name).toBe('Cây Bonsai Tài Lộc');
    expect(state.quests.find((q) => q.key === 'daily_tx_1')?.title).toBe('Khởi động sổ sách');
    expect(state.cfoInsight?.advisories[0]?.title).toContain('đ');
    expect(await useAppStore.getState().getNoteSuggestions('cat_exp_food')).toContain('Cà phê');
  });
});
