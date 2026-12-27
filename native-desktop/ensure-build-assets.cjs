#!/usr/bin/env node
/**
 * Genera automaticamente los recursos necesarios de Electron Builder / NSIS
 * dentro de native-desktop/build/ si faltan (ej. al descargar el ZIP de GitHub
 * o clonar sin binarios). Cero dependencias externas: solo Node built-ins.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const DESKTOP_DIR = __dirname;
const BUILD_DIR = path.join(DESKTOP_DIR, 'build');
const ROOT_PUBLIC_ICON = path.resolve(DESKTOP_DIR, '..', 'public', 'pwa-512x512.png');
const FORCE = process.argv.includes('--force');

function readVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(DESKTOP_DIR, 'package.json'), 'utf8'));
    return String(pkg.version || '1.0.0');
  } catch {
    return '1.0.0';
  }
}

// --- PNG Decoder (8-bit RGB / RGBA) ---
function decodePng(buf) {
  let off = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth} colorType=${colorType}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const pixels = Buffer.alloc(width * height * 4);
  const prevRow = Buffer.alloc(stride);
  const currRow = Buffer.alloc(stride);

  function paeth(a, b, c) {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  }

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i];
      const a = i >= bpp ? currRow[i - bpp] : 0;
      const b = prevRow[i];
      const c = i >= bpp ? prevRow[i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 255;
      else if (filter === 2) val = (x + b) & 255;
      else if (filter === 3) val = (x + ((a + b) >> 1)) & 255;
      else if (filter === 4) val = (x + paeth(a, b, c)) & 255;
      currRow[i] = val;
    }
    for (let x = 0; x < width; x++) {
      const dst = (y * width + x) * 4;
      const src = x * bpp;
      pixels[dst] = currRow[src];
      pixels[dst + 1] = currRow[src + 1];
      pixels[dst + 2] = currRow[src + 2];
      pixels[dst + 3] = bpp === 4 ? currRow[src + 3] : 255;
    }
    currRow.copy(prevRow);
  }
  return { width, height, pixels };
}

function createFallbackIconRgba(size = 256) {
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      let r = 16;
      let g = 18;
      let b = 26;
      const nx = x / size;
      const ny = y / size;
      if (nx > 0.16 && nx < 0.84 && ny > 0.16 && ny < 0.84) {
        if (nx > 0.28 && nx < 0.38 && ny > 0.26 && ny < 0.74) {
          r = 250; g = 250; b = 250;
        } else if (nx >= 0.44 && nx <= 0.52 && ny >= 0.58 && ny <= 0.74) {
          r = 255; g = 46; b = 76;
        } else if (nx >= 0.56 && nx <= 0.64 && ny >= 0.48 && ny <= 0.74) {
          r = 56; g = 232; b = 255;
        } else if (nx >= 0.68 && nx <= 0.76 && ny >= 0.36 && ny <= 0.74) {
          r = 56; g = 232; b = 255;
        }
      }
      pixels[o] = r;
      pixels[o + 1] = g;
      pixels[o + 2] = b;
      pixels[o + 3] = 255;
    }
  }
  return { width: size, height: size, pixels };
}

function resizeRgba(src, dstW, dstH) {
  const out = Buffer.alloc(dstW * dstH * 4);
  const scaleX = src.width / dstW;
  const scaleY = src.height / dstH;
  for (let y = 0; y < dstH; y++) {
    const y0 = Math.floor(y * scaleY);
    const y1 = Math.max(y0 + 1, Math.min(src.height, Math.ceil((y + 1) * scaleY)));
    for (let x = 0; x < dstW; x++) {
      const x0 = Math.floor(x * scaleX);
      const x1 = Math.max(x0 + 1, Math.min(src.width, Math.ceil((x + 1) * scaleX)));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let count = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * src.width + sx) * 4;
          r += src.pixels[i];
          g += src.pixels[i + 1];
          b += src.pixels[i + 2];
          a += src.pixels[i + 3];
          count++;
        }
      }
      const o = (y * dstW + x) * 4;
      out[o] = Math.round(r / count);
      out[o + 1] = Math.round(g / count);
      out[o + 2] = Math.round(b / count);
      out[o + 3] = Math.round(a / count);
    }
  }
  return { width: dstW, height: dstH, pixels: out };
}

// --- PNG Encoder ---
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
function encodePng(img) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0);
  ihdr.writeUInt32BE(img.height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((img.width * 4 + 1) * img.height);
  for (let y = 0; y < img.height; y++) {
    const rowOff = y * (img.width * 4 + 1);
    raw[rowOff] = 0;
    img.pixels.copy(raw, rowOff + 1, y * img.width * 4, (y + 1) * img.width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- 32-bit BGRA DIB entry for ICO (universally compatible with NSIS & Windows) ---
function encodeIcoDib32(img) {
  const w = img.width;
  const h = img.height;
  const xorSize = w * h * 4;
  const andRowSize = Math.ceil(w / 32) * 4;
  const andSize = andRowSize * h;
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0); // BITMAPINFOHEADER
  header.writeInt32LE(w, 4);
  header.writeInt32LE(h * 2, 8); // XOR + AND mask height
  header.writeUInt16LE(1, 12); // planes
  header.writeUInt16LE(32, 14); // 32-bit BGRA
  header.writeUInt32LE(0, 16); // BI_RGB
  header.writeUInt32LE(xorSize + andSize, 20);

  const xorBuf = Buffer.alloc(xorSize);
  const andBuf = Buffer.alloc(andSize);
  for (let y = 0; y < h; y++) {
    const dstRow = h - 1 - y;
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      const d = (dstRow * w + x) * 4;
      xorBuf[d] = img.pixels[s + 2]; // B
      xorBuf[d + 1] = img.pixels[s + 1]; // G
      xorBuf[d + 2] = img.pixels[s]; // R
      xorBuf[d + 3] = img.pixels[s + 3]; // A
      if (img.pixels[s + 3] < 128) {
        andBuf[dstRow * andRowSize + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }
  return Buffer.concat([header, xorBuf, andBuf]);
}

function buildMultiSizeIco(srcImg) {
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const entriesData = sizes.map((sz) => {
    const resized = resizeRgba(srcImg, sz, sz);
    // Classic 32-bit DIB for <= 128 (required by NSIS/older Win32 APIs) and PNG for 256x256
    const data = sz === 256 ? encodePng(resized) : encodeIcoDib32(resized);
    return { sz, data };
  });

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entriesData.length, 4);

  const dirEntries = [];
  let offset = 6 + entriesData.length * 16;
  for (const item of entriesData) {
    const entry = Buffer.alloc(16);
    entry[0] = item.sz === 256 ? 0 : item.sz;
    entry[1] = item.sz === 256 ? 0 : item.sz;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(item.data.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += item.data.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entriesData.map((i) => i.data)]);
}

// --- 24-bit RGB BMP Writer (40-byte BITMAPINFOHEADER, required by NSIS) ---
function writeBmp24(filePath, width, height, getPixel) {
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const pixelArraySize = rowSize * height;
  const fileSize = 14 + 40 + pixelArraySize;
  const buf = Buffer.alloc(fileSize);

  buf.write('BM', 0, 'ascii');
  buf.writeUInt32LE(fileSize, 2);
  buf.writeUInt32LE(0, 6);
  buf.writeUInt32LE(54, 10);

  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(0, 30);
  buf.writeUInt32LE(pixelArraySize, 34);
  buf.writeInt32LE(2835, 38);
  buf.writeInt32LE(2835, 42);
  buf.writeUInt32LE(0, 46);
  buf.writeUInt32LE(0, 50);

  for (let y = 0; y < height; y++) {
    const bmpRow = height - 1 - y;
    const rowOffset = 54 + bmpRow * rowSize;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = getPixel(x, y);
      const idx = rowOffset + x * 3;
      buf[idx] = b;
      buf[idx + 1] = g;
      buf[idx + 2] = r;
    }
  }
  fs.writeFileSync(filePath, buf);
}

function ensureBuildAssets() {
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  const version = readVersion();
  const created = [];

  const iconPngPath = path.join(BUILD_DIR, 'icon.png');
  const iconIcoPath = path.join(BUILD_DIR, 'icon.ico');
  const sidebarPath = path.join(BUILD_DIR, 'installerSidebar.bmp');
  const headerPath = path.join(BUILD_DIR, 'installerHeader.bmp');
  const licensePath = path.join(BUILD_DIR, 'LICENCIA-ES.txt');
  const nshPath = path.join(BUILD_DIR, 'installer.nsh');

  if ((FORCE || !fs.existsSync(iconPngPath)) && fs.existsSync(ROOT_PUBLIC_ICON)) {
    fs.copyFileSync(ROOT_PUBLIC_ICON, iconPngPath);
    created.push('build/icon.png');
  }

  if (FORCE || !fs.existsSync(iconIcoPath)) {
    let srcImg;
    try {
      const pngSource = fs.existsSync(iconPngPath)
        ? iconPngPath
        : fs.existsSync(ROOT_PUBLIC_ICON)
          ? ROOT_PUBLIC_ICON
          : null;
      srcImg = pngSource ? decodePng(fs.readFileSync(pngSource)) : createFallbackIconRgba(256);
    } catch {
      srcImg = createFallbackIconRgba(256);
    }
    fs.writeFileSync(iconIcoPath, buildMultiSizeIco(srcImg));
    created.push('build/icon.ico');
  }

  if (FORCE || !fs.existsSync(sidebarPath)) {
    writeBmp24(sidebarPath, 164, 314, (x, y) => {
      const t = y / 314;
      const r = Math.round(14 + (22 - 14) * t);
      const g = Math.round(16 + (24 - 16) * t);
      const b = Math.round(23 + (34 - 23) * t);
      if (x >= 28 && x <= 48 && y >= 228 && y <= 278) return [255, 46, 76];
      if (x >= 60 && x <= 80 && y >= 198 && y <= 278) return [56, 232, 255];
      if (x >= 92 && x <= 112 && y >= 164 && y <= 278) {
        const gt = (y - 164) / 114;
        return [
          Math.round(255 * (1 - gt) + 56 * gt),
          Math.round(46 * (1 - gt) + 232 * gt),
          Math.round(76 * (1 - gt) + 255 * gt),
        ];
      }
      if (y < 4) return [56, 232, 255];
      if (x === 163) return [42, 46, 58];
      return [r, g, b];
    });
    created.push('build/installerSidebar.bmp');
  }

  if (FORCE || !fs.existsSync(headerPath)) {
    writeBmp24(headerPath, 150, 57, (x, y) => {
      const t = x / 150;
      const r = Math.round(16 + 8 * t);
      const g = Math.round(18 + 10 * t);
      const b = Math.round(26 + 14 * t);
      if (y >= 54) return [56, 232, 255];
      if (x >= 112 && x <= 119 && y >= 26 && y <= 44) return [255, 46, 76];
      if (x >= 123 && x <= 130 && y >= 19 && y <= 44) return [56, 232, 255];
      if (x >= 134 && x <= 141 && y >= 12 && y <= 44) return [250, 250, 250];
      return [r, g, b];
    });
    created.push('build/installerHeader.bmp');
  }

  if (FORCE || !fs.existsSync(licensePath)) {
    const licenseText = [
      `LICENCIA DE USO — POS & DATA v${version}`,
      '====================================================================',
      '',
      `Al instalar y utilizar POS & Data v${version} para Windows, aceptas los`,
      'siguientes terminos de uso operativo:',
      '',
      '1. Uso del software',
      '   POS & Data se proporciona para la gestion de punto de venta,',
      '   control de caja por turnos, gastos, inventario y sucursales.',
      '',
      '2. Privacidad y respaldo de datos',
      '   La informacion sincronizada se almacena en tu cuenta de Firebase',
      '   Firestore y, opcionalmente, en tu respaldo local dentro de la',
      '   carpeta Documentos\\POSData de este equipo.',
      '',
      '3. Impresion y dispositivos locales',
      '   La aplicacion puede comunicarse con impresoras termicas USB o LAN',
      '   configuradas por el usuario dentro de la red local.',
      '',
      '4. Actualizaciones',
      '   La aplicacion puede comprobar nuevas versiones publicadas en el',
      '   repositorio oficial del proyecto y ofrecer su descarga.',
      '',
      '5. Responsabilidad',
      '   Es responsabilidad del usuario mantener respaldos periodicos y',
      '   verificar sus reportes fiscales y contables.',
      '',
    ].join('\r\n');
    fs.writeFileSync(
      licensePath,
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(licenseText, 'utf8')]),
    );
    created.push('build/LICENCIA-ES.txt');
  }

  if (FORCE || !fs.existsSync(nshPath)) {
    const installerNsh =
      [
        '!macro customHeader',
        '  !ifndef MUI_WELCOMEPAGE_TITLE',
        '    !define MUI_WELCOMEPAGE_TITLE "Bienvenido a POS & Data"',
        '  !endif',
        '  !ifndef MUI_WELCOMEPAGE_TEXT',
        '    !define MUI_WELCOMEPAGE_TEXT "Este asistente instalara POS & Data en tu equipo Windows.$\\r$\\n$\\r$\\nIncluye sincronizacion en tiempo real con Firebase Firestore, impresion termica ESC/POS y respaldo local.$\\r$\\n$\\r$\\nHaz clic en Siguiente para continuar."',
        '  !endif',
        '!macroend',
        '',
        '!macro customWelcomePage',
        '  !insertmacro MUI_PAGE_WELCOME',
        '!macroend',
      ].join('\r\n') + '\r\n';
    fs.writeFileSync(nshPath, installerNsh, 'utf8');
    created.push('build/installer.nsh');
  }

  if (created.length > 0) {
    console.log(`[POS & Data] Recursos de compilacion generados: ${created.join(', ')}`);
  } else {
    console.log('[POS & Data] Recursos de compilacion listos en native-desktop/build/');
  }
}

ensureBuildAssets();
