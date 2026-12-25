import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  BookOpen,
  Calculator,
  ChefHat,
  ChevronDown,
  ChevronRight,
  FileCheck2,
  Fingerprint,
  HelpCircle,
  Keyboard,
  Palette,
  Printer,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Split,
  Store,
} from 'lucide-react';
import { CURRENT_APP_VERSION } from '../utils/appUpdater';

interface GuideTopic {
  id: string;
  title: string;
  summary: string;
  icon: typeof ShoppingBag;
  steps: string[];
  tip?: string;
}

const GUIDE_TOPICS: GuideTopic[] = [
  {
    id: 'jornada',
    title: '1. Un Solo Turno Abierto por Día (Abrir y Cerrar Caja)',
    summary: 'Cómo abrir la jornada de la mañana, operarla todo el día y cerrarla sin duplicar turnos.',
    icon: Store,
    steps: [
      'Al entrar a tu sucursal, pulsa el botón "Abrir Turno" (o "Abrir Caja del Día" en Skin Legacy) en la pantalla principal.',
      'Solo puede existir un turno abierto a la vez por sucursal: si intentas abrir otro mientras ya hay uno abierto, el sistema te mostrará una notificación avisando cuál jornada está activa.',
      'El turno abierto corre durante todo el día (Turnos 1 y 2) hasta que decidas cerrarlo en "Cierre y Ticket" o con el botón "Cerrar Caja".',
      'Si presionas "Cerrar Caja" cuando no hay ningún turno abierto, BizuApp también te avisará al instante para evitar errores.',
    ],
    tip: 'Configura tus fondos iniciales sugeridos en Configuración → Caja y Perfil para abrir cada mañana en un solo paso.',
  },
  {
    id: 'pos-cuentas',
    title: '2. Punto de Venta (POS), Cuentas Abiertas y Modificadores',
    summary: 'Cobro rápido, mesas u órdenes abiertas, precuentas, pagos mixtos y lector de código de barras.',
    icon: ShoppingBag,
    steps: [
      'Toca los productos de la cuadrícula (o escanea el código de barras en el buscador y presiona Enter) para armar el pedido.',
      'Escribe una referencia en "Cuenta / Referencia" (ej. Mesa 4, Para llevar, Placas ABC-123) y opcionalmente selecciona un cliente.',
      'Pulsa "Dejar Abierta" para guardar la cuenta sin cobrar todavía y retomarla luego desde "Comandas Abiertas".',
      'Pulsa "Precuenta" para imprimir el resumen antes de cobrar, o elige Efectivo, Tarjeta, Transferencia o Pago Mixto y pulsa "Cobrar y Cerrar".',
    ],
    tip: 'Cada venta cobrada descuenta automáticamente el stock y los ingredientes de receta vinculados, además de reproducir un sonido de entrada.',
  },
  {
    id: 'pos-dividir-reabrir',
    title: '3. Dividir Cuenta y Reabrir Cuentas Cerradas',
    summary: 'Cobra por separado (por productos o en partes iguales) y corrige tickets cobrados sin descuadrar caja.',
    icon: Split,
    steps: [
      'Con una cuenta cargada en el POS, pulsa "Dividir" en el panel de cobro.',
      'Modo "Por productos": elige las cantidades exactas que pagará la primera persona; lo restante sigue abierto en la mesa.',
      'Modo "Por monto / partes": divide en 2, 3 o 4 partes iguales o captura un abono parcial personalizado.',
      'Para corregir una venta cobrada, entra a "Historial" dentro del POS y pulsa "Reabrir y Editar" (revierte el cobro previo automáticamente).',
    ],
  },
  {
    id: 'entradas-salidas',
    title: '4. Entradas, Salidas y Sonidos de Confirmación',
    summary: 'Ingresos manuales, compras con efectivo, retiros y tonos diferenciados para entradas y salidas.',
    icon: ArrowLeftRight,
    steps: [
      'En "Entradas y Salidas" puedes registrar reposiciones, ingresos manuales, compras con comprobante, retiros parciales y depósitos.',
      'Cada vez que registras una ENTRADA (venta POS, entrada de caja, abono o entrada de personal), BizuApp emite un sonido brillante ascendente de confirmación.',
      'Cada vez que registras una SALIDA (gasto, compra, retiro, devolución o salida de personal), se escucha un tono descendente diferente para distinguirlo al oído.',
      'Puedes activar o silenciar los sonidos en cualquier momento desde Configuración → Caja y Perfil.',
    ],
  },
  {
    id: 'cocina-recetas',
    title: '5. Cocina (Monitor KDS) y Recetario Visual Independiente',
    summary: 'Pantalla dedicada para gestión de cocina con temporizadores de espera y fichas técnicas imprimibles.',
    icon: ChefHat,
    steps: [
      'Abre el cuadro "11 · Cocina y Recetas" (ahora totalmente separado de Facturación SAT).',
      'En la pestaña "Monitor de Cocina" verás las comandas por columnas (Pendientes, En Preparación, Listas) con contador de minutos en vivo en verde, ámbar o rojo (+15 min) y casillas para tachar cada platillo.',
      'Filtra por estación (Cocina, Barra, Repostería, Empaque), imprime comandas térmicas sin precios o envía comandas manuales rápidas.',
      'En la pestaña "Recetario Visual" consulta cada platillo con un formato limpio de ficha técnica: tiempo de preparación, rendimiento, costo y margen, tabla de ingredientes con stock en vivo, pasos numerados, alérgenos y botón "Imprimir Ficha".',
    ],
    tip: 'Cuando agregas ingredientes del inventario en el editor de recetas, el POS descuenta esos insumos automáticamente al vender el platillo.',
  },
  {
    id: 'facturacion-sat',
    title: '6. Facturación Electrónica SAT (CFDI 4.0)',
    summary: 'Módulo independiente para solicitudes CFDI 4.0, carga desde ventas POS y exportación JSON para PAC.',
    icon: FileCheck2,
    steps: [
      'Abre el cuadro "12 · Facturación SAT" desde la pantalla de inicio.',
      'Captura una sola vez los Datos Fiscales del Emisor (tu RFC, Razón Social, Régimen y CP de expedición).',
      'En "Nueva Solicitud de Factura CFDI 4.0", selecciona una venta reciente del día para cargar monto, folio y forma de pago automáticamente, o captúrala manualmente.',
      'Descarga el archivo "JSON 4.0" listo para timbrar en tu PAC, copia el resumen por WhatsApp y guarda el Folio Fiscal UUID al timbrar.',
    ],
  },
  {
    id: 'seguridad-roles',
    title: '7. Seguridad, Gestor de Contraseñas, Roles Personalizados y Permisos',
    summary: 'Control total del Dueño sobre contraseñas por usuario, roles a la medida y acceso cuadro por cuadro.',
    icon: ShieldCheck,
    steps: [
      'Entra a Configuración → Seguridad (sección exclusiva del Dueño / Administrador).',
      'Asigna una contraseña maestra al Dueño y activa si deseas pedir selección de usuario al entrar a la sucursal.',
      'En "Roles Personalizados de Empleados" crea todos los puestos que necesites (ej. Barista, Cocinero, Mesero, Repartidor, Contador) partiendo de una plantilla base.',
      'En "Gestor de Contraseñas y Roles" asigna a cada empleado su rol (fijo o personalizado) y su clave personal cifrada.',
      'En "Permisos de Cuadros de la Pantalla de Inicio" elige "Por Rol" o "Por Empleado" y enciende/apaga uno por uno exactamente a qué cuadros puede entrar cada persona.',
      'Desde la barra superior (botón con el icono de llave) cualquier operador puede cambiar de usuario o actualizar su propia contraseña.',
    ],
  },
  {
    id: 'checador-huella',
    title: '8. Checador de Asistencia con Detector de Huellas USB y Propinas',
    summary: 'Registra entradas y salidas con PIN o vinculando lectores biométricos USB, más reparto de propinas.',
    icon: Fingerprint,
    steps: [
      'Abre "16 · Personal y Propinas" y entra a la pestaña "Checador".',
      'Puedes registrar entrada/salida eligiendo tu nombre (y PIN si aplica), o usando el panel "Detector de Huellas USB" en 3 modos:',
      'Modo "USB Hello": compatible con lectores USB de huella con Windows Hello / FIDO2 (DigitalPersona, Kensington, Eikon) o lector integrado de laptop/Touch ID. Selecciona al empleado, pulsa "Vincular" y luego cualquiera checa en 1 toque con "Checar con Huella".',
      'Modo "USB Serial": conecta lectores biométricos USB-COM (R307, AS608, ZKTeco Serial) directo desde Chrome/Edge en PC para checado automático al tocar el sensor.',
      'Modo "USB HID": compatible con lectores biométricos o credenciales USB en modo teclado (ZKTeco/Anviz HID).',
    ],
    tip: 'En la pestaña "Propinas y Comisiones" puedes repartir el bote del turno entre el personal activo y definir % de comisión POS por empleado.',
  },
  {
    id: 'corte-notebook',
    title: '9. Corte por Turno, Cierre del Día y Modo Notebook',
    summary: 'Arqueo billete por billete, impresión térmica, reportes Excel y hojas de libreta para WhatsApp.',
    icon: Calculator,
    steps: [
      'En "Corte por Turno" cuenta el efectivo real (o usa la calculadora de billetes y monedas) para detectar sobrantes o faltantes al instante.',
      'En "Cierre y Ticket" imprime el ticket de cierre térmico (58mm u 80mm) y cierra la jornada al terminar el día.',
      'En "Modo Notebook" alterna entre la Hoja 1 (Cierre) y la Hoja 2 (Lista de Comandas) para capturar y enviar una imagen nítida por WhatsApp.',
      'En "Estadísticas" revisa utilidades, horarios pico y descarga libros de Excel (.xlsx) listos para contabilidad.',
    ],
  },
  {
    id: 'apariencia-legacy-reloj',
    title: '10. Skin Legacy (Fácil Lectura), Temas y Reloj 24h / 12h',
    summary: 'Interfaz minimalista de letras grandes para cualquier edad y formato horario intercambiable.',
    icon: Palette,
    steps: [
      'En Configuración → Apariencia puedes cambiar entre los temas visuales o activar "Skin Legacy (Fácil y Clara)".',
      'Skin Legacy transforma toda la interfaz a fondo blanco de alto contraste, texto grande, botones muy claros y etiquetas cotidianas pensadas para operar sin esfuerzo y correr fluido en computadoras básicas.',
      'En la barra superior, haz clic directamente sobre el reloj (junto a la insignia "24H" o "AM/PM") para alternar al instante entre formato de 24 horas y formato de 12 horas.',
    ],
  },
  {
    id: 'notificaciones-actualizaciones',
    title: '11. Notificaciones en Otros Dispositivos y Actualizaciones (Opción A)',
    summary: 'Recibe avisos en vivo en tus otros equipos abiertos cuando haya movimientos y elige cuándo actualizar.',
    icon: Bell,
    steps: [
      'Cuando se registra una venta, gasto, comanda, abono o movimiento en un equipo, los demás dispositivos abiertos con la misma cuenta y sucursal reciben un aviso en vivo (el equipo donde se registró no se auto-notifica).',
      'En Configuración → Notificaciones puedes encender o apagar uno por uno cada tipo de aviso (Ventas POS, Entradas, Gastos, Cuentas, Cocina, Cotizaciones, Inventario, Cortes y Personal), así como desactivar todos si lo prefieres.',
      'En PC (.exe), Android (.apk) y Web/iPhone, cuando existe una nueva versión aparece un aviso discreto preguntándote si deseas "Actualizar ahora" o "Más tarde".',
    ],
  },
  {
    id: 'multiplataforma-atajos',
    title: '12. PC Windows, Android, iPhone / iPad (Safari Gratis) y Atajos',
    summary: 'Cómo instalar y sincronizar todos tus equipos y usar los atajos rápidos de teclado.',
    icon: Smartphone,
    steps: [
      'Abre Configuración → "PC, Android, iOS y .txt" para ver el código QR y el enlace en vivo de tu sucursal.',
      'En Windows (.exe) y Android (.apk): descarga el kit o los compilados de GitHub Actions que cargan directo desde la URL para mantenerse siempre actualizados.',
      'En iPhone / iPad (gratis): abre el enlace en Safari → toca Compartir (cuadro con flecha) → "Agregar a pantalla de inicio" → inicia sesión con tu cuenta para sincronizar en tiempo real.',
      'Atajos en PC: Alt+M (Menú Principal), Alt+1 (Entradas y Salidas), Alt+2 (POS), Alt+3 (Cotizaciones), Alt+E (Nueva Entrada), Alt+S (Nueva Salida).',
    ],
  },
];

