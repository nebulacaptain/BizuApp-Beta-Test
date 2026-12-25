import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Edit2,
  KeyRound,
  Lock,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AUDIT_ACTION_LABELS,
  EMPLOYEE_ROLE_PRESETS,
  LIMITS,
  OPERATOR_ROLE_LABELS,
  type AuditActionType,
  type AuditLogRecord,
  type Branch,
  type BusinessSector,
  type CustomerRecord,
  type Employee,
  type OperatorRole,
} from '../types/bizu';
import { getSectorConfig } from '../utils/appPreferences';
import { formatCurrency, formatDateShortEs } from '../utils/calculations';
import { validateBranchPasscode } from '../utils/crypto';

interface Props {
  employees: Employee[];
  branches: Branch[];
  customers: CustomerRecord[];
  auditLogs?: AuditLogRecord[];
  activeBranchId: string;
  businessSector?: BusinessSector;
  businessName?: string;
  onAddEmployee: (
    name: string,
    role: string,
    options?: { accessRole?: OperatorRole; pin?: string },
  ) => Promise<void>;
  onUpdateEmployee: (
    emp: Employee,
    updates: {
      name?: string;
      role?: string;
      active?: boolean;
      accessRole?: OperatorRole;
      pin?: string;
      clearPin?: boolean;
    },
  ) => Promise<void>;
  onDeleteEmployee: (id: string) => Promise<void>;
  onAddBranch: (name: string, address: string, passcode?: string) => Promise<void>;
  onUpdateBranch: (
    br: Branch,
    updates: { name?: string; address?: string; active?: boolean; passcode?: string },
  ) => Promise<void>;
  onDeleteBranch: (id: string) => Promise<void>;
  onAddCustomer: (params: {
    branchId: string;
    name: string;
    phone: string;
    reference: string;
    notes: string;
  }) => Promise<void>;
  onUpdateCustomer: (
    customer: CustomerRecord,
    updates: { name?: string; phone?: string; reference?: string; notes?: string },
  ) => Promise<void>;
  onDeleteCustomer: (id: string) => Promise<void>;
}

type DbTab = 'empleados' | 'clientes' | 'sucursales' | 'auditoria';

