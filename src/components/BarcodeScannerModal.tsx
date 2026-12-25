import React, { useEffect, useRef, useState } from 'react';
import { Camera, Keyboard, ScanBarcode, X } from 'lucide-react';

interface BarcodeScannerModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  onDetected: (code: string) => void;
  onClose: () => void;
}

interface DetectedBarcode {
  rawValue?: string;
}

interface NativeBarcodeDetector {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
}

export function BarcodeScannerModal({
  open,
  title = 'Escáner de Código de Barras',
  subtitle = 'Apunta la cámara trasera al código de barras / QR o escanea con lector USB.',
  onDetected,
  onClose,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const handledRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectorSupported, setDetectorSupported] = useState(true);
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!open) return;
    handledRef.current = false;
    setManualCode('');
    setCameraError(null);

    const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    const hasNativeDetector = typeof ctor === 'function';
    setDetectorSupported(hasNativeDetector);

    let cancelled = false;

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Este dispositivo o navegador no permite acceso directo a la cámara. Usa un lector USB o captura el código manualmente.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);

        if (hasNativeDetector && ctor) {
          const detector = new ctor({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
          });
          let lastCheck = 0;
          const scanLoop = async (ts: number) => {
            if (cancelled || handledRef.current) return;
            if (ts - lastCheck >= 220 && videoRef.current && videoRef.current.readyState >= 2) {
              lastCheck = ts;
              try {
                const hits = await detector.detect(videoRef.current);
                const first = hits.find((h) => h.rawValue && h.rawValue.trim().length > 0);
                if (first?.rawValue && !handledRef.current) {
                  handledRef.current = true;
                  onDetected(first.rawValue.trim());
                  onClose();
                  return;
                }
              } catch {
                // Ignore transient frame detection errors
              }
            }
            rafRef.current = window.requestAnimationFrame((nextTs) => {
              void scanLoop(nextTs);
            });
          };
          rafRef.current = window.requestAnimationFrame((ts) => {
            void scanLoop(ts);
          });
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            'No se pudo abrir la cámara (verifica los permisos del navegador). Puedes escanear con lector USB o escribir el código abajo.',
          );
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setCameraActive(false);
    };
  }, [open, onDetected, onClose]);

  if (!open) return null;

  const handleSubmitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    handledRef.current = true;
    onDetected(code);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="bizu-card w-full max-w-md max-h-[92vh] flex flex-col rounded-2xl overflow-hidden border border-[var(--border-strong)] shadow-2xl">
        <div className="px-4 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ScanBarcode className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                {title}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
            aria-label="Cerrar escáner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 overflow-y-auto">
          {/* Camera Preview */}
          <div className="relative rounded-xl overflow-hidden bg-black aspect-[4/3] border border-[var(--border-subtle)] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
            />
            {cameraActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-3/4 h-28 rounded-xl border-2 border-[var(--accent-primary)] shadow-[0_0_0_9999px_rgba(0,0,0,0.38)] relative">
                  <div className="absolute inset-x-2 top-1/2 h-0.5 bg-[var(--accent-primary)] animate-pulse" />
                </div>
              </div>
            )}
            {!cameraActive && !cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-white/75 p-4 text-center">
                <Camera className="w-7 h-7 animate-pulse text-[var(--accent-primary)]" />
                <span>Iniciando cámara...</span>
              </div>
            )}
            {cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-white/85 p-5 text-center bg-black/85">
                <Camera className="w-7 h-7 text-[var(--status-warn)]" />
                <p className="leading-relaxed">{cameraError}</p>
              </div>
            )}
          </div>

          {cameraActive && !detectorSupported && (
            <p className="text-[11px] text-[var(--status-warn)] bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] rounded-lg px-3 py-2">
              Tu navegador no soporta lectura automática en cámara (usa Chrome/Edge en Android o Windows), o captura con pistola USB / manual abajo.
            </p>
          )}

          {/* USB HID / Manual Entry */}
          <form onSubmit={handleSubmitManual} className="space-y-2">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
              <Keyboard className="w-3.5 h-3.5" />
              <span>Lector USB o captura manual de código</span>
            </label>
            <div className="flex gap-2">
              <input
                ref={manualInputRef}
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Ej. 7501055300075"
                autoFocus
                className="bizu-input flex-1 px-3 py-2 text-sm font-mono-num rounded-lg"
              />
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="bizu-btn-primary px-4 py-2 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-50"
              >
                Buscar
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
