import { useEffect, useState } from 'react';
import { Delete, Fingerprint, Lock } from 'lucide-react';
import { soundManager } from '../../audio/soundManager';
import { useI18n } from '../../i18n/useI18n';
import { useAppStore } from '../../store/useAppStore';
import { isBiometricAvailable } from '../../utils/nativeBridges';

const PIN_LOCKOUT_STORAGE_KEY = 'mlc_pin_lockout_v1';

function readPersistedLockout(): { attempts: number; lockedUntil: number | null } {
  try {
    if (typeof localStorage === 'undefined') return { attempts: 0, lockedUntil: null };
    const raw = localStorage.getItem(PIN_LOCKOUT_STORAGE_KEY);
    if (!raw) return { attempts: 0, lockedUntil: null };
    const parsed = JSON.parse(raw) as { attempts?: unknown; lockedUntil?: unknown };
    const lockedUntil =
      typeof parsed.lockedUntil === 'number' && parsed.lockedUntil > Date.now()
        ? parsed.lockedUntil
        : null;
    const attempts =
      typeof parsed.attempts === 'number' && parsed.attempts > 0
        ? Math.min(5, Math.trunc(parsed.attempts))
        : 0;
    if (!lockedUntil && attempts >= 5) {
      localStorage.removeItem(PIN_LOCKOUT_STORAGE_KEY);
      return { attempts: 0, lockedUntil: null };
    }
    return { attempts, lockedUntil };
  } catch {
    return { attempts: 0, lockedUntil: null };
  }
}

function writePersistedLockout(attempts: number, lockedUntil: number | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (attempts <= 0 && !lockedUntil) {
      localStorage.removeItem(PIN_LOCKOUT_STORAGE_KEY);
      return;
    }
    localStorage.setItem(PIN_LOCKOUT_STORAGE_KEY, JSON.stringify({ attempts, lockedUntil }));
  } catch {
    // Ignore restricted storage environments
  }
}

