import { useMemo, useState } from 'react';
import {
  Bluetooth,
  Check,
  KeyRound,
  Network,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  Usb,
  X,
} from 'lucide-react';
import {
  PRINTER_AREA_LABELS,
  PRINTER_TRANSPORT_LABELS,
  type PrinterAreaRole,
  type PrinterTransport,
  type Product,
  type ThermalPrinterConfig,
  type TicketWidth,
} from '../types/bizu';
import {
  getSectorConfig,
  type AppPreferences,
} from '../utils/appPreferences';
import {
  kickCashDrawer,
  listSystemPrinters,
  pairBluetoothThermalPrinter,
  testPrinterDispatch,
} from '../services/printerRouterService';
import { generateSafeId } from '../utils/calculations';

interface Props {
  preferences: AppPreferences;
  products: Product[];
  branchName: string;
  onPreferencesChange: (next: AppPreferences) => void;
}

const AREAS: PrinterAreaRole[] = ['caja', 'cocina_caliente', 'cocina_fria', 'barra'];
const TRANSPORTS: PrinterTransport[] = [
  'electron_usb',
  'lan_tcp',
  'bluetooth',
  'web_serial',
  'browser_fallback',
];

export function PrinterManagerPanel({
  preferences,
  products,
  branchName,
  onPreferencesChange,
}: Props) {
  const sector = useMemo(
    () => getSectorConfig(preferences.businessSector),
    [preferences.businessSector],
  );

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category?.trim()) set.add(p.category.trim());
    }
    for (const c of sector.suggestedCategories) {
      if (c.trim()) set.add(c.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [products, sector.suggestedCategories]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ThermalPrinterConfig | null>(null);
  const [systemPrinters, setSystemPrinters] = useState<
    { name: string; displayName: string; isDefault: boolean }[]
  >([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [drawerBusy, setDrawerBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const printers = preferences.printers;

  function updatePrinters(nextList: ThermalPrinterConfig[]) {
    onPreferencesChange({ ...preferences, printers: nextList });
  }

  function startNewPrinter() {
    const next: ThermalPrinterConfig = {
      id: generateSafeId('prt'),
      name: 'Nueva Impresora',
      area: 'cocina_caliente',
      transport: 'lan_tcp',
      address: '192.168.1.100',
      port: 9100,
      width: '80mm',
      categories: [],
      openCashDrawer: false,
      copies: 1,
      active: true,
    };
    setEditingId(next.id);
    setDraft(next);
    setFeedback(null);
  }

  function startEditPrinter(printer: ThermalPrinterConfig) {
    setEditingId(printer.id);
    setDraft({ ...printer, categories: [...printer.categories] });
    setFeedback(null);
  }

  function saveDraft() {
    if (!draft) return;
    const cleanName = draft.name.trim() || PRINTER_AREA_LABELS[draft.area];
    const clean: ThermalPrinterConfig = {
      ...draft,
      name: cleanName,
      address: draft.address.trim(),
      port: Math.min(65535, Math.max(1, Math.round(Number(draft.port) || 9100))),
      copies: Math.min(3, Math.max(1, Math.round(Number(draft.copies) || 1))),
    };
    const exists = printers.some((p) => p.id === clean.id);
    const nextList = exists
      ? printers.map((p) => (p.id === clean.id ? clean : p))
      : [...printers, clean];
    updatePrinters(nextList);
    setEditingId(null);
    setDraft(null);
    setFeedback({ ok: true, text: `Impresora "${clean.name}" guardada.` });
  }

  function togglePrinterActive(id: string) {
    updatePrinters(printers.map((p) => (p.id === id ? { ...p, active: !p.active } : p)));
  }

  function deletePrinter(id: string) {
    updatePrinters(printers.filter((p) => p.id !== id));
    if (editingId === id) {
      setEditingId(null);
      setDraft(null);
    }
    setFeedback({ ok: true, text: 'Impresora eliminada de la lista.' });
  }

  function toggleCategoryInDraft(category: string) {
    if (!draft) return;
    if (category === '*') {
      const hasStar = draft.categories.includes('*');
      setDraft({ ...draft, categories: hasStar ? [] : ['*'] });
      return;
    }
    const base = draft.categories.filter((c) => c !== '*');
    const exists = base.includes(category);
    setDraft({
      ...draft,
      categories: exists ? base.filter((c) => c !== category) : [...base, category],
    });
  }

  async function handleDiscoverSystemPrinters() {
    setLoadingPrinters(true);
    setFeedback(null);
    try {
      const list = await listSystemPrinters();
      setSystemPrinters(list);
      if (list.length === 0) {
        setFeedback({
          ok: true,
          text: 'Detección USB automática disponible en la app de Windows (.exe). En Web puedes escribir el nombre o usar LAN IP / Bluetooth.',
        });
      } else {
        setFeedback({ ok: true, text: `Se detectaron ${list.length} impresora(s) en Windows.` });
      }
    } finally {
      setLoadingPrinters(false);
    }
  }

  async function handlePairBluetooth(target: ThermalPrinterConfig) {
    setBusyId(target.id);
    setFeedback(null);
    try {
      const deviceName = await pairBluetoothThermalPrinter(target.id);
      if (draft && draft.id === target.id) {
        setDraft({ ...draft, address: deviceName });
      } else {
        updatePrinters(
          printers.map((p) => (p.id === target.id ? { ...p, address: deviceName } : p)),
        );
      }
      setFeedback({ ok: true, text: `Impresora Bluetooth vinculada: ${deviceName}` });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'No se pudo vincular por Bluetooth.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleTestPrinter(printer: ThermalPrinterConfig) {
    setBusyId(printer.id);
    setFeedback(null);
    try {
      const res = await testPrinterDispatch(
        printer,
        preferences.businessName || 'BizuApp',
        branchName,
      );
      setFeedback({ ok: res.ok, text: res.message });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Error al probar la impresora.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleTestDrawer() {
    setDrawerBusy(true);
    setFeedback(null);
    try {
      const res = await kickCashDrawer(preferences);
      setFeedback({ ok: res.ok, text: res.message });
    } finally {
      setDrawerBusy(false);
    }
  }

  return (
    <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
        <div className="flex items-start gap-2.5 min-w-0">
          <Printer className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
              Gestor Multi-Impresora ESC/POS y Enrutamiento por Áreas
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Configura impresoras térmicas de Caja, Cocina Caliente, Cocina Fría y Barra por USB (Windows .exe), Red LAN TCP 9100 o Bluetooth, sin diálogos del navegador.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={drawerBusy}
            onClick={() => void handleTestDrawer()}
            className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <KeyRound className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            {drawerBusy ? 'Enviando pulso...' : 'Probar Cajón RJ11'}
          </button>
          <button
            type="button"
            onClick={startNewPrinter}
            className="bizu-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Agregar Impresora
          </button>
        </div>
      </div>

      {/* Global silent printing & drawer switches */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={preferences.autoRoutePrintsByCategory}
            onChange={(e) =>
              onPreferencesChange({
                ...preferences,
                autoRoutePrintsByCategory: e.target.checked,
              })
            }
            className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)] cursor-pointer shrink-0"
          />
          <span className="text-xs leading-snug">
            <strong className="block text-[var(--text-primary)]">Enrutamiento automático</strong>
            <span className="text-[var(--text-muted)]">
              Divide productos por categoría hacia Cocina / Barra al cobrar sin pasos extra.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={preferences.autoOpenCashDrawer}
            onChange={(e) =>
              onPreferencesChange({
                ...preferences,
                autoOpenCashDrawer: e.target.checked,
              })
            }
            className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)] cursor-pointer shrink-0"
          />
          <span className="text-xs leading-snug">
            <strong className="block text-[var(--text-primary)]">Abrir cajón en efectivo</strong>
            <span className="text-[var(--text-muted)]">
              Envía pulso ESC/POS RJ11 automáticamente al cobrar ventas en efectivo.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={preferences.autoOpenDrawerOnShiftOpen}
            onChange={(e) =>
              onPreferencesChange({
                ...preferences,
                autoOpenDrawerOnShiftOpen: e.target.checked,
              })
            }
            className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)] cursor-pointer shrink-0"
          />
          <span className="text-xs leading-snug">
            <strong className="block text-[var(--text-primary)]">Abrir cajón al iniciar día</strong>
            <span className="text-[var(--text-muted)]">
              Dispara pulso RJ11 automáticamente al abrir la caja del día.
            </span>
          </span>
        </label>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.ok
              ? 'bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)]'
              : 'bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)]'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 cursor-pointer"
            aria-label="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Printer Editor Drawer / Panel */}
      {draft && (
        <div className="p-4 sm:p-5 rounded-xl bg-[var(--bg-subtle)] border-2 border-[var(--accent-primary)] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-sm font-bold text-[var(--text-primary)]">
              {printers.some((p) => p.id === draft.id)
                ? `Editando: ${draft.name}`
                : 'Registrar Nueva Impresora Térmica'}
            </h4>
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setDraft(null);
              }}
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="Cerrar editor"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Nombre de la impresora
              </label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="Ej. Cocina Caliente Epson"
                className="bizu-input w-full px-3 py-2 text-xs rounded-lg"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Área / Estación
              </label>
              <select
                value={draft.area}
                onChange={(e) => {
                  const area = e.target.value as PrinterAreaRole;
                  setDraft({
                    ...draft,
                    area,
                    openCashDrawer: area === 'caja' ? draft.openCashDrawer : false,
                  });
                }}
                className="bizu-input w-full px-3 py-2 text-xs rounded-lg"
              >
                {AREAS.map((area) => (
                  <option key={area} value={area}>
                    {PRINTER_AREA_LABELS[area]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Tipo de conexión
              </label>
              <select
                value={draft.transport}
                onChange={(e) =>
                  setDraft({ ...draft, transport: e.target.value as PrinterTransport })
                }
                className="bizu-input w-full px-3 py-2 text-xs rounded-lg"
              >
                {TRANSPORTS.map((t) => (
                  <option key={t} value={t}>
                    {PRINTER_TRANSPORT_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  Ancho papel
                </label>
                <select
                  value={draft.width}
                  onChange={(e) => setDraft({ ...draft, width: e.target.value as TicketWidth })}
                  className="bizu-input w-full px-2.5 py-2 text-xs rounded-lg"
                >
                  <option value="80mm">80mm</option>
                  <option value="58mm">58mm</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  Copias
                </label>
                <input
                  type="number"
                  min={1}
                  max={3}
                  value={draft.copies}
                  onChange={(e) =>
                    setDraft({ ...draft, copies: Math.max(1, Math.min(3, Number(e.target.value) || 1)) })
                  }
                  className="bizu-input w-full px-2.5 py-2 text-xs font-mono-num rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Connection address row */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className={draft.transport === 'lan_tcp' ? 'sm:col-span-6' : 'sm:col-span-8'}>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                {draft.transport === 'lan_tcp'
                  ? 'Dirección IP local (LAN)'
                  : draft.transport === 'electron_usb'
                    ? 'Nombre de impresora en Windows (vacío = predeterminada)'
                    : draft.transport === 'bluetooth'
                      ? 'Dispositivo Bluetooth vinculado'
                      : 'Nombre / Referencia del dispositivo'}
              </label>
              <input
                type="text"
                value={draft.address}
                onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                placeholder={
                  draft.transport === 'lan_tcp'
                    ? '192.168.1.50'
                    : draft.transport === 'electron_usb'
                      ? 'Ej. POS-80-Series'
                      : 'Nombre del equipo'
                }
                className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-lg"
              />
            </div>

            {draft.transport === 'lan_tcp' && (
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  Puerto TCP
                </label>
                <input
                  type="number"
                  value={draft.port}
                  onChange={(e) => setDraft({ ...draft, port: Number(e.target.value) || 9100 })}
                  className="bizu-input w-full px-3 py-2 text-xs font-mono-num rounded-lg"
                />
              </div>
            )}

            <div className="sm:col-span-4 flex flex-wrap items-center gap-2">
              {draft.transport === 'electron_usb' && (
                <button
                  type="button"
                  disabled={loadingPrinters}
                  onClick={() => void handleDiscoverSystemPrinters()}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingPrinters ? 'animate-spin' : ''}`} />
                  Detectar Windows
                </button>
              )}
              {draft.transport === 'bluetooth' && (
                <button
                  type="button"
                  disabled={busyId === draft.id}
                  onClick={() => void handlePairBluetooth(draft)}
                  className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Bluetooth className="w-3.5 h-3.5 text-sky-400" />
                  Vincular Bluetooth
                </button>
              )}
              {draft.area === 'caja' && (
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draft.openCashDrawer}
                    onChange={(e) => setDraft({ ...draft, openCashDrawer: e.target.checked })}
                    className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                  />
                  Pulso cajón RJ11
                </label>
              )}
            </div>
          </div>

          {systemPrinters.length > 0 && draft.transport === 'electron_usb' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[var(--text-muted)]">Detectadas:</span>
              {systemPrinters.map((sp) => (
                <button
                  key={sp.name}
                  type="button"
                  onClick={() => setDraft({ ...draft, address: sp.name })}
                  className={`px-2.5 py-1 text-[11px] rounded-md border cursor-pointer ${
                    draft.address === sp.name
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] font-bold'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {sp.displayName || sp.name}
                  {sp.isDefault ? ' (Predeterminada)' : ''}
                </button>
              ))}
            </div>
          )}

          {/* Category Assignment */}
          <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Categorías que se imprimen en esta estación
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {draft.categories.includes('*')
                  ? 'Todas las categorías'
                  : `${draft.categories.length} seleccionada(s)`}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => toggleCategoryInDraft('*')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                  draft.categories.includes('*')
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                Todas (*)
              </button>
              {availableCategories.map((cat) => {
                const selected = draft.categories.includes('*') || draft.categories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategoryInDraft(cat)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                      selected
                        ? 'border-[var(--accent-secondary)] bg-[var(--accent-primary-soft)] text-[var(--text-primary)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setDraft(null);
              }}
              className="bizu-btn-secondary px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={saveDraft}
              className="bizu-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Guardar Impresora
            </button>
          </div>
        </div>
      )}

      {/* Configured Printers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {printers.map((printer) => {
          const TransportIcon =
            printer.transport === 'lan_tcp'
              ? Network
              : printer.transport === 'bluetooth'
                ? Bluetooth
                : Usb;
          return (
            <div
              key={printer.id}
              className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                printer.active
                  ? 'bg-[var(--bg-subtle)] border-[var(--border-strong)]'
                  : 'bg-[var(--bg-subtle)]/40 border-[var(--border-subtle)] opacity-65'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                        {printer.name}
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                        {PRINTER_AREA_LABELS[printer.area]}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)] mt-1">
                      <span className="inline-flex items-center gap-1">
                        <TransportIcon className="w-3 h-3" />
                        {PRINTER_TRANSPORT_LABELS[printer.transport]}
                      </span>
                      <span>· {printer.width}</span>
                      {printer.address && (
                        <span className="font-mono-num text-[var(--text-secondary)]">
                          · {printer.address}
                          {printer.transport === 'lan_tcp' ? `:${printer.port}` : ''}
                        </span>
                      )}
                      {printer.openCashDrawer && (
                        <span className="text-[var(--status-ok)] font-semibold">· RJ11</span>
                      )}
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={printer.active}
                      onChange={() => togglePrinterActive(printer.id)}
                      className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                    />
                    <span className={printer.active ? 'text-[var(--status-ok)]' : 'text-[var(--text-muted)]'}>
                      {printer.active ? 'Activa' : 'Inactiva'}
                    </span>
                  </label>
                </div>

                <div className="text-[11px] text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-muted)]">Categorías: </strong>
                  {printer.categories.includes('*')
                    ? 'Todas'
                    : printer.categories.length > 0
                      ? printer.categories.join(', ')
                      : 'Ninguna asignada'}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === printer.id}
                    onClick={() => void handleTestPrinter(printer)}
                    className="bizu-btn-secondary px-2.5 py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {busyId === printer.id ? 'Enviando...' : 'Probar impresión'}
                  </button>
                  <button
                    type="button"
                    onClick={() => startEditPrinter(printer)}
                    className="bizu-btn-secondary px-2.5 py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer"
                  >
                    Configurar
                  </button>
                </div>

                {printers.length > 1 && (
                  <button
                    type="button"
                    onClick={() => deletePrinter(printer.id)}
                    title="Eliminar impresora"
                    className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
