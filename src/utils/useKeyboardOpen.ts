import { useEffect, useRef, useState } from 'react';

export interface KeyboardOpenState {
  isKeyboardOpen: boolean;
  keyboardOffsetPx: number;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const input = target as HTMLInputElement;
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'file'].includes(
      input.type
    );
  }
  return target.isContentEditable;
}

/**
 * Lightweight soft-keyboard hook:
 * - Uses native `--mlc-ime-bottom` / `mlc-ime-change` event from MainActivity (zero WebView resize!)
 * - Falls back to `visualViewport.resize` on browsers where native IME events do not fire.
 * - Guards state setters so React never re-renders on unchanged values.
 */
export function useKeyboardOpen(): KeyboardOpenState {
  const [inputFocused, setInputFocused] = useState(false);
  const [nativeImePx, setNativeImePx] = useState(0);
  const [vvOffsetPx, setVvOffsetPx] = useState(0);
  const blurTimerRef = useRef<number | null>(null);
  const hasNativeImeRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const handleFocusIn = (e: FocusEvent) => {
      if (!isEditableElement(e.target)) return;
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
      setInputFocused((prev) => (prev ? prev : true));
    };

    const handleFocusOut = (e: FocusEvent) => {
      if (!isEditableElement(e.target)) return;
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
      blurTimerRef.current = window.setTimeout(() => {
        if (!isEditableElement(document.activeElement)) {
          setInputFocused((prev) => (prev ? false : prev));
        }
        blurTimerRef.current = null;
      }, 120);
    };

    const handleNativeIme = (e: Event) => {
      const detail = (e as CustomEvent<{ height?: number }>).detail;
      const h = typeof detail?.height === 'number' && Number.isFinite(detail.height)
        ? Math.max(0, Math.round(detail.height))
        : 0;
      hasNativeImeRef.current = true;
      setNativeImePx((prev) => (prev === h ? prev : h));
    };

    const vv = window.visualViewport;
    const handleVvResize = () => {
      if (hasNativeImeRef.current || !vv) return;
      const offset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const clamped = offset > 48 ? offset : 0;
      setVvOffsetPx((prev) => (prev === clamped ? prev : clamped));
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    window.addEventListener('mlc-ime-change', handleNativeIme);
    vv?.addEventListener('resize', handleVvResize);

    return () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      window.removeEventListener('mlc-ime-change', handleNativeIme);
      vv?.removeEventListener('resize', handleVvResize);
    };
  }, []);

  const keyboardOffsetPx = nativeImePx > 0 ? nativeImePx : vvOffsetPx;
  return {
    isKeyboardOpen: inputFocused || keyboardOffsetPx > 0,
    keyboardOffsetPx,
  };
}
