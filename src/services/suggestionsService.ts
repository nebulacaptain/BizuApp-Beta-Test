import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  SUGGESTION_CATEGORY_META,
  SUGGESTION_LIMITS,
  type AppSuggestionRecord,
  type SuggestionCategory,
  type SuggestionStatus,
} from '../types/bizu';
import { generateSafeId } from '../utils/calculations';
import { hasElectronDesktopBridge } from '../utils/productionBridge';

const SUGGESTIONS_COL = 'appSuggestions';
export const CREATOR_SUPPORT_EMAIL = 'hypnofloyd@gmail.com';

const VALID_CATEGORIES: SuggestionCategory[] = [
  'nueva_funcion',
  'mejora',
  'error',
  'diseno',
  'otro',
];
const VALID_STATUSES: SuggestionStatus[] = [
  'recibida',
  'en_revision',
  'implementada',
  'descartada',
];

function sanitizeText(raw: string, maxLen: number): string {
  return String(raw || '').trim().slice(0, maxLen);
}

export function detectClientPlatformInfo(): string {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'Entorno Web';
  }
  const runtime = hasElectronDesktopBridge()
    ? 'App Windows'
    : window.matchMedia?.('(display-mode: standalone)').matches
      ? 'PWA Instalada'
      : 'Navegador Web';
  const ua = navigator.userAgent || '';
  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /Android/i.test(ua)
      ? 'Android'
      : /iPhone|iPad|iPod/i.test(ua)
        ? 'iOS'
        : /Mac OS X|Macintosh/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Otro OS';
  const viewport = `${window.innerWidth}x${window.innerHeight}`;
  return sanitizeText(`${runtime} · ${os} · ${viewport}`, SUGGESTION_LIMITS.PLATFORM_INFO_MAX);
}

function sortSuggestionsNewestFirst(items: AppSuggestionRecord[]): AppSuggestionRecord[] {
  return [...items].sort((a, b) => {
    const aMs = a.createdAt?.toMillis?.() ?? 0;
    const bMs = b.createdAt?.toMillis?.() ?? 0;
    if (bMs !== aMs) return bMs - aMs;
    return a.id.localeCompare(b.id);
  });
}

function mapSuggestionDoc(id: string, raw: Record<string, unknown>): AppSuggestionRecord {
  const category = VALID_CATEGORIES.includes(raw.category as SuggestionCategory)
    ? (raw.category as SuggestionCategory)
    : 'otro';
  const status = VALID_STATUSES.includes(raw.status as SuggestionStatus)
    ? (raw.status as SuggestionStatus)
    : 'recibida';
  return {
    id,
    ownerId: String(raw.ownerId || ''),
    senderName: String(raw.senderName || 'Usuario'),
    senderEmail: String(raw.senderEmail || ''),
    branchName: String(raw.branchName || ''),
    category,
    subject: String(raw.subject || ''),
    message: String(raw.message || ''),
    appVersion: String(raw.appVersion || '1.0.3'),
    platformInfo: String(raw.platformInfo || ''),
    status,
    adminNote: String(raw.adminNote || ''),
    emailDispatched: Boolean(raw.emailDispatched),
    createdAt: raw.createdAt as AppSuggestionRecord['createdAt'],
    updatedAt: raw.updatedAt as AppSuggestionRecord['updatedAt'],
  };
}

