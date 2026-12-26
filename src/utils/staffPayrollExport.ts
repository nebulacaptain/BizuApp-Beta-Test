import {
  EMPLOYEE_SALARY_TYPE_LABELS,
  OPERATOR_ROLE_LABELS,
  type AttendanceRecord,
  type Branch,
  type Employee,
  type TipCommissionRecord,
} from '../types/bizu';
import { formatCurrency, roundMoney } from './calculations';
import { escapeHtml, serializeCsv } from './printHtmlFrame';

export interface EmployeePayrollRow {
  employee: Employee;
  branchName: string;
  daysWorked: number;
  workedMinutes: number;
  workedHours: number;
  estimatedBasePay: number;
  tipsTotal: number;
  commissionsTotal: number;
  grandTotal: number;
}

export function formatMinutesAsHHMM(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/**
 * Estima el pago base del periodo según el esquema configurado en el expediente del empleado.
 */
export function estimateBasePayForPeriod(
  employee: Employee,
  workedMinutes: number,
  daysWorked: number,
  periodDays: number,
): number {
  const rate =
    typeof employee.baseSalary === 'number' && Number.isFinite(employee.baseSalary) && employee.baseSalary > 0
      ? employee.baseSalary
      : 0;
  if (rate <= 0) return 0;
  if (daysWorked <= 0 && workedMinutes <= 0) return 0;

  const type = employee.salaryType ?? 'semanal';
  switch (type) {
    case 'hora':
      return roundMoney((workedMinutes / 60) * rate);
    case 'diario':
      return roundMoney(daysWorked * rate);
    case 'semanal':
      return roundMoney((rate / 6) * Math.min(daysWorked, Math.max(6, periodDays)));
    case 'quincenal':
      return roundMoney(periodDays >= 12 ? rate : (rate / 15) * Math.max(daysWorked, 1));
    case 'mensual':
      return roundMoney((rate / 30) * Math.max(periodDays, 1));
    default:
      return 0;
  }
}

export function computeDateRangeDays(fromIso: string, toIso: string): number {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec((fromIso || '').trim());
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec((toIso || '').trim());
  if (!m1 || !m2) return 7;
  const startUtc = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const endUtc = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  const diff = Math.round((endUtc - startUtc) / 86_400_000) + 1;
  return Math.max(1, Math.min(366, diff));
}

export function computeEmployeePayrollSummary(params: {
  employees: Employee[];
  branches: Branch[];
  attendanceLogs: AttendanceRecord[];
  tipCommissions: TipCommissionRecord[];
  fromDate: string;
  toDate: string;
}): EmployeePayrollRow[] {
  const { employees, branches, attendanceLogs, tipCommissions, fromDate, toDate } = params;
  const branchMap = new Map<string, string>(branches.map((b) => [b.id, b.name]));
  const periodDays = computeDateRangeDays(fromDate, toDate);

  return employees
    .slice()
    .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'es'))
    .map((emp) => {
      const empAttendance = attendanceLogs.filter(
        (a) => a.employeeId === emp.id && a.date >= fromDate && a.date <= toDate,
      );
      const uniqueDays = new Set(empAttendance.map((a) => a.date));
      const workedMinutes = empAttendance.reduce((sum, a) => sum + (a.workedMinutes || 0), 0);
      const workedHours = roundMoney(workedMinutes / 60);

      const empTips = tipCommissions.filter(
        (t) => t.employeeId === emp.id && t.date >= fromDate && t.date <= toDate,
      );
      const tipsTotal = roundMoney(
        empTips.filter((t) => t.type === 'propina').reduce((sum, t) => sum + t.amount, 0),
      );
      const commissionsTotal = roundMoney(
        empTips.filter((t) => t.type === 'comision').reduce((sum, t) => sum + t.amount, 0),
      );

      const daysWorked = uniqueDays.size;
      const estimatedBasePay = estimateBasePayForPeriod(emp, workedMinutes, daysWorked, periodDays);
      const grandTotal = roundMoney(estimatedBasePay + tipsTotal + commissionsTotal);

      const branchName =
        emp.branchId && emp.branchId !== 'all'
          ? branchMap.get(emp.branchId) ?? 'Sucursal asignada'
          : 'Todas las sucursales';

      return {
        employee: emp,
        branchName,
        daysWorked,
        workedMinutes,
        workedHours,
        estimatedBasePay,
        tipsTotal,
        commissionsTotal,
        grandTotal,
      };
    });
}

