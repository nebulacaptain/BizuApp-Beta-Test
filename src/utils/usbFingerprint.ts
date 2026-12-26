/**
 * Multi-protocol USB Fingerprint Integration for BizuApp Attendance Kiosk:
 *
 * 1. WebAuthn / FIDO2 / Windows Hello USB Fingerprint Sensors (DigitalPersona, Kensington,
 *    Eikon, built-in laptop fingerprint readers, Touch ID): enrolls a unique biometric
 *    credential per employee and verifies 1-touch clock-in / clock-out.
 * 2. Web Serial API (USB-COM Biometric Modules: R307, AS608, ZKTeco Serial, Arduino/ESP32):
 *    connects directly via USB serial port and listens for scanned finger IDs in real time.
 * 3. USB HID Keyboard-Wedge Scanners (ZKTeco/Anviz HID biometric & RFID readers):
 *    captures rapid USB scan codes and maps them directly to employees.
 */

export type BiometricLinkMode = 'webauthn' | 'serial' | 'hid';

export interface BiometricEnrollment {
  employeeId: string;
  employeeName: string;
  mode: BiometricLinkMode;
  /** Base64URL credentialId (for WebAuthn) or scanner ID/code (for Serial/HID) */
  token: string;
  label: string;
  enrolledAt: string;
}

const STORAGE_PREFIX = 'bizu_usb_fingerprints_v1_';

function toBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64: string): Uint8Array {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function loadBiometricEnrollments(branchId: string): BiometricEnrollment[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${branchId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is BiometricEnrollment =>
        Boolean(x) &&
        typeof x === 'object' &&
        typeof x.employeeId === 'string' &&
        typeof x.token === 'string' &&
        (x.mode === 'webauthn' || x.mode === 'serial' || x.mode === 'hid')
    );
  } catch {
    return [];
  }
}

export function saveBiometricEnrollments(
  branchId: string,
  enrollments: BiometricEnrollment[]
): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${branchId}`, JSON.stringify(enrollments));
  } catch {
    // ignore storage errors
  }
}

export function isWebAuthnAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    Boolean(navigator.credentials?.create) &&
    Boolean(navigator.credentials?.get)
  );
}

export interface SerialPortLike {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
}

interface WebSerialApi {
  requestPort: () => Promise<SerialPortLike>;
}

function getWebSerialApi(): WebSerialApi | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as unknown as { serial?: WebSerialApi }).serial;
}

export function isWebSerialAvailable(): boolean {
  return Boolean(getWebSerialApi());
}

/**
 * Enrolls a fingerprint via WebAuthn (Windows Hello USB reader, FIDO2 USB key, or built-in sensor).
 */
export async function enrollWebAuthnFingerprint(params: {
  employeeId: string;
  employeeName: string;
  businessName: string;
}): Promise<{ credentialId: string }> {
  if (!isWebAuthnAvailable()) {
    throw new Error('Este navegador no soporta lectores de huella WebAuthn / Windows Hello.');
  }
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userIdBytes = new TextEncoder().encode(params.employeeId.slice(0, 60));

  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: params.businessName || 'POS & Data Checador',
      },
      user: {
        id: userIdBytes,
        name: params.employeeName,
        displayName: params.employeeName,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 45000,
    },
  })) as PublicKeyCredential | null;

  if (!cred) {
    throw new Error('No se recibió respuesta del lector de huellas.');
  }
  return { credentialId: toBase64Url(cred.rawId) };
}

/**
 * Verifies a fingerprint against enrolled WebAuthn credentials and returns the matching employeeId.
 */
export async function verifyWebAuthnFingerprint(
  enrollments: BiometricEnrollment[]
): Promise<BiometricEnrollment> {
  if (!isWebAuthnAvailable()) {
    throw new Error('Este navegador no soporta verificación WebAuthn / Windows Hello.');
  }
  const webauthnList = enrollments.filter((e) => e.mode === 'webauthn');
  if (webauthnList.length === 0) {
    throw new Error('Aún no hay huellas enroladas en modo Windows Hello / USB FIDO2.');
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);

  const allowCredentials: PublicKeyCredentialDescriptor[] = webauthnList.map((e) => ({
    type: 'public-key',
    id: fromBase64Url(e.token).buffer as ArrayBuffer,
  }));

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials,
      userVerification: 'required',
      timeout: 45000,
    },
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error('Lectura de huella cancelada o sin coincidencia.');
  }

  const matchedId = toBase64Url(assertion.rawId);
  const match = webauthnList.find((e) => e.token === matchedId);
  if (!match) {
    throw new Error('Huella reconocida pero no está vinculada a ningún empleado de esta sucursal.');
  }
  return match;
}

/**
 * Requests a USB Serial (COM) biometric fingerprint reader port via Web Serial API.
 */
export async function requestUsbSerialFingerprintPort(
  baudRate = 9600
): Promise<{ port: SerialPortLike; label: string }> {
  const serialApi = getWebSerialApi();
  if (!serialApi) {
    throw new Error(
      'Web Serial solo funciona en Chrome o Edge de escritorio (PC/Windows/Mac/Linux).'
    );
  }
  const port = await serialApi.requestPort();
  await port.open({ baudRate });
  const info = port.getInfo ? port.getInfo() : {};
  const label =
    info.usbVendorId && info.usbProductId
      ? `USB Serial (${info.usbVendorId.toString(16).toUpperCase()}:${info.usbProductId
          .toString(16)
          .toUpperCase()})`
      : 'Lector Biométrico USB-Serial';
  return { port, label };
}

/**
 * Normalizes a raw scan line from a USB Serial or USB HID reader into a clean token.
 */
export function normalizeScannerToken(raw: string): string {
  return raw
    .replace(/[\r\n\t]/g, '')
    .trim()
    .slice(0, 64)
    .toUpperCase();
}
