// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '../../store/useAppStore';
import { useKeyboardOpen } from '../../utils/useKeyboardOpen';
import { TopHud } from '../hud/TopHud';

describe('v2.3 TopHud Dynamic Island & Native IME Hook', () => {
  beforeEach(async () => {
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    cleanup();
    await useAppStore.getState().closeAppDb();
  });

  it('toggles between full TopHud and Dynamic Island pill manually and auto-compacts when keyboard opens', () => {
    const { rerender } = render(<TopHud />);
    const collapseBtn = screen.getByTestId('tophud-collapse-btn');
    fireEvent.click(collapseBtn);

    const island = screen.getByTestId('tophud-dynamic-island');
    expect(island).toBeInTheDocument();

    fireEvent.click(island);
    expect(screen.getByTestId('tophud-collapse-btn')).toBeInTheDocument();

    rerender(<TopHud autoCompact />);
    expect(screen.getByTestId('tophud-dynamic-island')).toBeInTheDocument();
  });

  it('responds to native mlc-ime-change events without resizing WebView', () => {
    const { result } = renderHook(() => useKeyboardOpen());
    expect(result.current.isKeyboardOpen).toBe(false);
    expect(result.current.keyboardOffsetPx).toBe(0);

    act(() => {
      window.dispatchEvent(new CustomEvent('mlc-ime-change', { detail: { height: 320 } }));
    });
    expect(result.current.isKeyboardOpen).toBe(true);
    expect(result.current.keyboardOffsetPx).toBe(320);

    act(() => {
      window.dispatchEvent(new CustomEvent('mlc-ime-change', { detail: { height: 0 } }));
    });
    expect(result.current.isKeyboardOpen).toBe(false);
    expect(result.current.keyboardOffsetPx).toBe(0);
  });
});