export interface PayrollCashExpensePayload {
  concept: string;
  category: string;
  amount: number;
  receiptNote: string;
}

/**
 * Construye el payload de egreso de caja listo para registrarse en la jornada abierta
 * (respeta los límites estrictos de longitud de Firestore para gastos).
 */
export function buildPayrollCashExpensePayload(
  row: EmployeePayrollRow,
  fromDate: string,
  toDate: string,
): PayrollCashExpensePayload {
  const empName = row.employee.name.trim() || 'Empleado';
  const concept = `Pago nómina: ${empName} (${fromDate} a ${toDate})`.slice(0, 140);
  const receiptNote = [
    `Empleado: ${empName}${row.employee.role ? ` (${row.employee.role})` : ''}`,
    `Periodo: ${fromDate} a ${toDate}`,
    `Asistencia: ${row.daysWorked}d / ${formatMinutesAsHHMM(row.workedMinutes)}`,
    `Base: ${formatCurrency(row.estimatedBasePay)}`,
    `Propinas: ${formatCurrency(row.tipsTotal)}`,
    `Comisiones: ${formatCurrency(row.commissionsTotal)}`,
  ]
    .join(' · ')
    .slice(0, 500);

  return {
    concept,
    category: 'Nómina',
    amount: roundMoney(Math.max(0, row.grandTotal)),
    receiptNote,
  };
}

export function buildEmployeesDirectoryCsv(employees: Employee[], branches: Branch[]): string {
  const branchMap = new Map<string, string>(branches.map((b) => [b.id, b.name]));
  const headers = [
    'ID',
    'Nombre Completo',
    'Puesto',
    'Nivel de Acceso',
    'Sucursal',
    'Estado',
    'Teléfono',
    'Correo',
    'Fecha de Ingreso',
    'Horario / Turno',
    'Esquema Sueldo',
    'Sueldo Base',
    'Comisión %',
    'CURP',
    'RFC',
    'NSS (IMSS)',
    'Contacto Emergencia',
    'Teléfono Emergencia',
    'Domicilio',
    'Notas',
  ];

  const rows = employees.map((emp) => [
    emp.id,
    emp.name,
    emp.role || '',
    emp.accessRole ? OPERATOR_ROLE_LABELS[emp.accessRole] : 'Cajero',
    emp.branchId && emp.branchId !== 'all' ? branchMap.get(emp.branchId) ?? emp.branchId : 'Todas',
    emp.active ? 'ACTIVO' : 'INACTIVO',
    emp.phone ?? '',
    emp.email ?? '',
    emp.hireDate ?? '',
    emp.shiftSchedule ?? '',
    emp.salaryType ? EMPLOYEE_SALARY_TYPE_LABELS[emp.salaryType] : '',
    emp.baseSalary ?? 0,
    emp.commissionPercent ?? 0,
    emp.curp ?? '',
    emp.rfc ?? '',
    emp.nss ?? '',
    emp.emergencyContactName ?? '',
    emp.emergencyContactPhone ?? '',
    emp.address ?? '',
    emp.notes ?? '',
  ]);

  return serializeCsv(headers, rows);
}

