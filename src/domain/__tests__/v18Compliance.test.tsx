// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pkg from '../../../package.json';
import { SettingsScreen } from '../../components/settings/SettingsScreen';
import { useAppStore } from '../../store/useAppStore';
import {
  clearBackHandlers,
  createBackPressController,
  registerBackHandler,
} from '../../utils/backNavigation';
import { APP_VERSION } from '../legalInfo';

describe('v1.8 Android Compliance, Legal UI & Back Navigation', () => {
  beforeEach(async () => {
    clearBackHandlers();
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    clearBackHandlers();
    cleanup();
    await useAppStore.getState().closeAppDb();
  });

  it('keeps APP_VERSION synchronized with package.json', () => {
    expect(APP_VERSION).toBe(pkg.version);
  });

  it('handles hardware back press priority chain and double-press-to-exit window cleanly', () => {
    const controller = createBackPressController(2000);
    const closeQuickAdd = vi.fn();
    const setPhotoMode = vi.fn();
    const setActiveTab = vi.fn();
    const onPromptExit = vi.fn();
    const exitApp = vi.fn();

    // 1. Locked PIN screen ignores hardware back
    expect(
      controller.handleBackPress(
        {
          isLocked: true,
          quickAddOpen: true,
          photoMode: true,
          activeTab: 'SETTINGS',
          closeQuickAdd,
          setPhotoMode,
          setActiveTab,
          onPromptExit,
          exitApp,
        },
        1000
      )
    ).toBe('IGNORED');
    expect(closeQuickAdd).not.toHaveBeenCalled();

    // 2. Registered modal handlers run in LIFO order before lower layers
    const firstModal = vi.fn(() => true);
    const secondModal = vi.fn(() => true);
    const unregFirst = registerBackHandler(firstModal);
    const unregSecond = registerBackHandler(secondModal);

    expect(
      controller.handleBackPress(
        {
          isLocked: false,
          quickAddOpen: true,
          photoMode: false,
          activeTab: 'SETTINGS',
          closeQuickAdd,
          setPhotoMode,
          setActiveTab,
          onPromptExit,
          exitApp,
        },
        1100
      )
    ).toBe('CLOSED_MODAL');
    expect(secondModal).toHaveBeenCalledTimes(1);
    expect(firstModal).not.toHaveBeenCalled();

    unregSecond();
    unregFirst();

    // 3. QuickAdd sheet closes before PhotoMode / Tab navigation
    expect(
      controller.handleBackPress(
        {
          isLocked: false,
          quickAddOpen: true,
          photoMode: true,
          activeTab: 'OFFICE',
          closeQuickAdd,
          setPhotoMode,
          setActiveTab,
          onPromptExit,
          exitApp,
        },
        1200
      )
    ).toBe('CLOSED_QUICK_ADD');
    expect(closeQuickAdd).toHaveBeenCalledTimes(1);

    // 4. PhotoMode exits before changing tabs
    expect(
      controller.handleBackPress(
        {
          isLocked: false,
          quickAddOpen: false,
          photoMode: true,
          activeTab: 'OFFICE',
          closeQuickAdd,
          setPhotoMode,
          setActiveTab,
          onPromptExit,
          exitApp,
        },
        1300
      )
    ).toBe('EXITED_PHOTO_MODE');
    expect(setPhotoMode).toHaveBeenCalledWith(false);

    // 5. Non-OFFICE tab returns to OFFICE
    expect(
      controller.handleBackPress(
        {
          isLocked: false,
          quickAddOpen: false,
          photoMode: false,
          activeTab: 'REPORTS',
          closeQuickAdd,
          setPhotoMode,
          setActiveTab,
          onPromptExit,
          exitApp,
        },
        1400
      )
    ).toBe('NAVIGATED_OFFICE');
    expect(setActiveTab).toHaveBeenCalledWith('OFFICE');

    // 6. Double-press-to-exit window on root OFFICE tab
    const rootDeps = {
      isLocked: false,
      quickAddOpen: false,
      photoMode: false,
      activeTab: 'OFFICE',
      closeQuickAdd,
      setPhotoMode,
      setActiveTab,
      onPromptExit,
      exitApp,
    };

    expect(controller.handleBackPress(rootDeps, 5000)).toBe('PROMPT_EXIT');
    expect(onPromptExit).toHaveBeenCalledTimes(1);
    expect(exitApp).not.toHaveBeenCalled();

    // Outside 2000ms window -> re-prompts instead of exiting
    expect(controller.handleBackPress(rootDeps, 7500)).toBe('PROMPT_EXIT');
    expect(onPromptExit).toHaveBeenCalledTimes(2);
    expect(exitApp).not.toHaveBeenCalled();

    // Within 2000ms window -> exits app cleanly
    expect(controller.handleBackPress(rootDeps, 8900)).toBe('EXIT_APP');
    expect(exitApp).toHaveBeenCalledTimes(1);
  });

  it('renders Legal & Privacy card in Settings, opens Privacy Policy and Open-Source Licenses modals, and supports hardware Back close', () => {
    render(<SettingsScreen />);

    expect(screen.getByTestId('settings-legal-card')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`v${pkg.version.replace(/\./g, '\\.')}`))).toBeInTheDocument();

    // Open Privacy Policy modal
    fireEvent.click(screen.getByTestId('open-privacy-policy-btn'));
    const privacyModal = screen.getByTestId('privacy-policy-modal');
    expect(privacyModal).toBeInTheDocument();
    expect(privacyModal.textContent).toContain('SQLite');
    expect(privacyModal.textContent).not.toMatch(/github\.(com|io)/i);

    // Hardware Back closes Privacy Policy modal cleanly
    const controller = createBackPressController(2000);
    let backAction: string | undefined;
    act(() => {
      backAction = controller.handleBackPress({
        isLocked: false,
        quickAddOpen: false,
        photoMode: false,
        activeTab: 'SETTINGS',
        closeQuickAdd: vi.fn(),
        setPhotoMode: vi.fn(),
        setActiveTab: vi.fn(),
        onPromptExit: vi.fn(),
        exitApp: vi.fn(),
      });
    });
    expect(backAction).toBe('CLOSED_MODAL');
    expect(screen.queryByTestId('privacy-policy-modal')).not.toBeInTheDocument();

    // Open Open-Source Licenses modal
    fireEvent.click(screen.getByTestId('open-licenses-btn'));
    const licensesModal = screen.getByTestId('open-source-licenses-modal');
    expect(licensesModal).toBeInTheDocument();
    expect(licensesModal.textContent).toContain('React & React DOM');
    expect(licensesModal.textContent).toContain('Three.js');
    expect(licensesModal.textContent).toContain('Capacitor Core');
    expect(licensesModal.textContent).toContain('SQLCipher');
  });
});
