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
  Database,
  FileCheck2,
  FileSpreadsheet,
  HelpCircle,
  Keyboard,
  LayoutGrid,
  Palette,
  Plug,
  Printer,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  Tag,
  UtensilsCrossed,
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
    id: 'inicio-barra',
    title: '1. Primeros Pasos, Barra Superior y Logo del Establecimiento',
    summary: 'Cómo navegar en POS & Data, subir tu propio logo, cambiar formato de reloj y gestionar tu usuario activo.',
    icon: LayoutGrid,
    steps: [
      'Al principio de la barra superior aparece el logo de POS & Data (clic para volver al Menú Principal en cualquier momento). A su derecha está el logo de tu establecimiento (ej. Mi Negocio) seguido de la sucursal activa (ej. Sucursal Centro).',
      'Haz clic directamente sobre el logo de tu establecimiento en la barra superior para subir o cambiar tu imagen (PNG, JPG o WEBP) en un solo toque; si aún no subes uno, POS & Data muestra un logo provisional.',
      'Haz clic sobre el reloj en vivo en la barra superior para alternar al instante entre formato de 24 horas (24H) y 12 horas (AM/PM).',
      'Tu usuario activo aparece únicamente al tocar el ícono de llave en la barra superior, donde puedes ver tu rol actual, cambiar de usuario o actualizar tu contraseña.',
      'En celular y tablet, los controles adicionales se agrupan en el botón de menú (≡) sin encimar textos, y al entrar a Configuración primero eliges la pestaña a la que deseas entrar.',
    ],
    tip: 'Puedes volver al Menú Principal desde cualquier pantalla presionando la tecla Backspace, Esc o Alt + M en PC.',
  },
  {
    id: 'jornada',
    title: '2. Abrir y Cerrar Caja (Turno Único Diario)',
    summary: 'Cómo abrir la jornada del día, trabajar Turno 1 y Turno 2 y cerrar caja sin duplicar cortes.',
    icon: Store,
    steps: [
      'Al entrar a tu sucursal, pulsa "Abrir Turno" en la pantalla principal o "Abrir Caja" en la barra superior para iniciar la jornada del día.',
      'Solo puede existir un turno abierto a la vez por sucursal: si intentas abrir otro mientras ya hay uno activo, POS & Data te avisará cuál jornada está abierta.',
      'La jornada abierta cubre todo el día (Turno 1 Matutino y Turno 2 Vespertino) hasta que decidas cerrarla en "Cierre y Ticket" o pulsando "Cerrar Caja".',
      'Si presionas "Cerrar Caja" cuando no hay ningún turno abierto, el sistema también te avisará al instante para evitar errores.',
    ],
    tip: 'Configura tus fondos iniciales sugeridos y código de caja en Configuración → Negocio y Caja para abrir cada mañana en un solo paso.',
  },
  {
    id: 'pos-cuentas',
    title: '3. Punto de Venta (POS), Modificadores, Dividir y Reabrir',
    summary: 'Cobro táctil, código de barras, cuentas abiertas, precuentas, pagos mixtos, dividir cuenta y reapertura.',
    icon: ShoppingBag,
    steps: [
      'Abre "POS" (atajo Alt + 2). Toca los productos de la cuadrícula o escanea el código de barras en el buscador y presiona Enter.',
      'Si el producto tiene modificadores (tamaño, tipo de leche, extras), selecciónalos al agregarlo. Escribe una referencia (ej. Mesa 4, Para llevar) y opcionalmente vincula un cliente.',
      'Pulsa "Dejar Abierta" para guardar la cuenta sin cobrar aún, "Precuenta" para imprimir el resumen antes de pagar, o elige Efectivo, Tarjeta, Transferencia o Pago Mixto y pulsa "Cobrar y Cerrar".',
      'Para cobrar por separado, pulsa "Dividir": puedes dividir por productos exactos (lo restante sigue abierto) o en partes iguales / abono parcial.',
      'Para corregir una venta cobrada, entra a "Historial" dentro del POS y pulsa "Reabrir y Editar" (revierte el cobro previo automáticamente y solicita autorización si el candado antifraude está activo).',
    ],
    tip: 'Cada venta cobrada descuenta automáticamente existencias e ingredientes de receta vinculados y reproduce el sonido de entrada.',
  },
  {
    id: 'mesas-delivery',
    title: '4. Mapa de Mesas y Pedidos Delivery',
    summary: 'Control visual del salón por mesas y recepción centralizada de Uber Eats, Rappi y DiDi Food.',
    icon: UtensilsCrossed,
    steps: [
      'En "Mapa de Mesas" (Alt + 3) diseña tu plano de mesas (cuadradas, redondas o barra), toca una mesa libre para abrir cuenta y visualiza ocupación, monto y tiempo transcurrido en vivo.',
      'Desde una mesa ocupada puedes agregar productos, imprimir precuenta, transferir o unir cuentas con otra mesa y pasar directo al cobro.',
      'En "Pedidos Delivery" (Alt + 4) gestiona pedidos de Uber Eats, Rappi, DiDi Food o envío propio en un solo tablero: aceptar, marcar en preparación, listo y entregado.',
      'Las comisiones de cada plataforma se calculan automáticamente según lo configurado en Configuración → Integraciones y el neto se suma al corte del día.',
    ],
  },
  {
    id: 'entradas-salidas-gastos',
    title: '5. Entradas y Salidas (Ingresos, Compras, Gastos y Retiros)',
    summary: 'Flujo de efectivo del turno, comprobantes de compras/gastos y sonidos diferenciados por tipo de movimiento.',
    icon: ArrowLeftRight,
    steps: [
      'Usa "Entradas y Salidas" (Alt + 1) como tu centro único de caja para registrar ventas/entradas directas, reposiciones, compras de insumos, pagos a proveedores con comprobante, retiros parciales y depósitos.',
      'Dentro de "Entradas y Salidas" puedes usar Alt + E para Nueva Entrada y Alt + S para Nueva Salida o Gasto.',
      'POS & Data emite un sonido brillante ascendente en cada ENTRADA (venta, abono, ingreso) y un tono descendente diferente en cada SALIDA (gasto, retiro, devolución). Puedes silenciarlos en Configuración → Negocio y Caja.',
    ],
  },
  {
    id: 'cotizaciones-lealtad',
    title: '6. Cotizaciones y Lealtad, Promos y Devoluciones',
    summary: 'Cotizaciones visuales para WhatsApp, puntos/sellos de clientes frecuentes, promociones y devoluciones.',
    icon: Tag,
    steps: [
      'En "Cotizaciones" (Alt + 5) arma presupuestos con vigencia y condiciones, genera una imagen lista para enviar por WhatsApp, imprímela en ticket térmico o conviértela en venta POS en 1 clic.',
      'En "Lealtad y Promos" (Alt + 0) administra puntos acumulados y tarjetas de sellos por cliente, crea promociones (2x1, porcentaje o monto fijo) y registra devoluciones con trazabilidad en caja.',
      'Ajusta el porcentaje de puntos y la meta de sellos desde Configuración → Negocio y Caja.',
    ],
  },
  {
    id: 'corte-cierre-notebook-stats',
    title: '7. Corte, Cierre y Ticket, Modo Notebook y Estadísticas',
    summary: 'Arqueo por denominación, ticket térmico de cierre, hoja tipo libreta para WhatsApp y reportes Excel.',
    icon: Calculator,
    steps: [
      'En "Corte por Turno" cuenta el efectivo físico (con calculadora de billetes y monedas) para detectar sobrantes o faltantes al instante en Turno 1 y Turno 2.',
      'En "Cierre y Ticket" revisa el resumen completo del día, agrega observaciones, imprime el ticket térmico (58mm u 80mm) y cierra la jornada.',
      'En "Modo Notebook" alterna entre Hoja 1 (Cierre) y Hoja 2 (Lista de Comandas) para descargar una imagen nítida estilo cuaderno y enviarla por WhatsApp.',
      'En "Estadísticas" analiza ingresos, gastos, utilidades, horarios pico y productos más vendidos, y exporta libros completos de Excel (.xlsx) por día, semana, mes o periodo.',
    ],
  },
  {
    id: 'cocina-recetas',
    title: '8. Cocina y Recetas (Monitor KDS y Recetario Visual)',
    summary: 'Pantalla de comandas en vivo con semáforo de tiempos y recetario con fichas técnicas imprimibles.',
    icon: ChefHat,
    steps: [
      'Abre "Cocina y Recetas" (Alt + 6). En la pestaña "Monitor de Cocina" verás las comandas en columnas (Pendientes, En Preparación, Listas) con contador de minutos en verde, ámbar o rojo (+15 min).',
      'Filtra por estación (Cocina, Barra, Repostería, Empaque), tacha platillos individuales conforme se preparan, envía comandas manuales o imprime tickets de cocina sin precios.',
      'En la pestaña "Recetario Visual" consulta o edita fichas técnicas completas: rendimiento, tiempo de preparación, costo y margen, ingredientes enlazados al inventario con stock en vivo, pasos numerados, alérgenos y botón "Imprimir Ficha".',
    ],
    tip: 'Los ingredientes vinculados a cada receta se descuentan automáticamente del inventario cada vez que vendes el platillo en POS.',
  },
  {
    id: 'facturacion-sat',
    title: '9. Facturación SAT (CFDI 4.0) y Portal de Autofactura QR',
    summary: 'Emisión CFDI 4.0, enlace con PAC (Facturapi / Finkok) y código QR en ticket para autofacturación.',
    icon: FileCheck2,
    steps: [
      'Abre "Facturación SAT" (Alt + 7) y captura una sola vez los Datos Fiscales del Emisor (RFC, Razón Social, Régimen y CP de expedición).',
      'En "Nueva Solicitud de Factura CFDI 4.0" selecciona una venta reciente del día para precargar folio, monto y forma de pago automáticamente, o captúrala de forma manual.',
      'Timbra directamente si configuraste tu PAC en Configuración → Integraciones (Facturapi o Finkok), o descarga el archivo JSON 4.0 y guarda el UUID fiscal.',
      'Si activas el QR de Autofactura, cada ticket impreso incluye un código QR para que tu cliente genere su factura desde su celular.',
    ],
  },
  {
    id: 'administracion-completa',
    title: '10. Historial, Créditos, Inventario, Personal, Multi-Sucursal y Base de Datos',
    summary: 'Gestión administrativa completa, checador biométrico USB, control de stock y borrado de cortes erróneos.',
    icon: Database,
    steps: [
      'Jornadas / Historial: consulta cortes pasados, reabre una jornada cerrada para corregirla o elimina cortes abiertos por equivocación (con confirmación y autorización).',
      'Créditos y Fiados (Alt + 8): controla cuentas por cobrar, fechas de vencimiento y abonos parciales que ingresan directo a la caja activa.',
      'Inventario / Stock (Alt + 9): administra existencias, alertas de stock mínimo, entradas/salidas/mermas, proveedores y órdenes de compra.',
      'Personal y Propinas: registra asistencia con PIN o con lector de huellas USB en 3 modos (USB Hello / Windows Hello, USB Serial R307/AS608/ZKTeco y USB HID teclado), además de repartir propinas y comisiones.',
      'Multi-Sucursal, Base de Datos y Cambiar Sucursal: compara ventas de todas tus sucursales, administra catálogos/clientes/empleados y cambia de sucursal con contraseña cifrada independiente.',
    ],
  },
  {
    id: 'seguridad-roles',
    title: '11. Seguridad, Contraseñas, Roles Personalizados y Antifraude',
    summary: 'Control total del Dueño sobre usuarios, contraseñas cifradas con confirmación obligatoria, permisos por cuadro y antifraude.',
    icon: ShieldCheck,
    steps: [
      'Entra a Configuración → Seguridad (sección exclusiva del Dueño / Administrador).',
      'Asigna la contraseña maestra del Dueño y elige si el sistema debe solicitar selección de usuario cada vez que se desbloquee la sucursal. Para cambiar o quitar una contraseña existente, POS & Data siempre solicita confirmar primero la contraseña actual.',
      'En "Roles Personalizados de Empleados" crea todos los puestos que requieras (Barista, Cocinero, Mesero, Repartidor, Contador) partiendo de una plantilla base.',
      'En "Gestor de Contraseñas y Roles por Empleado" asigna a cada colaborador su rol y contraseña personal (4 a 32 caracteres); modificar o eliminar una contraseña activa exige confirmar la contraseña actual del empleado o la contraseña maestra del Dueño.',
      'En "Permisos de Cuadros de la Pantalla de Inicio" elige "Por Rol" o "Por Empleado" para encender o apagar exactamente a qué módulos tiene acceso cada persona.',
      'En la sección Antifraude activa la solicitud de PIN de Encargado/Dueño para cancelaciones, descuentos manuales, cambios de precio, reaperturas o apertura de cajón sin venta, y exporta la bitácora en CSV.',
    ],
  },
  {
    id: 'migrar-bd',
    title: '12. Migrar base de datos (Soft Restaurant 9 / 10 / 11 / 12 y Excel / CSV / XML)',
    summary: 'Importa tu catálogo, ventas históricas, gastos, clientes y proveedores en pocos clics.',
    icon: FileSpreadsheet,
    steps: [
      'Entra a Configuración → Migrar base de datos.',
      'Elige el tipo de información a importar: Catálogo de Productos, Ventas Anteriores, Compras/Gastos, Clientes o Proveedores.',
      'Sube tu archivo exportado desde Soft Restaurant 9, 10, 11 o 12 (o de cualquier sistema) en formato .xlsx, .xls, .csv o .xml. También puedes descargar nuestra Plantilla Excel Completa (.xlsx).',
      'POS & Data detecta automáticamente columnas, fechas (incluso reportes de Ventas por Producto de SR 12 sin columna de fecha) y formas de pago; revisa la vista previa, ajusta cualquier columna si lo deseas y pulsa "Importar".',
      'Todos los registros se guardan en tu base de datos en la nube para la sucursal activa y aparecen de inmediato en POS, Historial de Cortes, Estadísticas e Inventario.',
    ],
  },
  {
    id: 'apariencia-resolucion',
    title: '13. Apariencia, Skin Legacy, Lista de Resoluciones y Pantalla Completa',
    summary: 'Paletas de color, modo claro de alto contraste (Skin Legacy), selector de resolución y Modo Ligero.',
    icon: Palette,
    steps: [
      'Entra a Configuración → Apariencia para elegir entre todas las paletas visuales de POS & Data, incluyendo Skin Legacy (fondo blanco de alto contraste y lectura clara) directamente dentro de Apariencia y Paletas de Color.',
      'En "Pantalla Completa y Resolución", abre la lista desplegable para seleccionar la resolución y escala que mejor se adapte a tu pantalla (Automática, HD 720p, Laptop 768p, HD+ 900p, Full HD 1080p, Amplia 2K, Ultra HD 4K o POS Táctil Grande).',
      'Pulsa "Pantalla Completa" para operar en modo kiosco sin barras del navegador.',
      'Si trabajas en una PC básica de 4 GB de RAM o tablet económica, activa el "Modo Ligero" para máxima velocidad.',
    ],
  },
  {
    id: 'integraciones-impresoras',
    title: '14. Integraciones, Impresoras Térmicas ESC/POS, Tickets y Respaldos',
    summary: 'Conexión con PAC SAT, terminales bancarias, impresoras por área, cajón RJ11 y respaldo local.',
    icon: Plug,
    steps: [
      'En Configuración → Integraciones configura tu PAC SAT (Facturapi o Finkok), tus terminales de pago (Mercado Pago Point y Clip) y tus cuentas de Delivery (Uber Eats, Rappi y DiDi Food).',
      'En Configuración → Tickets y Datos agrega impresoras térmicas (USB Desktop, Red LAN IP/9100, Bluetooth o Web Serial), asigna áreas (Caja, Cocina Caliente, Cocina Fría, Barra) y activa la apertura automática del cajón de dinero RJ11.',
      'Usa el Personalizador Visual de Ticket (58mm u 80mm) para subir logo, modificar textos, datos de Wi-Fi, redes sociales y vista previa en vivo.',
      'Descarga respaldos completos en JSON cuando lo necesites desde la misma pestaña.',
    ],
  },
  {
    id: 'notificaciones-multiplataforma-atajos',
    title: '15. Notificaciones, PC Windows, Android, iPhone (iOS) y Atajos de Teclado',
    summary: 'Alertas entre equipos, instalación multiplataforma, archivo .txt editable y lista exacta de atajos.',
    icon: Smartphone,
    steps: [
      'Notificaciones (Configuración → Notificaciones): cuando ocurre una venta, gasto, comanda o corte en un equipo, tus otros dispositivos conectados a la misma sucursal reciben un aviso en vivo. Puedes activar o apagar cada categoría y verificar actualizaciones de POS & Data.',
      'Windows, Android e iPhone (Configuración → PC, Android, iOS y .txt): escanea el código QR para abrir tu sucursal en celular, descarga el kit para Windows (.zip/.exe) o Android APK, o instala gratis en iPhone/iPad desde Safari (Compartir → Agregar a pantalla de inicio).',
      'También puedes crear y vincular el archivo editable POSData-BaseDeDatos.txt en tu PC para revisar o editar sucursales y empleados en texto plano.',
      'Atajos de teclado en PC: Backspace / Esc / Alt+M (Menú Principal), Alt+E (Nueva Entrada en Caja), Alt+S (Nueva Salida en Caja), Alt+1 (Entradas y Salidas), Alt+2 (POS), Alt+3 (Mapa de Mesas), Alt+4 (Delivery), Alt+5 (Cotizaciones), Alt+6 (Cocina y Recetas), Alt+7 (Facturación SAT), Alt+8 (Créditos), Alt+9 (Inventario) y Alt+0 (Lealtad y Promos).',
    ],
  },
];