export async function createAppSuggestion(params: {
  uid: string;
  senderName: string;
  senderEmail: string;
  branchName: string;
  category: SuggestionCategory;
  subject: string;
  message: string;
  appVersion: string;
  platformInfo?: string;
}): Promise<{ id: string; payload: Omit<AppSuggestionRecord, 'id' | 'createdAt' | 'updatedAt'> }> {
  const subject = sanitizeText(params.subject, SUGGESTION_LIMITS.SUBJECT_MAX);
  const message = sanitizeText(params.message, SUGGESTION_LIMITS.MESSAGE_MAX);
  if (subject.length < SUGGESTION_LIMITS.SUBJECT_MIN) {
    throw new Error(`El asunto debe tener al menos ${SUGGESTION_LIMITS.SUBJECT_MIN} caracteres.`);
  }
  if (message.length < SUGGESTION_LIMITS.MESSAGE_MIN) {
    throw new Error(`Describe tu sugerencia con al menos ${SUGGESTION_LIMITS.MESSAGE_MIN} caracteres.`);
  }

  const id = generateSafeId('sug');
  const category = VALID_CATEGORIES.includes(params.category) ? params.category : 'mejora';
  const senderName =
    sanitizeText(params.senderName, SUGGESTION_LIMITS.SENDER_NAME_MAX) || 'Usuario POS & Data';
  const senderEmail = sanitizeText(params.senderEmail, SUGGESTION_LIMITS.SENDER_EMAIL_MAX);
  const branchName = sanitizeText(params.branchName, SUGGESTION_LIMITS.BRANCH_NAME_MAX);
  const appVersion =
    sanitizeText(params.appVersion, SUGGESTION_LIMITS.APP_VERSION_MAX) || '1.0.3';
  const platformInfo = sanitizeText(
    params.platformInfo ?? detectClientPlatformInfo(),
    SUGGESTION_LIMITS.PLATFORM_INFO_MAX,
  );

  const payload = {
    ownerId: params.uid,
    senderName,
    senderEmail,
    branchName,
    category,
    subject,
    message,
    appVersion,
    platformInfo,
    status: 'recibida' as SuggestionStatus,
    adminNote: '',
    emailDispatched: false,
  };

  const path = `${SUGGESTIONS_COL}/${id}`;
  try {
    await setDoc(doc(db, SUGGESTIONS_COL, id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    throw error;
  }
}

export async function markSuggestionEmailDispatched(suggestionId: string): Promise<void> {
  const path = `${SUGGESTIONS_COL}/${suggestionId}`;
  try {
    await updateDoc(doc(db, SUGGESTIONS_COL, suggestionId), {
      emailDispatched: true,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Best-effort flag update; suggestion is already saved in Firestore
  }
}

export async function updateAppSuggestionAdmin(
  suggestionId: string,
  updates: { status: SuggestionStatus; adminNote: string },
): Promise<void> {
  const status = VALID_STATUSES.includes(updates.status) ? updates.status : 'recibida';
  const adminNote = sanitizeText(updates.adminNote, SUGGESTION_LIMITS.ADMIN_NOTE_MAX);
  const path = `${SUGGESTIONS_COL}/${suggestionId}`;
  try {
    await updateDoc(doc(db, SUGGESTIONS_COL, suggestionId), {
      status,
      adminNote,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function deleteAppSuggestion(suggestionId: string): Promise<void> {
  const path = `${SUGGESTIONS_COL}/${suggestionId}`;
  try {
    await deleteDoc(doc(db, SUGGESTIONS_COL, suggestionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export function subscribeMySuggestions(
  uid: string,
  onData: (items: AppSuggestionRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(
    collection(db, SUGGESTIONS_COL),
    where('ownerId', '==', uid),
    limit(60),
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => mapSuggestionDoc(d.id, d.data() as Record<string, unknown>));
      onData(sortSuggestionsNewestFirst(rows));
    },
    (error) => {
      if (onError) onError(error);
    },
  );
}

export function subscribeAllSuggestionsAdmin(
  onData: (items: AppSuggestionRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, SUGGESTIONS_COL), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => mapSuggestionDoc(d.id, d.data() as Record<string, unknown>));
      onData(sortSuggestionsNewestFirst(rows));
    },
    (error) => {
      if (onError) onError(error);
    },
  );
}

export function buildSuggestionMailtoHref(params: {
  toEmail?: string;
  category: SuggestionCategory;
  subject: string;
  message: string;
  senderName: string;
  senderEmail: string;
  branchName: string;
  appVersion: string;
  platformInfo: string;
  suggestionId?: string;
}): string {
  const rawTo = (params.toEmail || CREATOR_SUPPORT_EMAIL).trim();
  const safeTo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawTo) ? rawTo : CREATOR_SUPPORT_EMAIL;
  const catLabel = SUGGESTION_CATEGORY_META[params.category]?.label ?? 'Sugerencia';
  const mailSubject = `[POS & Data · ${catLabel}] ${params.subject.trim()}`;
  const bodyLines = [
    `Hola, envío esta sugerencia desde POS & Data v${params.appVersion}:`,
    '',
    `Categoría: ${catLabel}`,
    `Asunto: ${params.subject.trim()}`,
    `Remitente: ${params.senderName}${params.senderEmail ? ` (${params.senderEmail})` : ''}`,
    `Sucursal: ${params.branchName || 'Sin sucursal'}`,
    `Dispositivo: ${params.platformInfo || 'No especificado'}`,
    ...(params.suggestionId ? [`Folio interno: ${params.suggestionId}`] : []),
    '',
    'Mensaje:',
    params.message.trim(),
  ];
  return `mailto:${encodeURIComponent(safeTo)}?subject=${encodeURIComponent(mailSubject)}&body=${encodeURIComponent(bodyLines.join('\n'))}`;
}
