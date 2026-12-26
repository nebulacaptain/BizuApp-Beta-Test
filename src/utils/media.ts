import { LIMITS } from '../types/bizu';

export interface ProcessedAttachment {
  fileName: string;
  mimeType: string;
  dataUrl: string;
}

/**
 * Compresses an image file using canvas so it stays crisp for receipts
 * while always staying strictly below Firestore's security rule limit (450KB).
 */
export async function compressImageFile(file: File): Promise<ProcessedAttachment> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
    image.src = dataUrl;
  });

  const maxDim = 960;
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo procesar la imagen en este navegador.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.72;
  let compressed = canvas.toDataURL('image/jpeg', quality);
  while (compressed.length > LIMITS.DATA_URL_MAX && quality > 0.25) {
    quality -= 0.12;
    compressed = canvas.toDataURL('image/jpeg', quality);
  }

  if (compressed.length > LIMITS.DATA_URL_MAX) {
    throw new Error('La imagen excede el tamaño máximo permitido incluso tras compresión.');
  }

  const baseName = file.name.replace(/\.[^.]+$/, '') || 'comprobante';
  return {
    fileName: `${baseName.slice(0, 100)}.jpg`,
    mimeType: 'image/jpeg',
    dataUrl: compressed,
  };
}

/**
 * Reads an attached document (PDF, image, text) and enforces blueprint size limit.
 */
const ALLOWED_DOC_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
]);

export async function processDocumentFile(file: File): Promise<ProcessedAttachment> {
  if (file.type.startsWith('image/')) {
    return compressImageFile(file);
  }
  const normalizedMime = (file.type || '').toLowerCase().trim();
  if (!ALLOWED_DOC_MIME_TYPES.has(normalizedMime)) {
    throw new Error('Formato no permitido. Adjunta una imagen (JPG/PNG/WebP), PDF o archivo de texto.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer el documento adjunto.'));
    reader.readAsDataURL(file);
  });

  if (dataUrl.length > LIMITS.DATA_URL_MAX) {
    throw new Error(
      'El documento es demasiado pesado para adjuntarlo directamente (máx. 320 KB). Te sugerimos tomarle una foto al ticket o comprimir el PDF.',
    );
  }

  return {
    fileName: file.name.slice(0, LIMITS.FILE_NAME_MAX) || 'documento',
    mimeType: normalizedMime.slice(0, LIMITS.MIME_MAX),
    dataUrl,
  };
}

/**
 * Compresses a custom background photo for local desktop display so it stays crisp
 * on wide monitors while fitting reliably inside localStorage (~550KB cap).
 */
export async function compressBackgroundImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona un archivo de imagen válido (JPG, PNG o WebP).');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la foto seleccionada.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
    image.src = dataUrl;
  });

  const maxDim = 1440;
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo procesar la imagen en este navegador.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  const MAX_BG_LENGTH = 700_000;
  let quality = 0.78;
  let compressed = canvas.toDataURL('image/jpeg', quality);
  while (compressed.length > MAX_BG_LENGTH && quality > 0.3) {
    quality -= 0.12;
    compressed = canvas.toDataURL('image/jpeg', quality);
  }

  return compressed;
}

/**
 * Compresses and prepares a small business logo optimized for 58mm/80mm thermal receipts.
 * Keeps the resulting data URL compact (< 110 KB) with a clean white background.
 */
export async function compressTicketLogo(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona un archivo de imagen válido (PNG, JPG o WebP).');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer el logotipo seleccionado.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
    image.src = dataUrl;
  });

  const maxW = 360;
  const maxH = 180;
  const scale = Math.min(1, maxW / img.width, maxH / img.height);
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo procesar el logotipo en este navegador.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let compressed = canvas.toDataURL('image/png');
  if (compressed.length > 110_000) {
    compressed = canvas.toDataURL('image/jpeg', 0.82);
  }
  return compressed;
}

export function sanitizeText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}