export function PinLockScreen() {
  const pinLength = useAppStore((s) => s.pinLength);
  const biometricEnabled = useAppStore((s) => s.settings.biometricEnabled);
  const verifyAndUnlockPin = useAppStore((s) => s.verifyAndUnlockPin);
  const unlockWithBiometric = useAppStore((s) => s.unlockWithBiometric);
  const { t } = useI18n();
  const [bioReady, setBioReady] = useState(false);

  useEffect(() => {
    if (!biometricEnabled) return;
    let active = true;
    void isBiometricAvailable().then((avail) => {
      if (!active || !avail) return;
      setBioReady(true);
      void unlockWithBiometric();
    });
    return () => {
      active = false;
    };
  }, [biometricEnabled, unlockWithBiometric]);

  const [initialLockout] = useState(() => readPersistedLockout());
  const [entered, setEntered] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(() =>
    initialLockout.lockedUntil ? t('pin.tooManyAttempts') : null
  );
  const [attempts, setAttempts] = useState(initialLockout.attempts);
  const [lockedUntil, setLockedUntil] = useState<number | null>(initialLockout.lockedUntil);
  const [remainingSec, setRemainingSec] = useState(() =>
    initialLockout.lockedUntil
      ? Math.max(0, Math.ceil((initialLockout.lockedUntil - Date.now()) / 1000))
      : 0
  );

  useEffect(() => {
    if (!lockedUntil) {
      setRemainingSec(0);
      return;
    }
    const tick = () => {
      const diff = Math.ceil((lockedUntil - Date.now()) / 1000);
      if (diff <= 0) {
        setLockedUntil(null);
        setRemainingSec(0);
        setAttempts(0);
        setErrorMsg(null);
        writePersistedLockout(0, null);
      } else {
        setRemainingSec(diff);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  const handleDigit = async (digit: string) => {
    if (lockedUntil && Date.now() < lockedUntil) return;
    soundManager.playTap();
    setErrorMsg(null);
    const next = entered + digit;
    if (next.length > pinLength) return;
    setEntered(next);

    if (next.length === pinLength) {
      const ok = await verifyAndUnlockPin(next);
      if (!ok) {
        const nextAttempts = attempts + 1;
        setAttempts(nextAttempts);
        setEntered('');
        if (nextAttempts >= 5) {
          const until = Date.now() + 15_000;
          setLockedUntil(until);
          writePersistedLockout(nextAttempts, until);
          setErrorMsg(t('pin.tooManyAttempts'));
        } else {
          writePersistedLockout(nextAttempts, null);
          setErrorMsg(t('pin.attemptsLeft', { left: 5 - nextAttempts }));
        }
      } else {
        writePersistedLockout(0, null);
        soundManager.playCoinIn();
      }
    }
  };

  const handleBackspace = () => {
    soundManager.playTap();
    setEntered((prev) => prev.slice(0, -1));
  };

  return (
    <main className="mx-auto flex h-full w-full max-w-md flex-col items-center justify-between bg-gradient-to-b from-sky-100 via-slate-50 to-amber-50 px-6 py-10 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      <div className="mt-8 flex flex-col items-center text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-3xl border-b-4 border-blue-800 bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-md">
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-lg font-bold text-slate-900">{t('settings.pinLockTitle')}</h1>
        <p className="mt-1 text-xs text-slate-500">
          {t('pin.promptLength', { length: pinLength })}
        </p>

        {/* PIN Dot Indicators */}
        <div className="mt-6 flex gap-3">
          {Array.from({ length: pinLength }).map((_, idx) => {
            const filled = idx < entered.length;
            return (
              <span
                key={idx}
                className={`h-3.5 w-3.5 rounded-full transition-all ${
                  filled ? 'scale-110 bg-slate-900' : 'bg-slate-200 ring-1 ring-slate-300'
                }`}
              />
            );
          })}
        </div>

        {errorMsg && (
          <p className="mt-4 rounded-2xl bg-rose-50 px-3 py-1.5 text-xs font-semibold text-expense">
            {remainingSec > 0 ? t('pin.waitSeconds', { sec: remainingSec }) : errorMsg}
          </p>
        )}
      </div>

      {/* Numeric Keypad */}
      <div className="grid w-full max-w-xs grid-cols-3 gap-3 pb-4">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => void handleDigit(d)}
            className="flex h-14 items-center justify-center rounded-2xl border-b-2 border-slate-200 bg-white text-lg font-bold text-slate-900 shadow-sm ring-1 ring-slate-200/80 active:translate-y-0.5 active:bg-slate-100"
          >
            {d}
          </button>
        ))}
        {bioReady ? (
          <button
            type="button"
            data-testid="biometric-unlock-btn"
            onClick={() => void unlockWithBiometric()}
            aria-label={t('pin.biometricUnlockAria')}
            className="flex h-14 items-center justify-center rounded-2xl border-b-2 border-indigo-200 bg-indigo-50 text-indigo-700 shadow-sm ring-1 ring-indigo-200 active:translate-y-0.5 dark:border-indigo-900 dark:bg-indigo-950/70 dark:text-indigo-300 dark:ring-indigo-800"
          >
            <Fingerprint className="h-6 w-6" />
          </button>
        ) : (
          <div />
        )}
        <button
          type="button"
          onClick={() => void handleDigit('0')}
          className="flex h-14 items-center justify-center rounded-2xl border-b-2 border-slate-200 bg-white text-lg font-bold text-slate-900 shadow-sm ring-1 ring-slate-200/80 active:translate-y-0.5 active:bg-slate-100"
        >
          0
        </button>
        <button
          type="button"
          onClick={handleBackspace}
          aria-label={t('quickAdd.backspaceAria')}
          className="flex h-14 items-center justify-center rounded-2xl border-b-2 border-slate-200 bg-white text-slate-700 shadow-sm ring-1 ring-slate-200/80 active:translate-y-0.5"
        >
          <Delete className="h-5 w-5" />
        </button>
      </div>
    </main>
  );
}