export function buildPrePayrollCsv(
  rows: EmployeePayrollRow[],
  fromDate: string,
  toDate: string,
): string {
  const headers = [
    'Periodo Inicio',
    'Periodo Fin',
    'Empleado',
    'Puesto',
    'Sucursal',
    'Estado',
    'Días Asistidos',
    'Horas Trabajadas',
    'Esquema',
    'Sueldo Base Config.',
    'Sueldo Estimado Periodo',
    'Propinas',
    'Comisiones',
    'Total a Pagar',
  ];

  const dataRows = rows.map((r) => [
    fromDate,
    toDate,
    r.employee.name,
    r.employee.role || '',
    r.branchName,
    r.employee.active ? 'ACTIVO' : 'INACTIVO',
    r.daysWorked,
    r.workedHours,
    r.employee.salaryType ? EMPLOYEE_SALARY_TYPE_LABELS[r.employee.salaryType] : 'Semanal',
    r.employee.baseSalary ?? 0,
    r.estimatedBasePay,
    r.tipsTotal,
    r.commissionsTotal,
    r.grandTotal,
  ]);

  return serializeCsv(headers, dataRows);
}

const PRINT_BASE_CSS = `
  @page { size: letter; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #111827; margin: 0; font-size: 11px; line-height: 1.45; }
  .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111827; padding-bottom: 10px; margin-bottom: 14px; }
  .brand { font-size: 18px; font-weight: 800; letter-spacing: -0.02em; }
  .sub { color: #4B5563; font-size: 11px; margin-top: 2px; }
  .meta { text-align: right; font-size: 10px; color: #4B5563; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: #374151; border-bottom: 1px solid #D1D5DB; padding-bottom: 4px; margin: 16px 0 8px; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px 16px; }
  .field { border-bottom: 1px dotted #E5E7EB; padding-bottom: 4px; }
  .label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.05em; color: #6B7280; display: block; }
  .value { font-size: 11.5px; font-weight: 600; color: #111827; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #D1D5DB; padding: 6px 7px; text-align: left; font-size: 10px; }
  th { background: #F3F4F6; font-weight: 700; text-transform: uppercase; font-size: 9px; letter-spacing: 0.04em; color: #374151; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .totals td { font-weight: 800; background: #F9FAFB; }
  .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 42px; }
  .sig-box { border-top: 1px solid #111827; padding-top: 6px; text-align: center; font-size: 10px; color: #374151; }
  .footer { margin-top: 20px; font-size: 9px; color: #6B7280; text-align: center; }
`;