export function HelpGuideView() {
  const [search, setSearch] = useState('');
  const [openIds, setOpenIds] = useState<string[]>(['inicio-barra', 'jornada', 'pos-cuentas']);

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
                  Manual Completo y Guía de Uso de POS &amp; Data
                </h2>
                <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary-border)]">
                  v{CURRENT_APP_VERSION}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 max-w-2xl leading-relaxed">
                Guía actualizada y verificada de todos los módulos de POS &amp; Data: barra superior y logo,
                caja diaria, POS, mesas, delivery, cocina KDS, facturación SAT, seguridad y roles,
                migración de base de datos, apariencia, impresoras y atajos.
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
            placeholder="Buscar tema (ej. mesas, delivery, migrar, huella, SAT, logo, atajos)..."
            className="bizu-input w-full pl-9 pr-3 py-2 text-xs placeholder:text-[11px] placeholder:opacity-55 rounded-lg"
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
            ¿Necesitas ajustar tickets, impresoras, roles, migración o apariencia? Selecciona la
            sección correspondiente en el menú lateral (PC) o en el menú de Configuración (móvil/tablet).
          </span>
        </div>
        <div className="inline-flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1">
            <BookOpen className="w-3.5 h-3.5" />
            Recetario
          </span>
          <span className="inline-flex items-center gap-1">
            <BarChart3 className="w-3.5 h-3.5" />
            Excel
          </span>
          <span className="inline-flex items-center gap-1">
            <Bell className="w-3.5 h-3.5" />
            Alertas
          </span>
          <span className="inline-flex items-center gap-1">
            <Keyboard className="w-3.5 h-3.5" />
            Atajos
          </span>
          <span className="inline-flex items-center gap-1">
            <Settings className="w-3.5 h-3.5" />
            POS &amp; Data v{CURRENT_APP_VERSION}
          </span>
        </div>
      </section>
    </div>
  );
}