export function DatabaseView({
  employees,
  branches,
  customers,
  auditLogs = [],
  activeBranchId,
  businessSector = 'cafeteria',
  businessName = 'Cafe Bizu',
  onAddEmployee,
  onUpdateEmployee,
  onDeleteEmployee,
  onAddBranch,
  onUpdateBranch,
  onDeleteBranch,
  onAddCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
}: Props) {
  const sectorCfg = useMemo(() => getSectorConfig(businessSector), [businessSector]);
  const [tab, setTab] = useState<DbTab>('empleados');

  // Employees
  const [empName, setEmpName] = useState('');
  const [empRole, setEmpRole] = useState('Encargado');
  const [empAccessRole, setEmpAccessRole] = useState<OperatorRole>('encargado');
  const [empPin, setEmpPin] = useState('');
  const [empError, setEmpError] = useState<string | null>(null);
  const [empBusy, setEmpBusy] = useState(false);

  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);
  const [editEmpName, setEditEmpName] = useState('');
  const [editEmpRole, setEditEmpRole] = useState('');
  const [editEmpAccessRole, setEditEmpAccessRole] = useState<OperatorRole>('cajero');
  const [editEmpPin, setEditEmpPin] = useState('');

  // Audit filter
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState<AuditActionType | 'all'>('all');

  // Branches
  const [brName, setBrName] = useState('');
  const [brAddress, setBrAddress] = useState('');
  const [brPasscode, setBrPasscode] = useState('');
  const [brError, setBrError] = useState<string | null>(null);
  const [brBusy, setBrBusy] = useState(false);

  const [editingBrId, setEditingBrId] = useState<string | null>(null);
  const [editBrName, setEditBrName] = useState('');
  const [editBrAddress, setEditBrAddress] = useState('');
  const [editBrPasscode, setEditBrPasscode] = useState('');

  // Customers
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custRef, setCustRef] = useState('');
  const [custNotes, setCustNotes] = useState('');
  const [custBusy, setCustBusy] = useState(false);
  const [custSearch, setCustSearch] = useState('');

  const [editingCustId, setEditingCustId] = useState<string | null>(null);
  const [editCustName, setEditCustName] = useState('');
  const [editCustPhone, setEditCustPhone] = useState('');
  const [editCustRef, setEditCustRef] = useState('');
  const [editCustNotes, setEditCustNotes] = useState('');

  const filteredCustomers = useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    return customers.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.phone ?? '').toLowerCase().includes(q) ||
        (c.reference ?? '').toLowerCase().includes(q) ||
        (c.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [customers, custSearch]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditActionFilter !== 'all' && log.action !== auditActionFilter) return false;
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.authorizedBy.toLowerCase().includes(q) ||
        log.detail.toLowerCase().includes(q) ||
        log.date.includes(q)
      );
    });
  }, [auditLogs, auditSearch, auditActionFilter]);

  async function handleCreateEmployee(e: React.FormEvent) {
    e.preventDefault();
    setEmpError(null);
    if (!empName.trim()) return;
    const trimmedPin = empPin.trim();
    if (trimmedPin && (trimmedPin.length < 4 || trimmedPin.length > 8)) {
      setEmpError('El PIN debe tener entre 4 y 8 dígitos.');
      return;
    }
    setEmpBusy(true);
    try {
      await onAddEmployee(empName.trim(), empRole.trim(), {
        accessRole: empAccessRole,
        ...(trimmedPin ? { pin: trimmedPin } : {}),
      });
      setEmpName('');
      setEmpPin('');
    } catch (err) {
      setEmpError(err instanceof Error ? err.message : 'Error al crear empleado.');
    } finally {
      setEmpBusy(false);
    }
  }

  async function handleSaveEmp(emp: Employee) {
    setEmpError(null);
    if (!editEmpName.trim()) return;
    const trimmedPin = editEmpPin.trim();
    if (trimmedPin && (trimmedPin.length < 4 || trimmedPin.length > 8)) {
      setEmpError('El PIN debe tener entre 4 y 8 dígitos.');
      return;
    }
    try {
      await onUpdateEmployee(emp, {
        name: editEmpName.trim(),
        role: editEmpRole.trim(),
        accessRole: editEmpAccessRole,
        ...(trimmedPin ? { pin: trimmedPin } : {}),
      });
      setEditingEmpId(null);
      setEditEmpPin('');
    } catch (err) {
      setEmpError(err instanceof Error ? err.message : 'Error al actualizar empleado.');
    }
  }

  async function handleCreateBranch(e: React.FormEvent) {
    e.preventDefault();
    setBrError(null);
    if (!brName.trim()) return;
    const passErr = validateBranchPasscode(brPasscode);
    if (passErr) {
      setBrError(passErr);
      return;
    }
    setBrBusy(true);
    try {
      await onAddBranch(brName.trim(), brAddress.trim(), brPasscode.trim());
      setBrName('');
      setBrAddress('');
      setBrPasscode('');
    } finally {
      setBrBusy(false);
    }
  }

  async function handleSaveBr(br: Branch) {
    setBrError(null);
    if (!editBrName.trim()) return;
    if (editBrPasscode.trim()) {
      const passErr = validateBranchPasscode(editBrPasscode);
      if (passErr) {
        setBrError(passErr);
        return;
      }
    }
    await onUpdateBranch(br, {
      name: editBrName.trim(),
      address: editBrAddress.trim(),
      ...(editBrPasscode.trim() ? { passcode: editBrPasscode.trim() } : {}),
    });
    setEditingBrId(null);
    setEditBrPasscode('');
  }

  async function handleCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!custName.trim()) return;
    setCustBusy(true);
    try {
      await onAddCustomer({
        branchId: activeBranchId || 'all',
        name: custName.trim(),
        phone: custPhone.trim(),
        reference: custRef.trim(),
        notes: custNotes.trim(),
      });
      setCustName('');
      setCustPhone('');
      setCustRef('');
      setCustNotes('');
    } finally {
      setCustBusy(false);
    }
  }

  async function handleSaveCustomer(c: CustomerRecord) {
    if (!editCustName.trim()) return;
    await onUpdateCustomer(c, {
      name: editCustName.trim(),
      phone: editCustPhone.trim(),
      reference: editCustRef.trim(),
      notes: editCustNotes.trim(),
    });
    setEditingCustId(null);
  }

  return (
    <div className="space-y-5">
      {/* Navegación clara de 3 bases de datos */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] max-w-full">
          <button
            type="button"
            onClick={() => setTab('empleados')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'empleados'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Empleados y Roles ({employees.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('clientes')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'clientes'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            Cartera de Clientes ({customers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('sucursales')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'sucursales'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Sucursales ({branches.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('auditoria')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'auditoria'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Bitácora de Auditoría ({auditLogs.length})
          </button>
        </div>
      </div>

      {/* TAB 1: EMPLEADOS Y ROLES */}
      {tab === 'empleados' && (
        <section className="bizu-card rounded-2xl overflow-hidden flex flex-col">
          <div className="p-5 sm:p-6 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2.5 mb-1">
              <Users className="w-4 h-4 text-[var(--accent-primary)]" />
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Equipo y Roles · {businessName}
              </h2>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Personal disponible para asignar como responsables de Turno 1 y Turno 2 con rol operativo (Dueño, Encargado, Cajero, etc.).
            </p>

            <form onSubmit={handleCreateEmployee} className="mt-4 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  maxLength={LIMITS.NAME_MAX}
                  placeholder="Nombre completo del colaborador *"
                  className="bizu-input sm:col-span-3 px-3 py-2 text-sm rounded-lg"
                  required
                />
                <input
                  type="text"
                  list="bizu-employee-roles"
                  value={empRole}
                  onChange={(e) => setEmpRole(e.target.value)}
                  maxLength={LIMITS.ROLE_MAX}
                  placeholder="Puesto (ej. Barista, Cajero)"
                  className="bizu-input sm:col-span-3 px-3 py-2 text-sm rounded-lg"
                />
                <select
                  value={empAccessRole}
                  onChange={(e) => setEmpAccessRole(e.target.value as OperatorRole)}
                  aria-label="Nivel de permisos"
                  className="bizu-input sm:col-span-2 px-2.5 py-2 text-xs font-semibold rounded-lg"
                >
                  <option value="dueno">Dueño / Admin</option>
                  <option value="encargado">Encargado</option>
                  <option value="cajero">Cajero</option>
                </select>
                <div className="sm:col-span-2 flex items-center bizu-input rounded-lg overflow-hidden">
                  <span className="pl-2.5 text-[var(--text-muted)]">
                    <KeyRound className="w-3.5 h-3.5" />
                  </span>
                  <input
                    type="password"
                    inputMode="numeric"
                    value={empPin}
                    onChange={(e) => setEmpPin(e.target.value.slice(0, 8))}
                    placeholder="PIN (4-8)"
                    className="flex-1 min-w-0 bg-transparent px-2 py-2 text-sm text-[var(--text-primary)] outline-none"
                  />
                </div>
                <datalist id="bizu-employee-roles">
                  {EMPLOYEE_ROLE_PRESETS.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
                <button
                  type="submit"
                  disabled={empBusy}
                  className="bizu-btn-primary sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Añadir
                </button>
              </div>
              {empError && (
                <p role="alert" className="text-xs text-[var(--status-danger)]">
                  {empError}
                </p>
              )}
            </form>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {employees.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                Aún no hay empleados registrados. Agrega los nombres de tu equipo arriba.
              </div>
            ) : (
              employees.map((emp) => {
                const isEditing = editingEmpId === emp.id;
                const accessRole: OperatorRole = emp.accessRole ?? 'cajero';
                const hasPin = Boolean(emp.pinHash && emp.pinSalt);
                return (
                  <div
                    key={emp.id}
                    className="px-5 sm:px-6 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    {isEditing ? (
                      <div className="flex-1 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={editEmpName}
                          onChange={(e) => setEditEmpName(e.target.value)}
                          maxLength={LIMITS.NAME_MAX}
                          className="bizu-input flex-1 min-w-[130px] px-2.5 py-1.5 text-sm rounded-md"
                        />
                        <input
                          type="text"
                          list="bizu-employee-roles"
                          value={editEmpRole}
                          onChange={(e) => setEditEmpRole(e.target.value)}
                          maxLength={LIMITS.ROLE_MAX}
                          className="bizu-input w-36 px-2.5 py-1.5 text-sm rounded-md"
                        />
                        <select
                          value={editEmpAccessRole}
                          onChange={(e) => setEditEmpAccessRole(e.target.value as OperatorRole)}
                          className="bizu-input w-32 px-2 py-1.5 text-xs font-semibold rounded-md"
                        >
                          <option value="dueno">Dueño / Admin</option>
                          <option value="encargado">Encargado</option>
                          <option value="cajero">Cajero</option>
                        </select>
                        <input
                          type="password"
                          inputMode="numeric"
                          value={editEmpPin}
                          onChange={(e) => setEditEmpPin(e.target.value.slice(0, 8))}
                          placeholder={hasPin ? 'Nuevo PIN (opc.)' : 'Asignar PIN (4-8)'}
                          className="bizu-input w-36 px-2.5 py-1.5 text-xs rounded-md"
                        />
                        {hasPin && (
                          <button
                            type="button"
                            onClick={() => void onUpdateEmployee(emp, { clearPin: true })}
                            className="px-2 py-1 text-[11px] font-semibold text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] rounded cursor-pointer"
                          >
                            Quitar PIN
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleSaveEmp(emp)}
                          className="p-1.5 text-[var(--status-ok)] hover:bg-[var(--status-ok-bg)] rounded-md cursor-pointer"
                          aria-label="Guardar cambios"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEmpId(null);
                            setEditEmpPin('');
                            setEmpError(null);
                          }}
                          className="p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] rounded-md cursor-pointer"
                          aria-label="Cancelar edición"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p
                              className={`text-sm font-medium truncate ${
                                emp.active
                                  ? 'text-[var(--text-primary)]'
                                  : 'text-[var(--text-muted)] line-through'
                              }`}
                            >
                              {emp.name}
                            </p>
                            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--accent-secondary)]">
                              {OPERATOR_ROLE_LABELS[accessRole]}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] ${
                                hasPin ? 'text-[var(--status-ok)]' : 'text-[var(--text-muted)]'
                              }`}
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>{hasPin ? 'PIN activo' : 'Sin PIN'}</span>
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-muted)]">
                            {emp.role || 'Sin puesto'} · {emp.active ? 'Activo' : 'Inactivo'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void onUpdateEmployee(emp, { active: !emp.active })}
                            className="bizu-btn-secondary px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer"
                          >
                            {emp.active ? 'Desactivar' : 'Activar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEmpId(emp.id);
                              setEditEmpName(emp.name);
                              setEditEmpRole(emp.role);
                              setEditEmpAccessRole(emp.accessRole ?? 'cajero');
                              setEditEmpPin('');
                              setEmpError(null);
                            }}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--accent-primary)] rounded-md cursor-pointer"
                            aria-label={`Editar a ${emp.name}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteEmployee(emp.id)}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] rounded-md cursor-pointer"
                            aria-label={`Eliminar a ${emp.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* TAB 2: CARTERA DE CLIENTES */}
      {tab === 'clientes' && (
        <section className="bizu-card rounded-2xl overflow-hidden flex flex-col">
          <div className="p-5 sm:p-6 border-b border-[var(--border-subtle)] space-y-4">
            <div>
              <div className="flex items-center gap-2.5 mb-1">
                <UserCheck className="w-4 h-4 text-[var(--accent-primary)]" />
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Cartera de Clientes ({sectorCfg.name})
                </h2>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Vincula clientes en tus cuentas del Punto de Venta para llevar historial de visitas, gasto acumulado y referencias de servicio.
              </p>
            </div>

            <form onSubmit={handleCreateCustomer} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={custName}
                onChange={(e) => setCustName(e.target.value)}
                maxLength={LIMITS.NAME_MAX}
                placeholder="Nombre del cliente *"
                className="bizu-input sm:col-span-3 px-3 py-2 text-sm rounded-lg"
                required
              />
              <input
                type="text"
                value={custPhone}
                onChange={(e) => setCustPhone(e.target.value)}
                maxLength={LIMITS.PHONE_MAX}
                placeholder="Teléfono / WhatsApp"
                className="bizu-input sm:col-span-2 px-3 py-2 text-sm rounded-lg"
              />
              <input
                type="text"
                value={custRef}
                onChange={(e) => setCustRef(e.target.value)}
                maxLength={LIMITS.ACCOUNT_NAME_MAX}
                placeholder={sectorCfg.customerRefLabel}
                className="bizu-input sm:col-span-3 px-3 py-2 text-sm rounded-lg"
              />
              <input
                type="text"
                value={custNotes}
                onChange={(e) => setCustNotes(e.target.value)}
                maxLength={LIMITS.CUSTOMER_NOTES_MAX}
                placeholder="Notas / preferencias"
                className="bizu-input sm:col-span-2 px-3 py-2 text-sm rounded-lg"
              />
              <button
                type="submit"
                disabled={custBusy}
                className="bizu-btn-primary sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Guardar
              </button>
            </form>

            {customers.length > 0 && (
              <div className="relative max-w-sm">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={custSearch}
                  onChange={(e) => setCustSearch(e.target.value)}
                  placeholder="Buscar por nombre, teléfono o referencia..."
                  className="bizu-input w-full pl-9 pr-3 py-1.5 text-xs rounded-lg"
                />
              </div>
            )}
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {filteredCustomers.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                {customers.length === 0
                  ? 'Aún no tienes clientes registrados. Registra tus clientes frecuentes para seleccionarlos al cobrar.'
                  : 'No se encontraron clientes con esa búsqueda.'}
              </div>
            ) : (
              filteredCustomers.map((c) => {
                const isEditing = editingCustId === c.id;
                return (
                  <div
                    key={c.id}
                    className="px-5 sm:px-6 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    {isEditing ? (
                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          value={editCustName}
                          onChange={(e) => setEditCustName(e.target.value)}
                          maxLength={LIMITS.NAME_MAX}
                          placeholder="Nombre"
                          className="bizu-input sm:col-span-3 px-2.5 py-1.5 text-xs rounded-md"
                        />
                        <input
                          type="text"
                          value={editCustPhone}
                          onChange={(e) => setEditCustPhone(e.target.value)}
                          maxLength={LIMITS.PHONE_MAX}
                          placeholder="Teléfono"
                          className="bizu-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-md"
                        />
                        <input
                          type="text"
                          value={editCustRef}
                          onChange={(e) => setEditCustRef(e.target.value)}
                          maxLength={LIMITS.ACCOUNT_NAME_MAX}
                          placeholder={sectorCfg.customerRefLabel}
                          className="bizu-input sm:col-span-3 px-2.5 py-1.5 text-xs rounded-md"
                        />
                        <input
                          type="text"
                          value={editCustNotes}
                          onChange={(e) => setEditCustNotes(e.target.value)}
                          maxLength={LIMITS.CUSTOMER_NOTES_MAX}
                          placeholder="Notas"
                          className="bizu-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-md"
                        />
                        <div className="sm:col-span-2 flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => void handleSaveCustomer(c)}
                            className="p-1.5 text-[var(--status-ok)] hover:bg-[var(--status-ok-bg)] rounded-md cursor-pointer"
                            aria-label="Guardar cliente"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCustId(null)}
                            className="p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] rounded-md cursor-pointer"
                            aria-label="Cancelar"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                            <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                              {c.name}
                            </span>
                            {c.reference && (
                              <span className="text-[11px] font-mono-num text-[var(--accent-primary)]">
                                {c.reference}
                              </span>
                            )}
                            {c.phone && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                                <Phone className="w-3 h-3" />
                                {c.phone}
                              </span>
                            )}
                          </div>
                          {c.notes && (
                            <p className="text-xs text-[var(--text-muted)] truncate">{c.notes}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-xs font-mono-num font-bold text-[var(--text-primary)]">
                              {formatCurrency(c.totalSpent || 0)}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)]">
                              {c.visitsCount || 0} {c.visitsCount === 1 ? 'visita' : 'visitas'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCustId(c.id);
                                setEditCustName(c.name);
                                setEditCustPhone(c.phone || '');
                                setEditCustRef(c.reference || '');
                                setEditCustNotes(c.notes || '');
                              }}
                              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--accent-primary)] rounded-md cursor-pointer"
                              aria-label={`Editar cliente ${c.name}`}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteCustomer(c.id)}
                              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] rounded-md cursor-pointer"
                              aria-label={`Eliminar cliente ${c.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* TAB 3: SUCURSALES */}
      {tab === 'sucursales' && (
        <section className="bizu-card rounded-2xl overflow-hidden flex flex-col">
          <div className="p-5 sm:p-6 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2.5 mb-1">
              <Building2 className="w-4 h-4 text-[var(--accent-secondary)]" />
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Sucursales de {businessName}
              </h2>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Sucursales habilitadas para abrir jornadas de corte de caja diario con acceso protegido por contraseña.
            </p>

            <form onSubmit={handleCreateBranch} className="mt-4 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  value={brName}
                  onChange={(e) => setBrName(e.target.value)}
                  maxLength={LIMITS.NAME_MAX}
                  placeholder="Nombre de sucursal (ej. Matriz)"
                  className="bizu-input sm:col-span-4 px-3 py-2 text-sm rounded-lg"
                  required
                />
                <input
                  type="text"
                  value={brAddress}
                  onChange={(e) => setBrAddress(e.target.value)}
                  maxLength={LIMITS.ADDRESS_MAX}
                  placeholder="Dirección (opcional)"
                  className="bizu-input sm:col-span-3 px-3 py-2 text-sm rounded-lg"
                />
                <div className="sm:col-span-3 flex items-center bizu-input rounded-lg overflow-hidden focus-within:border-[var(--accent-primary)]">
                  <span className="pl-2.5 text-[var(--text-muted)]">
                    <KeyRound className="w-3.5 h-3.5" />
                  </span>
                  <input
                    type="password"
                    value={brPasscode}
                    onChange={(e) => setBrPasscode(e.target.value)}
                    placeholder="Contraseña (mín. 4)"
                    className="flex-1 min-w-0 bg-transparent px-2 py-2 text-sm text-[var(--text-primary)] outline-none"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={brBusy}
                  className="bizu-btn-primary sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Añadir
                </button>
              </div>
              {brError && (
                <p role="alert" className="text-xs text-[var(--status-danger)]">
                  {brError}
                </p>
              )}
            </form>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {branches.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                Aún no hay sucursales registradas. Registra al menos una sucursal arriba.
              </div>
            ) : (
              branches.map((br) => {
                const isEditing = editingBrId === br.id;
                const hasPasscode = Boolean(br.passcodeHash && br.passcodeSalt);
                return (
                  <div
                    key={br.id}
                    className="px-5 sm:px-6 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    {isEditing ? (
                      <div className="flex-1 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={editBrName}
                          onChange={(e) => setEditBrName(e.target.value)}
                          maxLength={LIMITS.NAME_MAX}
                          placeholder="Nombre"
                          className="bizu-input flex-1 min-w-[130px] px-2.5 py-1.5 text-sm rounded-md"
                        />
                        <input
                          type="text"
                          value={editBrAddress}
                          onChange={(e) => setEditBrAddress(e.target.value)}
                          maxLength={LIMITS.ADDRESS_MAX}
                          placeholder="Dirección"
                          className="bizu-input flex-1 min-w-[130px] px-2.5 py-1.5 text-sm rounded-md"
                        />
                        <input
                          type="password"
                          value={editBrPasscode}
                          onChange={(e) => setEditBrPasscode(e.target.value)}
                          placeholder="Nueva clave (opcional)"
                          className="bizu-input w-40 px-2.5 py-1.5 text-sm rounded-md"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveBr(br)}
                          className="p-1.5 text-[var(--status-ok)] hover:bg-[var(--status-ok-bg)] rounded-md cursor-pointer"
                          aria-label="Guardar sucursal"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBrId(null);
                            setEditBrPasscode('');
                            setBrError(null);
                          }}
                          className="p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] rounded-md cursor-pointer"
                          aria-label="Cancelar"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p
                              className={`text-sm font-medium truncate ${
                                br.active
                                  ? 'text-[var(--text-primary)]'
                                  : 'text-[var(--text-muted)] line-through'
                              }`}
                            >
                              {br.name}
                            </p>
                            <span
                              title={hasPasscode ? 'Protegida con contraseña' : 'Sin contraseña asignada'}
                              className={`inline-flex items-center gap-1 text-[11px] shrink-0 ${
                                hasPasscode ? 'text-[var(--status-ok)]' : 'text-[var(--status-warn)]'
                              }`}
                            >
                              <Lock className="w-3 h-3" />
                              <span>{hasPasscode ? 'Con clave' : 'Sin clave'}</span>
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-muted)] truncate">
                            {br.address || 'Sin dirección'} · {br.active ? 'Activa' : 'Inactiva'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void onUpdateBranch(br, { active: !br.active })}
                            className="bizu-btn-secondary px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer"
                          >
                            {br.active ? 'Desactivar' : 'Activar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBrId(br.id);
                              setEditBrName(br.name);
                              setEditBrAddress(br.address);
                              setEditBrPasscode('');
                              setBrError(null);
                            }}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--accent-primary)] rounded-md cursor-pointer"
                            aria-label={`Editar sucursal ${br.name}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteBranch(br.id)}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)] rounded-md cursor-pointer"
                            aria-label={`Eliminar sucursal ${br.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* TAB 4: BITÁCORA DE AUDITORÍA */}
      {tab === 'auditoria' && (
        <section className="bizu-card rounded-2xl overflow-hidden flex flex-col">
          <div className="p-5 sm:p-6 border-b border-[var(--border-subtle)] space-y-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)]" />
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Bitácora de Auditoría Inmutable
              </h2>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Registro automático de acciones sensibles: reaperturas, descuentos, eliminaciones, cierres, abonos, ajustes de stock y autorizaciones por PIN.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Buscar por operador, autorizador, detalle o fecha..."
                  className="bizu-input w-full pl-9 pr-3 py-1.5 text-xs rounded-lg"
                />
              </div>
              <select
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value as AuditActionType | 'all')}
                className="bizu-input px-3 py-1.5 text-xs rounded-lg"
              >
                <option value="all">Todas las acciones ({auditLogs.length})</option>
                {(Object.keys(AUDIT_ACTION_LABELS) as AuditActionType[]).map((key) => (
                  <option key={key} value={key}>
                    {AUDIT_ACTION_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="divide-y divide-[var(--border-subtle)] max-h-[540px] overflow-y-auto">
            {filteredAuditLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                No hay eventos registrados en la bitácora con este filtro.
              </div>
            ) : (
              filteredAuditLogs.map((log) => (
                <div
                  key={log.id}
                  className="px-5 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-[var(--bg-hover)]"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary-border)]">
                        {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                      </span>
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {log.actorName}
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)]">
                        ({OPERATOR_ROLE_LABELS[log.actorRole] ?? log.actorRole})
                      </span>
                      {log.authorizedBy && (
                        <span className="text-[10px] font-semibold text-[var(--status-ok)]">
                          · Autorizó PIN: {log.authorizedBy}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">{log.detail}</p>
                  </div>
                  <div className="text-right shrink-0">
                    {log.amount > 0 && (
                      <div className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                        {formatCurrency(log.amount)}
                      </div>
                    )}
                    <div className="text-[10px] font-mono-num text-[var(--text-muted)]">
                      {formatDateShortEs(log.date)} · {log.time}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