export function buildEmployeeDossierPrintHtml(params: {
  businessName: string;
  branchName: string;
  employee: Employee;
  assignedBranchName: string;
}): string {
  const { businessName, branchName, employee, assignedBranchName } = params;
  const generatedAt = new Date().toLocaleString('es-MX');
  const salaryLabel = employee.salaryType ? EMPLOYEE_SALARY_TYPE_LABELS[employee.salaryType] : 'No definido';
  const roleLabel = employee.accessRole ? OPERATOR_ROLE_LABELS[employee.accessRole] : 'Cajero';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Expediente de Empleado · ${escapeHtml(employee.name)}</title>
  <style>${PRINT_BASE_CSS}</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(businessName)}</div>
      <div class="sub">Ficha / Expediente Individual de Personal · Sucursal ${escapeHtml(branchName)}</div>
    </div>
    <div class="meta">
      <div><strong>Folio ID:</strong> ${escapeHtml(employee.id)}</div>
      <div><strong>Estado:</strong> ${employee.active ? 'ACTIVO' : 'INACTIVO'}</div>
      <div>Emitido: ${escapeHtml(generatedAt)}</div>
    </div>
  </div>

  <h2>1. Datos Generales y Laborales</h2>
  <div class="grid">
    <div class="field"><span class="label">Nombre completo</span><span class="value">${escapeHtml(employee.name)}</span></div>
    <div class="field"><span class="label">Puesto / Cargo</span><span class="value">${escapeHtml(employee.role || 'Sin especificar')}</span></div>
    <div class="field"><span class="label">Nivel de acceso POS</span><span class="value">${escapeHtml(roleLabel)}</span></div>
    <div class="field"><span class="label">Sucursal asignada</span><span class="value">${escapeHtml(assignedBranchName)}</span></div>
    <div class="field"><span class="label">Fecha de ingreso</span><span class="value">${escapeHtml(employee.hireDate || 'No registrada')}</span></div>
    <div class="field"><span class="label">Turno / Horario habitual</span><span class="value">${escapeHtml(employee.shiftSchedule || 'No especificado')}</span></div>
    <div class="field"><span class="label">Sueldo base</span><span class="value">${employee.baseSalary ? `${escapeHtml(formatCurrency(employee.baseSalary))} (${escapeHtml(salaryLabel)})` : 'No registrado'}</span></div>
    <div class="field"><span class="label">Comisión configurada</span><span class="value">${escapeHtml(String(employee.commissionPercent ?? 0))}%</span></div>
  </div>

  <h2>2. Datos de Contacto y Fiscales / IMSS</h2>
  <div class="grid">
    <div class="field"><span class="label">Teléfono</span><span class="value">${escapeHtml(employee.phone || '—')}</span></div>
    <div class="field"><span class="label">Correo electrónico</span><span class="value">${escapeHtml(employee.email || '—')}</span></div>
    <div class="field"><span class="label">CURP</span><span class="value">${escapeHtml(employee.curp || '—')}</span></div>
    <div class="field"><span class="label">RFC</span><span class="value">${escapeHtml(employee.rfc || '—')}</span></div>
    <div class="field"><span class="label">NSS (IMSS)</span><span class="value">${escapeHtml(employee.nss || '—')}</span></div>
    <div class="field"><span class="label">Domicilio</span><span class="value">${escapeHtml(employee.address || '—')}</span></div>
  </div>

  <h2>3. Contacto de Emergencia y Observaciones</h2>
  <div class="grid">
    <div class="field"><span class="label">Contacto de emergencia</span><span class="value">${escapeHtml(employee.emergencyContactName || '—')}</span></div>
    <div class="field"><span class="label">Teléfono de emergencia</span><span class="value">${escapeHtml(employee.emergencyContactPhone || '—')}</span></div>
  </div>
  <div class="field" style="margin-top:8px;">
    <span class="label">Notas administrativas</span>
    <span class="value">${escapeHtml(employee.notes || 'Sin observaciones registradas.')}</span>
  </div>

  <div class="signatures">
    <div class="sig-box">Firma de conformidad del trabajador<br/><strong>${escapeHtml(employee.name)}</strong></div>
    <div class="sig-box">Firma de Dirección / Recursos Humanos<br/><strong>${escapeHtml(businessName)}</strong></div>
  </div>

  <div class="footer">Documento generado por POS &amp; Data · Control Interno de Recursos Humanos</div>
</body>
</html>`;
}

export function buildEmployeesDirectoryPrintHtml(params: {
  businessName: string;
  branchName: string;
  employees: Employee[];
  branches: Branch[];
}): string {
  const { businessName, branchName, employees, branches } = params;
  const branchMap = new Map<string, string>(branches.map((b) => [b.id, b.name]));
  const generatedAt = new Date().toLocaleString('es-MX');

  const rowsHtml = employees
    .map((emp, idx) => {
      const assignedBranch =
        emp.branchId && emp.branchId !== 'all' ? branchMap.get(emp.branchId) ?? 'Asignada' : 'Todas';
      const salaryText = emp.baseSalary
        ? `${formatCurrency(emp.baseSalary)} / ${emp.salaryType ? EMPLOYEE_SALARY_TYPE_LABELS[emp.salaryType] : 'Sem.'}`
        : '—';
      return `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(emp.name)}</strong><br/><span style="color:#6B7280;">${escapeHtml(emp.email || '')}</span></td>
        <td>${escapeHtml(emp.role || '—')}</td>
        <td>${escapeHtml(assignedBranch)}</td>
        <td>${escapeHtml(emp.phone || '—')}</td>
        <td>${escapeHtml(emp.hireDate || '—')}</td>
        <td>${escapeHtml(emp.shiftSchedule || '—')}</td>
        <td class="num">${escapeHtml(salaryText)}</td>
        <td>${emp.active ? 'Activo' : 'Inactivo'}</td>
      </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Padrón de Empleados · ${escapeHtml(businessName)}</title>
  <style>${PRINT_BASE_CSS}</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(businessName)}</div>
      <div class="sub">Padrón General de Empleados · Sucursal ${escapeHtml(branchName)}</div>
    </div>
    <div class="meta">
      <div><strong>Total registrados:</strong> ${employees.length}</div>
      <div>Emitido: ${escapeHtml(generatedAt)}</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Empleado</th>
        <th>Puesto</th>
        <th>Sucursal</th>
        <th>Teléfono</th>
        <th>Ingreso</th>
        <th>Horario</th>
        <th class="num">Sueldo base</th>
        <th>Estado</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="footer">Documento generado por POS &amp; Data · Padrón de Personal</div>
