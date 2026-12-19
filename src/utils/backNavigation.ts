import { useEffect, useRef } from 'react';

export type BackHandler = () => boolean;

const modalBackHandlers: BackHandler[] = [];

/**
 * Registers a LIFO hardware back handler (used by modals/drawers).
 * Returning `true` consumes the back event so lower layers stay open.
 */
export function registerBackHandler(handler: BackHandler): () => void {
  modalBackHandlers.push(handler);
  return () => {
    const idx = modalBackHandlers.lastIndexOf(handler);
    if (idx !== -1) {
      modalBackHandlers.splice(idx, 1);
    }
  };
}

export function clearBackHandlers(): void {
  modalBackHandlers.length = 0;
}

/**
 * Registers a LIFO Android hardware back handler while a modal/drawer is open.
 */
export function useModalBackHandler(open: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    return registerBackHandler(() => {
      onCloseRef.current();
      return true;
    });
  }, [open]);
}

export type BackPressAction =
  | 'IGNORED'
  | 'CLOSED_MODAL'
  | 'CLOSED_QUICK_ADD'
  | 'EXITED_PHOTO_MODE'
  | 'NAVIGATED_OFFICE'
  | 'PROMPT_EXIT'
  | 'EXIT_APP';

export interface BackPressDependencies {
  isLocked: boolean;
  quickAddOpen: boolean;
  photoMode: boolean;
  activeTab: string;
  closeQuickAdd: () => void;
  setPhotoMode: (enabled: boolean) => void;
  setActiveTab: (tab: 'OFFICE') => void | Promise<void>;
  onPromptExit: () => void;
  exitApp: () => void | Promise<void>;
}

export function createBackPressController(windowMs = 2000) {
  let lastPressAt = 0;

  const handleBackPress = (
    deps: BackPressDependencies,
    now = Date.now()
  ): BackPressAction => {
    if (deps.isLocked) {
      return 'IGNORED';
    }

    for (let i = modalBackHandlers.length - 1; i >= 0; i -= 1) {
      if (modalBackHandlers[i]()) {
        return 'CLOSED_MODAL';
      }
    }

    if (deps.quickAddOpen) {
      deps.closeQuickAdd();
      return 'CLOSED_QUICK_ADD';
    }

    if (deps.photoMode) {
      deps.setPhotoMode(false);
      return 'EXITED_PHOTO_MODE';
    }

    if (deps.activeTab !== 'OFFICE') {
      void deps.setActiveTab('OFFICE');
      return 'NAVIGATED_OFFICE';
    }

    if (lastPressAt > 0 && now - lastPressAt <= windowMs) {
      lastPressAt = 0;
      void deps.exitApp();
      return 'EXIT_APP';
    }

    lastPressAt = now;
    deps.onPromptExit();
    return 'PROMPT_EXIT';
  };

  const reset = () => {
    lastPressAt = 0;
  };

  return { handleBackPress, reset };
}
