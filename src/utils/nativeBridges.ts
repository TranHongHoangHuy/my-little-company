import { Capacitor, registerPlugin } from '@capacitor/core';
import type { LanguageCode } from '../i18n';

interface VoiceInputPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  startListening(options?: { locale?: string; prompt?: string }): Promise<{ text: string }>;
}

interface BiometricAuthPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  authenticate(options?: {
    title?: string;
    subtitle?: string;
    cancelLabel?: string;
  }): Promise<{ verified: boolean }>;
}

export type WidgetActionType = 'quick_add' | 'scan_receipt' | 'voice_log';

interface WidgetBridgePlugin {
  updateSummary(payload: {
    title: string;
    assetsLabel: string;
    assetsValue: string;
    todayExpenseLabel: string;
    todayExpenseValue: string;
    btnQuickAdd: string;
    btnScan: string;
    btnVoice: string;
    hideBalance: boolean;
  }): Promise<{ ok: boolean }>;
  consumePendingAction(): Promise<{ action: string | null }>;
}

const VoiceInput = registerPlugin<VoiceInputPlugin>('VoiceInput');
const BiometricAuth = registerPlugin<BiometricAuthPlugin>('BiometricAuth');
const WidgetBridge = registerPlugin<WidgetBridgePlugin>('WidgetBridge');

export function languageToSpeechLocale(lang: LanguageCode): string {
  switch (lang) {
    case 'vi':
      return 'vi-VN';
    case 'en':
      return 'en-US';
    case 'ja':
      return 'ja-JP';
    case 'ko':
      return 'ko-KR';
    case 'zh-CN':
      return 'zh-CN';
    case 'es':
      return 'es-ES';
    default:
      return 'vi-VN';
  }
}

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}
interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function getWebSpeechCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export async function isVoiceInputAvailable(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await VoiceInput.isAvailable();
      return Boolean(res?.available);
    } catch {
      return false;
    }
  }
  return Boolean(getWebSpeechCtor());
}

function normalizeVoiceError(err: unknown): Error {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : String(err ?? '');
  if (raw.includes('PERMISSION_DENIED') || raw.includes('not-allowed')) {
    return new Error('PERMISSION_DENIED');
  }
  if (raw.includes('VOICE_UNAVAILABLE') || raw.includes('service-not-allowed')) {
    return new Error('VOICE_UNAVAILABLE');
  }
  return new Error(raw || 'VOICE_ERROR');
}

export async function captureVoiceText(options: {
  locale: string;
  prompt?: string;
}): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await VoiceInput.startListening(options);
      return (res?.text ?? '').trim();
    } catch (err) {
      throw normalizeVoiceError(err);
    }
  }

  const Ctor = getWebSpeechCtor();
  if (!Ctor) {
    throw new Error('VOICE_UNAVAILABLE');
  }

  return new Promise<string>((resolve, reject) => {
    const rec = new Ctor();
    rec.lang = options.locale;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let settled = false;

    rec.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
      if (!settled) {
        settled = true;
        resolve(text);
      }
    };
    rec.onerror = (err) => {
      if (!settled) {
        settled = true;
        reject(new Error(err?.error || 'VOICE_ERROR'));
      }
    };
    rec.onend = () => {
      if (!settled) {
        settled = true;
        resolve('');
      }
    };
    try {
      rec.start();
    } catch (e) {
      if (!settled) {
        settled = true;
        reject(e);
      }
    }
  });
}

export async function isBiometricAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const res = await BiometricAuth.isAvailable();
    return Boolean(res?.available);
  } catch {
    return false;
  }
}

export async function authenticateWithBiometric(options: {
  title: string;
  subtitle: string;
  cancelLabel: string;
}): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const res = await BiometricAuth.authenticate(options);
    return Boolean(res?.verified);
  } catch {
    return false;
  }
}

export async function syncHomeWidgetSnapshot(payload: {
  title: string;
  assetsLabel: string;
  assetsValue: string;
  todayExpenseLabel: string;
  todayExpenseValue: string;
  btnQuickAdd: string;
  btnScan: string;
  btnVoice: string;
  hideBalance: boolean;
}): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await WidgetBridge.updateSummary(payload);
  } catch {
    // Widget is optional; ignore bridge errors on older builds
  }
}

export async function consumePendingWidgetAction(): Promise<WidgetActionType | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const res = await WidgetBridge.consumePendingAction();
    const act = res?.action;
    if (act === 'quick_add' || act === 'scan_receipt' || act === 'voice_log') {
      return act;
    }
    return null;
  } catch {
    return null;
  }
}
