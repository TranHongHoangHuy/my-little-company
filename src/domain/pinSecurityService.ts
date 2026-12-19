import type { ISqliteDriver } from '../db/types';

const PIN_PATTERN = /^\d{4,6}$/;
const PBKDF2_PREFIX = 'pbkdf2_v1:';
const PBKDF2_ITERATIONS = 100_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPinLegacySha256(salt: string, pin: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

async function hashPinPbkdf2(salt: string, pin: string): Promise<string> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return `${PBKDF2_PREFIX}${bytesToHex(new Uint8Array(derived))}`;
}

function generateSalt(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export class PinSecurityService {
  constructor(private driver: ISqliteDriver) {}

  async hasPin(): Promise<boolean> {
    const rows = await this.driver.query<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = 'pin_hash'"
    );
    return rows.length > 0 && rows[0].value.length > 0;
  }

  async getPinLength(): Promise<number> {
    const rows = await this.driver.query<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = 'pin_length'"
    );
    const len = rows.length > 0 ? Number(rows[0].value) : 4;
    return len >= 4 && len <= 6 ? len : 4;
  }

  async setupPin(pin: string): Promise<void> {
    if (!PIN_PATTERN.test(pin)) {
      throw new Error('Mã PIN phải gồm 4 đến 6 chữ số');
    }
    const salt = generateSalt();
    const digest = await hashPinPbkdf2(salt, pin);

    await this.driver.transaction(async (tx) => {
      await tx.run(
        "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('pin_salt', ?)",
        [salt]
      );
      await tx.run(
        "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('pin_hash', ?)",
        [digest]
      );
      await tx.run(
        "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('pin_length', ?)",
        [String(pin.length)]
      );
    });
  }

  async verifyPin(pin: string): Promise<boolean> {
    if (!PIN_PATTERN.test(pin)) return false;
    const rows = await this.driver.query<{ key: string; value: string }>(
      "SELECT key, value FROM app_settings WHERE key IN ('pin_salt', 'pin_hash')"
    );
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const salt = map.get('pin_salt');
    const storedHash = map.get('pin_hash');
    if (!salt || !storedHash) return false;

    if (storedHash.startsWith(PBKDF2_PREFIX)) {
      const candidateHash = await hashPinPbkdf2(salt, pin);
      return candidateHash === storedHash;
    }

    const legacyHash = await hashPinLegacySha256(salt, pin);
    if (legacyHash !== storedHash) return false;

    // Transparently upgrade verified legacy SHA-256 hash to PBKDF2
    const upgradedSalt = generateSalt();
    const upgradedHash = await hashPinPbkdf2(upgradedSalt, pin);
    await this.driver.transaction(async (tx) => {
      await tx.run(
        "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('pin_salt', ?)",
        [upgradedSalt]
      );
      await tx.run(
        "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('pin_hash', ?)",
        [upgradedHash]
      );
    });
    return true;
  }

  async changePin(oldPin: string, newPin: string): Promise<void> {
    const ok = await this.verifyPin(oldPin);
    if (!ok) {
      throw new Error('Mã PIN hiện tại không chính xác');
    }
    await this.setupPin(newPin);
  }

  async disablePin(currentPin: string): Promise<void> {
    const ok = await this.verifyPin(currentPin);
    if (!ok) {
      throw new Error('Mã PIN hiện tại không chính xác');
    }
    await this.driver.run(
      "DELETE FROM app_settings WHERE key IN ('pin_salt', 'pin_hash', 'pin_length')"
    );
  }
}