export function HelpGuideView() {
  const [search, setSearch] = useState('');
  const [openIds, setOpenIds] = useState<string[]>(['jornada', 'cocina-recetas', 'seguridad-roles']);

  const filteredTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return GUIDE_TOPICS;
    return GUIDE_TOPICS.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.steps.some((s) => s.toLowerCase().includes(q)) ||
        (t.tip ?? '').toLowerCase().includes(q),
    );
  }, [search]);

  function toggleTopic(id: string) {
    setOpenIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <div className="space-y-5">
      <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Ayuda y Guía Completa de BizuApp
                </h2>
                <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary-border)]">
                  v{CURRENT_APP_VERSION}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 max-w-2xl">
                Manual actualizado a la versión actual: turno único diario, POS, Cocina y Recetario,
                Facturación SAT, roles y permisos, checador con huella USB, Skin Legacy y sincronización
                en PC, Android y iPhone.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOpenIds(GUIDE_TOPICS.map((t) => t.id))}
              className="bizu-btn-secondary px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              Expandir todo
            </button>
            <button
              type="button"
              onClick={() => setOpenIds([])}
              className="bizu-btn-secondary px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              Contraer todo
            </button>
          </div>
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar tema (ej. huella, receta, SAT, iPhone, roles, legacy)..."
            className="bizu-input w-full pl-9 pr-3 py-2 text-xs rounded-lg"
          />
        </div>
      </section>

      <div className="space-y-3">
        {filteredTopics.length === 0 ? (
          <div className="bizu-card rounded-2xl p-8 text-center text-xs text-[var(--text-muted)]">
            No encontramos temas que coincidan con &ldquo;{search}&rdquo;. Intenta otra palabra clave.
          </div>
        ) : (
          filteredTopics.map((topic) => {
            const Icon = topic.icon;
            const isOpen = search.trim().length > 0 || openIds.includes(topic.id);
            return (
              <section
                key={topic.id}
                className="bizu-card rounded-2xl overflow-hidden transition-colors"
              >
                <button
                  type="button"
                  onClick={() => toggleTopic(topic.id)}
                  aria-expanded={isOpen}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
                        {topic.title}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)] line-clamp-1 mt-0.5">
                        {topic.summary}
                      </p>
                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronDown className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pt-1 border-t border-[var(--border-subtle)] space-y-3">
                    <ol className="space-y-2 pt-2">
                      {topic.steps.map((step, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed"
                        >
                          <span className="w-5 h-5 rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] font-mono-num text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                    {topic.tip && (
                      <div className="p-3 rounded-xl bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] text-xs text-[var(--text-primary)]">
                        <strong className="text-[var(--accent-primary)]">Consejo: </strong>
                        {topic.tip}
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>

      <section className="bizu-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)]">
          <Printer className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
          <span>
            ¿Necesitas ajustar tickets térmicos, impresora, roles o notificaciones? Usa las pestañas
            superiores de Configuración.
          </span>
        </div>
        <div className="inline-flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1">
            <BookOpen className="w-3.5 h-3.5" />
            Recetario
          </span>
          <span className="inline-flex items-center gap-1">
            <BarChart3 className="w-3.5 h-3.5" />
            Excel
          </span>
          <span className="inline-flex items-center gap-1">
            <Keyboard className="w-3.5 h-3.5" />
            Atajos
          </span>
          <span className="inline-flex items-center gap-1">
            <Settings className="w-3.5 h-3.5" />
            BizuApp v{CURRENT_APP_VERSION}
          </span>
        </div>
      </section>
    </div>
  );
}