</body>
</html>`;
}

export function buildPrePayrollPrintHtml(params: {
  businessName: string;
  branchName: string;
  fromDate: string;
  toDate: string;
  rows: EmployeePayrollRow[];
}): string {
  const { businessName, branchName, fromDate, toDate, rows } = params;
  const generatedAt = new Date().toLocaleString('es-MX');

  const totalBase = roundMoney(rows.reduce((s, r) => s + r.estimatedBasePay, 0));
  const totalTips = roundMoney(rows.reduce((s, r) => s + r.tipsTotal, 0));
  const totalComm = roundMoney(rows.reduce((s, r) => s + r.commissionsTotal, 0));
  const totalGrand = roundMoney(rows.reduce((s, r) => s + r.grandTotal, 0));

  const bodyHtml = rows
    .map(
      (r) => `<tr>
        <td><strong>${escapeHtml(r.employee.name)}</strong><br/><span style="color:#6B7280;">${escapeHtml(r.employee.role || '—')}</span></td>
        <td class="num">${r.daysWorked}</td>
        <td class="num">${escapeHtml(formatMinutesAsHHMM(r.workedMinutes))}</td>
        <td class="num">${escapeHtml(formatCurrency(r.estimatedBasePay))}</td>
        <td class="num">${escapeHtml(formatCurrency(r.tipsTotal))}</td>
        <td class="num">${escapeHtml(formatCurrency(r.commissionsTotal))}</td>
        <td class="num"><strong>${escapeHtml(formatCurrency(r.grandTotal))}</strong></td>
        <td style="min-width:110px;"></td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Pre-Nómina ${escapeHtml(fromDate)} a ${escapeHtml(toDate)}</title>
  <style>${PRINT_BASE_CSS}</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(businessName)}</div>
      <div class="sub">Formato de Asistencia, Propinas y Pre-Nómina · Sucursal ${escapeHtml(branchName)}</div>
    </div>
    <div class="meta">
      <div><strong>Periodo:</strong> ${escapeHtml(fromDate)} al ${escapeHtml(toDate)}</div>
      <div>Emitido: ${escapeHtml(generatedAt)}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Empleado / Puesto</th>
        <th class="num">Días</th>
        <th class="num">Horas</th>
        <th class="num">Sueldo est.</th>
        <th class="num">Propinas</th>
        <th class="num">Comisiones</th>
        <th class="num">Total pago</th>
        <th>Firma de recibido</th>
      </tr>
    </thead>
    <tbody>
      ${bodyHtml}
      <tr class="totals">
        <td colspan="3">TOTALES DEL PERIODO (${rows.length} empleados)</td>
        <td class="num">${escapeHtml(formatCurrency(totalBase))}</td>
        <td class="num">${escapeHtml(formatCurrency(totalTips))}</td>
        <td class="num">${escapeHtml(formatCurrency(totalComm))}</td>
        <td class="num">${escapeHtml(formatCurrency(totalGrand))}</td>
        <td></td>
      </tr>
    </tbody>
  </table>

  <div class="signatures">
    <div class="sig-box">Elaboró / Encargado de Sucursal</div>
    <div class="sig-box">Autorizó / Dirección General</div>
  </div>
  <div class="footer">POS &amp; Data · Recibo de Pre-Nómina y Reparto de Propinas</div>
</body>
</html>`;
}
