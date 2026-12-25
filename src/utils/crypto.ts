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
