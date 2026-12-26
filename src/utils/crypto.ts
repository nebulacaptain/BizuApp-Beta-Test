// Cryptographic helpers for per-branch passcodes using browser-native Web Crypto API (PBKDF2-SHA256).
// Passcodes are never stored in plaintext in Firestore or localStorage.

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

export const PASSCODE_MIN_LENGTH = 4;
export const PASSCODE_MAX_LENGTH = 64;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePbkdf2Hex(passcode: string, saltBytes: Uint8Array): Promise<string> {
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(passcode),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const saltBuffer = saltBytes.buffer.slice(
    saltBytes.byteOffset,
    saltBytes.byteOffset + saltBytes.byteLength,
  ) as ArrayBuffer;
  const bits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    HASH_BITS,
  );
  return bytesToHex(new Uint8Array(bits));
}

export function validateBranchPasscode(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length < PASSCODE_MIN_LENGTH) {
    return `La contraseña de la sucursal debe tener al menos ${PASSCODE_MIN_LENGTH} caracteres.`;
  }
  if (trimmed.length > PASSCODE_MAX_LENGTH) {
    return `La contraseña no puede exceder ${PASSCODE_MAX_LENGTH} caracteres.`;
  }
  return null;
}

export async function hashBranchPasscode(
  rawPasscode: string,
): Promise<{ passcodeSalt: string; passcodeHash: string }> {
  const err = validateBranchPasscode(rawPasscode);
  if (err) throw new Error(err);

  const salt = new Uint8Array(SALT_BYTES);
  window.crypto.getRandomValues(salt);
  const passcodeSalt = bytesToHex(salt);
  const passcodeHash = await derivePbkdf2Hex(rawPasscode.trim(), salt);
  return { passcodeSalt, passcodeHash };
}

export async function verifyBranchPasscode(
  rawPasscode: string,
  passcodeSalt: string,
  passcodeHash: string,
): Promise<boolean> {
  if (!passcodeSalt || !passcodeHash || !rawPasscode.trim()) return false;
  if (!/^[a-f0-9]{16,64}$/.test(passcodeSalt) || !/^[a-f0-9]{32,128}$/.test(passcodeHash)) {
    return false;
  }
  try {
    const derived = await derivePbkdf2Hex(rawPasscode.trim(), hexToBytes(passcodeSalt));
    return constantTimeEqualHex(derived, passcodeHash.toLowerCase());
  } catch {
    return false;
  }
}

const LOCKOUT_MAX_ATTEMPTS = 5;
const LOCKOUT_BASE_MS = 60_000;
const LOCKOUT_MAX_MS = 300_000;
const LOCKOUT_STORAGE_PREFIX = 'posdata_passcode_lock_v1_';

interface LockoutState {
  attempts: number;
  lockoutLevel: number;
  lockedUntil: number;
}

const memoryLockoutStore = new Map<string, LockoutState>();

function readLockoutState(scopeKey: string): LockoutState {
  const cleanKey = scopeKey.trim() || 'default';
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const raw = window.sessionStorage.getItem(`${LOCKOUT_STORAGE_PREFIX}${cleanKey}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LockoutState>;
        return {
          attempts: Number(parsed.attempts) || 0,
          lockoutLevel: Number(parsed.lockoutLevel) || 0,
          lockedUntil: Number(parsed.lockedUntil) || 0,
        };
      }
    } catch {
      // fallback to memory map
    }
  }
  return memoryLockoutStore.get(cleanKey) ?? { attempts: 0, lockoutLevel: 0, lockedUntil: 0 };
}

function writeLockoutState(scopeKey: string, state: LockoutState): void {
  const cleanKey = scopeKey.trim() || 'default';
  memoryLockoutStore.set(cleanKey, state);
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(`${LOCKOUT_STORAGE_PREFIX}${cleanKey}`, JSON.stringify(state));
    } catch {
      // ignore storage errors
    }
  }
}

export function getPasscodeLockoutRemainingMs(scopeKey: string, nowMs = Date.now()): number {
  const st = readLockoutState(scopeKey);
  if (st.lockedUntil <= nowMs) return 0;
  return st.lockedUntil - nowMs;
}

export function recordPasscodeFailure(
  scopeKey: string,
  nowMs = Date.now(),
): { attempts: number; lockedMs: number; remainingBeforeLock: number } {
  const current = readLockoutState(scopeKey);
  if (current.lockedUntil > nowMs) {
    const lockedMs = current.lockedUntil - nowMs;
    return { attempts: current.attempts, lockedMs, remainingBeforeLock: 0 };
  }

  const nextAttempts = current.attempts + 1;
  if (nextAttempts >= LOCKOUT_MAX_ATTEMPTS) {
    const nextLevel = current.lockoutLevel + 1;
    const lockedMs = Math.min(LOCKOUT_MAX_MS, LOCKOUT_BASE_MS * Math.pow(2, nextLevel - 1));
    writeLockoutState(scopeKey, {
      attempts: 0,
      lockoutLevel: nextLevel,
      lockedUntil: nowMs + lockedMs,
    });
    return { attempts: nextAttempts, lockedMs, remainingBeforeLock: 0 };
  }

  writeLockoutState(scopeKey, {
    attempts: nextAttempts,
    lockoutLevel: current.lockoutLevel,
    lockedUntil: 0,
  });
  return {
    attempts: nextAttempts,
    lockedMs: 0,
    remainingBeforeLock: Math.max(0, LOCKOUT_MAX_ATTEMPTS - nextAttempts),
  };
}

export function clearPasscodeFailures(scopeKey: string): void {
  const cleanKey = scopeKey.trim() || 'default';
  memoryLockoutStore.delete(cleanKey);
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(`${LOCKOUT_STORAGE_PREFIX}${cleanKey}`);
    } catch {
      // ignore
    }
  }
}
