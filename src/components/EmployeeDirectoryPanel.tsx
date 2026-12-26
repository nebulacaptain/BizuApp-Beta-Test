import React, { memo, useMemo, useState } from 'react';
import {
  ArrowRight,
  Banknote,
  Check,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Printer,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import {
  EMPLOYEE_SALARY_TYPE_LABELS,
  OPERATOR_ROLE_LABELS,
  type AttendanceRecord,
  type Branch,
  type DailyCut,
  type Employee,
  type EmployeeSalaryType,
  type OperatorRole,
  type TipCommissionRecord,
} from '../types/bizu';
import { formatCurrency, getTodayIsoDate, roundMoney } from '../utils/calculations';
import { downloadCsvFile, printHtmlDocument } from '../utils/printHtmlFrame';
import {
  buildEmployeeDossierPrintHtml,
  buildEmployeesDirectoryCsv,
  buildEmployeesDirectoryPrintHtml,
  buildPrePayrollCsv,
  buildPrePayrollPrintHtml,
  computeEmployeePayrollSummary,
  formatMinutesAsHHMM,
  type EmployeePayrollRow,
} from '../utils/staffPayrollExport';
import * as bizuService from '../services/bizuService';

interface EmployeeDirectoryPanelProps {
  uid: string;
  businessName: string;
  activeBranch: Branch;
  activeCut?: DailyCut | null;
  branches: Branch[];
  employees: Employee[];
  attendanceLogs: AttendanceRecord[];
  tipCommissions: TipCommissionRecord[];
  onPostPayrollExpense?: (row: EmployeePayrollRow, fromDate: string, toDate: string) => Promise<void>;
  onJumpToCashDesk?: () => void;
  onNotify: (title: string, message: string, amount?: number) => void;
}

interface EmployeeFormState {
  name: string;
  role: string;
  accessRole: OperatorRole;
  branchId: string;
  phone: string;
  email: string;
  curp: string;
  rfc: string;
  nss: string;
  hireDate: string;
  salaryType: EmployeeSalaryType;
  baseSalary: string;
  commissionPercent: string;
  shiftSchedule: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  address: string;
  notes: string;
  pin: string;
  active: boolean;
}

function getIsoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function createEmptyForm(defaultBranchId: string): EmployeeFormState {
  return {
    name: '',
    role: 'Barista / Cajero',
    accessRole: 'cajero',
    branchId: defaultBranchId,
    phone: '',
    email: '',
    curp: '',
    rfc: '',
    nss: '',
    hireDate: getTodayIsoDate(),
    salaryType: 'semanal',
    baseSalary: '',
    commissionPercent: '0',
    shiftSchedule: 'Turno 1 · 07:00 - 15:00',
    emergencyContactName: '',
    emergencyContactPhone: '',
    address: '',
    notes: '',
    pin: '',
    active: true,
  };
}

function formFromEmployee(emp: Employee): EmployeeFormState {
  return {
    name: emp.name || '',
    role: emp.role || '',
    accessRole: emp.accessRole ?? 'cajero',
    branchId: emp.branchId || 'all',
    phone: emp.phone ?? '',
    email: emp.email ?? '',
    curp: emp.curp ?? '',
    rfc: emp.rfc ?? '',
    nss: emp.nss ?? '',
    hireDate: emp.hireDate ?? '',
    salaryType: emp.salaryType ?? 'semanal',
    baseSalary: emp.baseSalary !== undefined ? String(emp.baseSalary) : '',
    commissionPercent: emp.commissionPercent !== undefined ? String(emp.commissionPercent) : '0',
    shiftSchedule: emp.shiftSchedule ?? '',
    emergencyContactName: emp.emergencyContactName ?? '',
    emergencyContactPhone: emp.emergencyContactPhone ?? '',
    address: emp.address ?? '',
    notes: emp.notes ?? '',
    pin: '',
    active: emp.active,
  };
}

export const EmployeeDirectoryPanel = memo(function EmployeeDirectoryPanel({
  uid,
  businessName,
  activeBranch,
  activeCut = null,
  branches,
  employees,
  attendanceLogs,
  tipCommissions,
  onPostPayrollExpense,
  onJumpToCashDesk,
  onNotify,
}: EmployeeDirectoryPanelProps) {
  const today = getTodayIsoDate();
  const [fromDate, setFromDate] = useState<string>(() => getIsoDaysAgo(6));
  const [toDate, setToDate] = useState<string>(today);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(() => createEmptyForm(activeBranch.id));
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmPayId, setConfirmPayId] = useState<string | null>(null);
  const [paidIds, setPaidIds] = useState<Record<string, boolean>>({});
  const [payingId, setPayingId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const canPayFromCash = Boolean(activeCut && activeCut.status === 'abierto' && onPostPayrollExpense);

  const payrollRows = useMemo(
    () =>
      computeEmployeePayrollSummary({
        employees,
        branches,
        attendanceLogs,
        tipCommissions,
        fromDate,
        toDate,
      }),
    [employees, branches, attendanceLogs, tipCommissions, fromDate, toDate],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payrollRows.filter(({ employee }) => {
      if (statusFilter === 'active' && !employee.active) return false;
      if (statusFilter === 'inactive' && employee.active) return false;
      if (branchFilter !== 'all') {
        const empBranch = employee.branchId || 'all';
        if (empBranch !== 'all' && empBranch !== branchFilter) return false;
      }
      if (!q) return true;
      return (
        employee.name.toLowerCase().includes(q) ||
        (employee.role || '').toLowerCase().includes(q) ||
        (employee.phone || '').toLowerCase().includes(q) ||
        (employee.email || '').toLowerCase().includes(q) ||
        (employee.curp || '').toLowerCase().includes(q) ||
        (employee.rfc || '').toLowerCase().includes(q)
      );
    });
  }, [payrollRows, search, statusFilter, branchFilter]);

  const totals = useMemo(() => {
    return filteredRows.reduce(
      (acc, r) => ({
        activeCount: acc.activeCount + (r.employee.active ? 1 : 0),
        workedMinutes: acc.workedMinutes + r.workedMinutes,
        basePay: roundMoney(acc.basePay + r.estimatedBasePay),
        tipsAndComm: roundMoney(acc.tipsAndComm + r.tipsTotal + r.commissionsTotal),
        grandTotal: roundMoney(acc.grandTotal + r.grandTotal),
      }),
      { activeCount: 0, workedMinutes: 0, basePay: 0, tipsAndComm: 0, grandTotal: 0 },
    );
  }, [filteredRows]);

  function openNewForm() {
    setEditingEmp(null);
    setForm(createEmptyForm(activeBranch.id));
    setFormOpen(true);
    setErrorMsg(null);
    setOkMsg(null);
  }

  function openEditForm(emp: Employee) {
    setEditingEmp(emp);
    setForm(formFromEmployee(emp));
    setFormOpen(true);
    setErrorMsg(null);
    setOkMsg(null);
  }

  async function handleSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setOkMsg(null);
    const cleanName = form.name.trim();
    if (!cleanName) {
      setErrorMsg('El nombre completo del empleado es obligatorio.');
      return;
    }
    const parsedSalary = form.baseSalary.trim() ? parseFloat(form.baseSalary) : 0;
    if (!Number.isFinite(parsedSalary) || parsedSalary < 0 || parsedSalary > 1000000) {
      setErrorMsg('Ingresa un sueldo base válido (0 a 1,000,000).');
      return;
    }
    const parsedCommission = form.commissionPercent.trim() ? parseFloat(form.commissionPercent) : 0;
    if (!Number.isFinite(parsedCommission) || parsedCommission < 0 || parsedCommission > 100) {
      setErrorMsg('El porcentaje de comisión debe estar entre 0 y 100.');
      return;
    }

    setBusy(true);
    try {
      const dossierPayload: bizuService.EmployeeDossierInput = {
        accessRole: form.accessRole,
        branchId: form.branchId,
        phone: form.phone,
        email: form.email,
        curp: form.curp,
        rfc: form.rfc,
        nss: form.nss,
        hireDate: form.hireDate,
        salaryType: form.salaryType,
        baseSalary: parsedSalary,
        commissionPercent: parsedCommission,
        shiftSchedule: form.shiftSchedule,
        emergencyContactName: form.emergencyContactName,
        emergencyContactPhone: form.emergencyContactPhone,
        address: form.address,
        notes: form.notes,
        ...(form.pin.trim() ? { pin: form.pin.trim() } : {}),
      };

      if (editingEmp) {
        await bizuService.updateEmployee(editingEmp, {
          name: cleanName,
          role: form.role.trim(),
          active: form.active,
          ...dossierPayload,
        });
        setOkMsg(`Expediente de ${cleanName} actualizado correctamente.`);
        onNotify('Expediente actualizado', cleanName);
      } else {
        await bizuService.createEmployee(uid, cleanName, form.role.trim(), dossierPayload);
        setOkMsg(`Empleado ${cleanName} registrado en la base de datos.`);
        onNotify('Nuevo empleado', `${cleanName} (${form.role.trim() || 'Personal'})`);
      }
      setFormOpen(false);
      setEditingEmp(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el expediente.');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleActive(emp: Employee) {
    setErrorMsg(null);
    try {
      await bizuService.updateEmployee(emp, { active: !emp.active });
      setOkMsg(`${emp.name} marcado como ${!emp.active ? 'activo' : 'inactivo'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    }
  }

  async function handleDeleteEmployee(emp: Employee) {
    setErrorMsg(null);
    try {
      await bizuService.deleteEmployee(emp.id);
      setConfirmDeleteId(null);
      setOkMsg(`Empleado ${emp.name} eliminado del padrón.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo eliminar el empleado.');
    }
  }

  function handleExportDirectoryCsv() {
    const csv = buildEmployeesDirectoryCsv(
      filteredRows.map((r) => r.employee),
      branches,
    );
    downloadCsvFile(`POSData-Padron-Empleados-${today}.csv`, csv);
    setOkMsg(`Padrón exportado (${filteredRows.length} empleados en CSV para Excel).`);
  }

  function handleExportPayrollCsv() {
    const csv = buildPrePayrollCsv(filteredRows, fromDate, toDate);
    downloadCsvFile(`POSData-PreNomina-${fromDate}_a_${toDate}.csv`, csv);
    setOkMsg(`Pre-nómina exportada (${fromDate} a ${toDate}) en formato CSV.`);
  }

  function handlePrintDirectory() {
    const html = buildEmployeesDirectoryPrintHtml({
      businessName,
      branchName: activeBranch.name,
      employees: filteredRows.map((r) => r.employee),
      branches,
    });
    printHtmlDocument(html);
  }

  function handlePrintPrePayroll() {
    const html = buildPrePayrollPrintHtml({
      businessName,
      branchName: activeBranch.name,
      fromDate,
      toDate,
      rows: filteredRows,
    });
    printHtmlDocument(html);
  }

  function handlePrintDossier(emp: Employee, assignedBranchName: string) {
    const html = buildEmployeeDossierPrintHtml({
      businessName,
      branchName: activeBranch.name,
      employee: emp,
      assignedBranchName,
    });
    printHtmlDocument(html);
  }

  async function handleConfirmPayrollPayout(row: EmployeePayrollRow) {
    if (!onPostPayrollExpense) return;
    if (!activeCut || activeCut.status !== 'abierto') {
      setErrorMsg('Abre una jornada de caja primero para descontar el pago de nómina.');
      return;
    }
    if (row.grandTotal <= 0) {
      setErrorMsg('El monto total de pre-nómina debe ser mayor a $0.00.');
      return;
    }
    setErrorMsg(null);
    setOkMsg(null);
    setPayingId(row.employee.id);
    try {
      await onPostPayrollExpense(row, fromDate, toDate);
      setPaidIds((prev) => ({ ...prev, [`${row.employee.id}_${fromDate}_${toDate}`]: true }));
      setConfirmPayId(null);
      setOkMsg(
        `Pago de nómina de ${row.employee.name} (${formatCurrency(row.grandTotal)}) registrado como egreso en Caja.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar el pago en Caja.');
    } finally {
      setPayingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="p-3 rounded-lg border bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)] text-xs sm:text-sm font-medium">
          {errorMsg}
        </div>
      )}
      {okMsg && (
        <div className="p-3 rounded-lg border bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)] text-xs sm:text-sm font-medium flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{okMsg}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bizu-card p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Personal mostrado</div>
          <div className="font-mono-num text-xl font-bold text-[var(--text-primary)] mt-1">
            {filteredRows.length}{' '}
            <span className="text-xs font-normal text-[var(--text-muted)]">
              ({totals.activeCount} activos)
            </span>
          </div>
        </div>
        <div className="bizu-card p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Horas en periodo</div>
          <div className="font-mono-num text-xl font-bold text-[var(--text-primary)] mt-1">
            {formatMinutesAsHHMM(totals.workedMinutes)}
          </div>
        </div>
        <div className="bizu-card p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Sueldo base estimado</div>
          <div className="font-mono-num text-xl font-bold text-[var(--text-primary)] mt-1">
            {formatCurrency(totals.basePay)}
          </div>
        </div>
        <div className="bizu-card p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Total pre-nómina (+ propinas)</div>
          <div className="font-mono-num text-xl font-bold text-[var(--accent-primary)] mt-1">
            {formatCurrency(totals.grandTotal)}
          </div>
        </div>
      </div>

      {/* Period, Export & Print Toolbar */}
      <div className="bizu-card p-4 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                Periodo desde
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="bizu-input px-2.5 py-1.5 rounded-lg text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                Hasta
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="bizu-input px-2.5 py-1.5 rounded-lg text-xs font-mono-num"
              />
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setFromDate(getIsoDaysAgo(6));
                  setToDate(today);
                }}
                className="bizu-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              >
                7 días
              </button>
              <button
                type="button"
                onClick={() => {
                  setFromDate(getIsoDaysAgo(14));
                  setToDate(today);
                }}
                className="bizu-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              >
                Quincena
              </button>
              <button
                type="button"
                onClick={() => {
                  setFromDate(`${today.slice(0, 7)}-01`);
                  setToDate(today);
                }}
                className="bizu-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              >
                Mes
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportDirectoryCsv}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Padrón CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportPayrollCsv}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Pre-Nómina CSV</span>
            </button>
            <button
              type="button"
              onClick={handlePrintDirectory}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir padrón</span>
            </button>
            <button
              type="button"
              onClick={handlePrintPrePayroll}
              className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Imprimir pre-nómina</span>
            </button>
            {onJumpToCashDesk && (
              <button
                type="button"
                onClick={onJumpToCashDesk}
                className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                title="Abrir Entradas y salidas de caja"
              >
                <Banknote className="w-3.5 h-3.5" />
                <span>Ir a Caja</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={openNewForm}
              className="bizu-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Nuevo empleado</span>
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
          <div className="sm:col-span-6 relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, puesto, teléfono, CURP o RFC..."
              className="bizu-input w-full pl-8 pr-3 py-1.5 rounded-lg text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
              className="bizu-input w-full px-2.5 py-1.5 rounded-lg text-xs"
            >
              <option value="all">Todos los estados</option>
              <option value="active">Solo activos</option>
              <option value="inactive">Solo inactivos</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="bizu-input w-full px-2.5 py-1.5 rounded-lg text-xs"
            >
              <option value="all">Todas las sucursales</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Create / Edit HR Dossier Form */}
      {formOpen && (
        <form onSubmit={handleSubmitForm} className="bizu-card p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <h3 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
              {editingEmp ? `Editar expediente: ${editingEmp.name}` : 'Nuevo expediente de empleado'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingEmp(null);
              }}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer"
              aria-label="Cerrar formulario"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Nombre completo *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Ej. María Fernanda López"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Puesto / Cargo
              </label>
              <input
                type="text"
                maxLength={50}
                value={form.role}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
                placeholder="Barista, Mesero, Cocinero..."
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Nivel de acceso POS
              </label>
              <select
                value={form.accessRole}
                onChange={(e) => setForm((p) => ({ ...p, accessRole: e.target.value as OperatorRole }))}
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              >
                <option value="cajero">{OPERATOR_ROLE_LABELS.cajero}</option>
                <option value="encargado">{OPERATOR_ROLE_LABELS.encargado}</option>
                <option value="dueno">{OPERATOR_ROLE_LABELS.dueno}</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Sucursal asignada
              </label>
              <select
                value={form.branchId}
                onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value }))}
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              >
                <option value="all">Todas las sucursales</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Fecha de ingreso
              </label>
              <input
                type="date"
                value={form.hireDate}
                onChange={(e) => setForm((p) => ({ ...p, hireDate: e.target.value }))}
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Horario / Turno
              </label>
              <input
                type="text"
                maxLength={80}
                value={form.shiftSchedule}
                onChange={(e) => setForm((p) => ({ ...p, shiftSchedule: e.target.value }))}
                placeholder="L-S 07:00 - 15:00"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                PIN de checador / caja {editingEmp ? '(dejar vacío para conservar)' : '(opcional)'}
              </label>
              <input
                type="password"
                maxLength={32}
                value={form.pin}
                onChange={(e) => setForm((p) => ({ ...p, pin: e.target.value }))}
                placeholder="4 a 32 caracteres"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Esquema de sueldo
              </label>
              <select
                value={form.salaryType}
                onChange={(e) =>
                  setForm((p) => ({ ...p, salaryType: e.target.value as EmployeeSalaryType }))
                }
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              >
                {(Object.keys(EMPLOYEE_SALARY_TYPE_LABELS) as EmployeeSalaryType[]).map((key) => (
                  <option key={key} value={key}>
                    {EMPLOYEE_SALARY_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Sueldo base ($)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.baseSalary}
                onChange={(e) => setForm((p) => ({ ...p, baseSalary: e.target.value }))}
                placeholder="0.00"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Comisión (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={form.commissionPercent}
                onChange={(e) => setForm((p) => ({ ...p, commissionPercent: e.target.value }))}
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Teléfono
              </label>
              <input
                type="tel"
                maxLength={32}
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="Ej. 55 1234 5678"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Correo electrónico
              </label>
              <input
                type="email"
                maxLength={120}
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="nombre@correo.com"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                CURP
              </label>
              <input
                type="text"
                maxLength={24}
                value={form.curp}
                onChange={(e) => setForm((p) => ({ ...p, curp: e.target.value.toUpperCase() }))}
                placeholder="18 caracteres"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs font-mono-num uppercase"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                RFC
              </label>
              <input
                type="text"
                maxLength={16}
                value={form.rfc}
                onChange={(e) => setForm((p) => ({ ...p, rfc: e.target.value.toUpperCase() }))}
                placeholder="13 caracteres"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs font-mono-num uppercase"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                NSS (IMSS)
              </label>
              <input
                type="text"
                maxLength={20}
                value={form.nss}
                onChange={(e) => setForm((p) => ({ ...p, nss: e.target.value }))}
                placeholder="11 dígitos"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs font-mono-num"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Domicilio
              </label>
              <input
                type="text"
                maxLength={180}
                value={form.address}
                onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                placeholder="Calle, número, colonia y ciudad"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Contacto de emergencia
              </label>
              <input
                type="text"
                maxLength={80}
                value={form.emergencyContactName}
                onChange={(e) => setForm((p) => ({ ...p, emergencyContactName: e.target.value }))}
                placeholder="Nombre y parentesco"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Teléfono de emergencia
              </label>
              <input
                type="tel"
                maxLength={32}
                value={form.emergencyContactPhone}
                onChange={(e) => setForm((p) => ({ ...p, emergencyContactPhone: e.target.value }))}
                placeholder="Teléfono directo"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Observaciones / Notas del expediente
              </label>
              <input
                type="text"
                maxLength={300}
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Talla de uniforme, capacitaciones, acuerdos de horario..."
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
            {editingEmp ? (
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm((p) => ({ ...p, active: e.target.checked }))}
                />
                <span>Empleado activo en el sistema</span>
              </label>
            ) : (
              <span className="text-[11px] text-[var(--text-muted)]">
                Todos los datos se guardan en tiempo real en tu base de datos Firestore.
              </span>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingEmp(null);
                }}
                className="bizu-btn-secondary px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="bizu-btn-primary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Guardando...' : editingEmp ? 'Guardar cambios' : 'Registrar empleado'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Employee Directory & Pre-Payroll Table */}
      <div className="bizu-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                <th className="py-2.5 px-3 font-semibold">Empleado y puesto</th>
                <th className="py-2.5 px-3 font-semibold">Contacto / Fiscal</th>
                <th className="py-2.5 px-3 font-semibold">Sueldo / Horario</th>
                <th className="py-2.5 px-3 font-semibold text-right">Asistencia</th>
                <th className="py-2.5 px-3 font-semibold text-right">Propinas / Com.</th>
                <th className="py-2.5 px-3 font-semibold text-right">Pre-nómina</th>
                <th className="py-2.5 px-3 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[var(--text-muted)]">
                    No se encontraron empleados con esos filtros. Usa “Nuevo empleado” para dar de alta el primero.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const { employee } = row;
                  return (
                    <tr
                      key={employee.id}
                      className={`hover:bg-[var(--bg-subtle)]/60 transition-colors ${
                        !employee.active ? 'opacity-60' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                          <span>{employee.name}</span>
                          {!employee.active && (
                            <span className="text-[10px] font-medium text-[var(--status-danger)]">
                              (Inactivo)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {employee.role || 'Sin puesto'} · {row.branchName}
                        </div>
                        {employee.hireDate && (
                          <div className="text-[10px] text-[var(--text-muted)]">
                            Ingreso: {employee.hireDate}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top">
                        <div className="text-[var(--text-primary)]">
                          {employee.phone || 'Sin teléfono'}
                        </div>
                        {employee.email && (
                          <div className="text-[11px] text-[var(--text-muted)] truncate max-w-[180px]">
                            {employee.email}
                          </div>
                        )}
                        <div className="text-[10px] font-mono-num text-[var(--text-muted)]">
                          {employee.rfc ? `RFC: ${employee.rfc}` : 'RFC —'}
                          {employee.nss ? ` · IMSS: ${employee.nss}` : ''}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top">
                        <div className="font-mono-num font-semibold text-[var(--text-primary)]">
                          {employee.baseSalary
                            ? `${formatCurrency(employee.baseSalary)} (${
                                employee.salaryType
                                  ? EMPLOYEE_SALARY_TYPE_LABELS[employee.salaryType]
                                  : 'Semanal'
                              })`
                            : 'Sin sueldo base'}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {employee.shiftSchedule || 'Horario abierto'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right font-mono-num">
                        <div className="font-semibold text-[var(--text-primary)]">
                          {formatMinutesAsHHMM(row.workedMinutes)}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {row.daysWorked} {row.daysWorked === 1 ? 'día' : 'días'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right font-mono-num">
                        <div className="text-[var(--text-primary)]">
                          {formatCurrency(row.tipsTotal + row.commissionsTotal)}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          Prop: {formatCurrency(row.tipsTotal)}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right font-mono-num">
                        <div className="font-bold text-[var(--accent-primary)]">
                          {formatCurrency(row.grandTotal)}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          Base: {formatCurrency(row.estimatedBasePay)}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right">
                        <div className="inline-flex items-center justify-end gap-1 flex-wrap">
                          {row.grandTotal > 0 && onPostPayrollExpense && (
                            paidIds[`${employee.id}_${fromDate}_${toDate}`] ? (
                              <span
                                title="Pago registrado en egresos de la caja abierta"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--status-ok-bg)] text-[var(--status-ok)] border border-[var(--status-ok-border)] text-[10px] font-semibold"
                              >
                                <Check className="w-3 h-3" />
                                <span>Pagado</span>
                              </span>
                            ) : confirmPayId === employee.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={payingId === employee.id}
                                  onClick={() => void handleConfirmPayrollPayout(row)}
                                  className="px-2 py-1 rounded-md bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {payingId === employee.id ? 'Registrando...' : `Confirmar ${formatCurrency(row.grandTotal)}`}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmPayId(null)}
                                  className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                  title="Cancelar"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={!canPayFromCash}
                                onClick={() => setConfirmPayId(employee.id)}
                                title={
                                  canPayFromCash
                                    ? `Registrar pago de ${formatCurrency(row.grandTotal)} como egreso de Nómina en la caja abierta`
                                    : 'Abre una jornada de caja para pagar desde aquí'
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bizu-btn-secondary text-[10px] font-semibold cursor-pointer disabled:opacity-40"
                              >
                                <Banknote className="w-3 h-3" />
                                <span>Pagar en caja</span>
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            onClick={() => openEditForm(employee)}
                            title="Editar expediente"
                            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintDossier(employee, row.branchName)}
                            title="Imprimir ficha de expediente"
                            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(employee)}
                            title={employee.active ? 'Desactivar empleado' : 'Reactivar empleado'}
                            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                          >
                            {employee.active ? (
                              <UserX className="w-3.5 h-3.5" />
                            ) : (
                              <UserCheck className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {confirmDeleteId === employee.id ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteEmployee(employee)}
                              className="px-2 py-1 rounded-md bg-[var(--status-danger)] text-white text-[10px] font-semibold cursor-pointer"
                            >
                              Confirmar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(employee.id)}
                              title="Eliminar empleado"
                              className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
});
