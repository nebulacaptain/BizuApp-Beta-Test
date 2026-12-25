import React, { useMemo, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  Users,
} from 'lucide-react';
import { OPERATOR_ROLE_LABELS, type Employee, type OperatorRole } from '../types/bizu';
import { verifyBranchPasscode } from '../utils/crypto';
import {
  DEFAULT_CAJERO_PERMISSIONS,
  DEFAULT_ENCARGADO_PERMISSIONS,
  HOME_PERMISSION_CATALOG,
  buildAllPermissions,
  getEmployeeCustomRole,
  getEmployeeEffectiveRolePermissions,
  getEmployeeRoleDisplayName,
  type ActiveOperatorSession,
  type CustomRoleDef,
  type HomePermissionKey,
  type ModulePermissionsMap,
  type SecuritySettingsRecord,
} from '../utils/securityPermissions';

interface SecuritySettingsPanelProps {
  activeSession: ActiveOperatorSession;
  ownerDisplayName: string;
  employees: Employee[];
  securitySettings: SecuritySettingsRecord;
  onSaveSecuritySettings: (
    next: SecuritySettingsRecord,
    options?: { newOwnerPasscode?: string; clearOwnerPasscode?: boolean },
  ) => Promise<void>;
  onCreateEmployee?: (
    name: string,
    role: string,
    options?: { accessRole?: OperatorRole; pin?: string },
  ) => Promise<void>;
  onUpdateEmployee?: (
    employee: Employee,
    updates: { accessRole?: OperatorRole; pin?: string; clearPin?: boolean },
  ) => Promise<void>;
  onRequestOwnerSwitch: () => void;
}

const PERMISSION_GROUPS: Array<
  'Operación y Venta' | 'Control de Caja y Reportes' | 'Administración' | 'Caja y Sistema'
> = [
  'Operación y Venta',
  'Control de Caja y Reportes',
  'Administración',
  'Caja y Sistema',
];

export function SecuritySettingsPanel({
  activeSession,
  ownerDisplayName,
  employees,
  securitySettings,
  onSaveSecuritySettings,
  onCreateEmployee,
  onUpdateEmployee,
  onRequestOwnerSwitch,
}: SecuritySettingsPanelProps) {
  const activeEmployees = useMemo(() => employees.filter((e) => e.active), [employees]);
  const hasOwnerPassword = Boolean(
    securitySettings.ownerPasscodeSalt && securitySettings.ownerPasscodeHash,
  );

  // Owner master password state
  const [ownerCurrentPass, setOwnerCurrentPass] = useState('');
  const [ownerPass, setOwnerPass] = useState('');
  const [ownerPassConfirm, setOwnerPassConfirm] = useState('');
  const [showOwnerPass, setShowOwnerPass] = useState(false);
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [ownerMsg, setOwnerMsg] = useState<string | null>(null);
  const [ownerErr, setOwnerErr] = useState<string | null>(null);

  // Quick add employee form state
  const [newEmpName, setNewEmpName] = useState('');
  const [newEmpRoleKey, setNewEmpRoleKey] = useState<string>('cajero');
  const [newEmpPass, setNewEmpPass] = useState('');
  const [addingEmp, setAddingEmp] = useState(false);
  const [empMsg, setEmpMsg] = useState<string | null>(null);
  const [empErr, setEmpErr] = useState<string | null>(null);

  // Custom Roles creator state
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRoleBase, setNewRoleBase] = useState<'cajero' | 'encargado'>('cajero');
  const [roleActionBusy, setRoleActionBusy] = useState(false);
  const [roleMsg, setRoleMsg] = useState<string | null>(null);
  const [roleErr, setRoleErr] = useState<string | null>(null);

  // Inline password edit / clear for existing employee
  const [editingPassEmpId, setEditingPassEmpId] = useState<string | null>(null);
  const [editingPassMode, setEditingPassMode] = useState<'change' | 'clear'>('change');
  const [editEmpCurrentPass, setEditEmpCurrentPass] = useState('');
  const [editEmpPassValue, setEditEmpPassValue] = useState('');
  const [editEmpPassConfirm, setEditEmpPassConfirm] = useState('');
  const [showEditEmpPass, setShowEditEmpPass] = useState(false);
  const [savingEmpId, setSavingEmpId] = useState<string | null>(null);

  // Permissions editor state (selectedRoleKey can be 'cajero' | 'encargado' | customRole.id)
  const [permMode, setPermMode] = useState<'role' | 'employee'>('role');
  const [selectedRoleKey, setSelectedRoleKey] = useState<string>('cajero');
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [savingPerms, setSavingPerms] = useState(false);
  const [permsFeedback, setPermsFeedback] = useState<string | null>(null);

  const nonOwnerEmployees = useMemo(
    () => activeEmployees.filter((e) => (e.accessRole ?? 'cajero') !== 'dueno'),
    [activeEmployees],
  );

  const resolvedSelectedEmpId =
    selectedEmpId && nonOwnerEmployees.some((e) => e.id === selectedEmpId)
      ? selectedEmpId
      : nonOwnerEmployees[0]?.id ?? '';

  const selectedEmployeeObj = nonOwnerEmployees.find((e) => e.id === resolvedSelectedEmpId) ?? null;

  // Guard: ONLY Owner / Dueño can view or edit Security settings
  if (activeSession.role !== 'dueno') {
    return (
      <section className="bizu-card rounded-2xl p-6 sm:p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6 text-[var(--accent-primary)]" />
        </div>
        <div className="space-y-1 max-w-md mx-auto">
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            Sección exclusiva del Dueño / Administrador
          </h2>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            Actualmente estás operando como <strong>{activeSession.name}</strong> (
            {OPERATOR_ROLE_LABELS[activeSession.role]}). Inicia sesión como Dueño para administrar
            contraseñas y los permisos de los cuadros de la pantalla de inicio.
          </p>
        </div>
        <button
          type="button"
          onClick={onRequestOwnerSwitch}
          className="bizu-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
        >
          <KeyRound className="w-4 h-4" />
          <span>Desbloquear como Dueño</span>
        </button>
      </section>
    );
  }

  async function handleSaveOwnerPassword(e: React.FormEvent) {
    e.preventDefault();
    setOwnerErr(null);
    setOwnerMsg(null);
    const currentTrimmed = ownerCurrentPass.trim();
    const trimmed = ownerPass.trim();
    if (hasOwnerPassword) {
      if (!currentTrimmed) {
        setOwnerErr('Ingresa tu contraseña actual del Dueño para confirmar el cambio.');
        return;
      }
      const validCurrent = await verifyBranchPasscode(
        currentTrimmed,
        securitySettings.ownerPasscodeSalt!,
        securitySettings.ownerPasscodeHash!,
      );
      if (!validCurrent) {
        setOwnerErr('La contraseña actual del Dueño es incorrecta.');
        return;
      }
      if (currentTrimmed === trimmed) {
        setOwnerErr('La nueva contraseña debe ser distinta a la actual.');
        return;
      }
    }
    if (trimmed.length < 4 || trimmed.length > 32) {
      setOwnerErr('La contraseña del dueño debe tener entre 4 y 32 caracteres.');
      return;
    }
    if (trimmed !== ownerPassConfirm.trim()) {
      setOwnerErr('Las contraseñas nuevas no coinciden.');
      return;
    }
    setOwnerBusy(true);
    try {
      await onSaveSecuritySettings(securitySettings, { newOwnerPasscode: trimmed });
      setOwnerCurrentPass('');
      setOwnerPass('');
      setOwnerPassConfirm('');
      setOwnerMsg('Contraseña maestra del Dueño actualizada y cifrada correctamente.');
    } catch (err) {
      setOwnerErr(err instanceof Error ? err.message : 'No se pudo guardar la contraseña.');
    } finally {
      setOwnerBusy(false);
    }
  }

  async function handleClearOwnerPassword() {
    setOwnerErr(null);
    setOwnerMsg(null);
    if (hasOwnerPassword) {
      const currentTrimmed = ownerCurrentPass.trim();
      if (!currentTrimmed) {
        setOwnerErr('Escribe tu contraseña actual del Dueño antes de poder eliminarla.');
        return;
      }
      const validCurrent = await verifyBranchPasscode(
        currentTrimmed,
        securitySettings.ownerPasscodeSalt!,
        securitySettings.ownerPasscodeHash!,
      );
      if (!validCurrent) {
        setOwnerErr('La contraseña actual del Dueño es incorrecta.');
        return;
      }
    }
    setOwnerBusy(true);
    try {
      await onSaveSecuritySettings(securitySettings, { clearOwnerPasscode: true });
      setOwnerCurrentPass('');
      setOwnerPass('');
      setOwnerPassConfirm('');
      setOwnerMsg('Contraseña maestra del Dueño eliminada.');
    } catch (err) {
      setOwnerErr(err instanceof Error ? err.message : 'No se pudo eliminar la contraseña.');
    } finally {
      setOwnerBusy(false);
    }
  }

  async function handleToggleRequireUserOnUnlock() {
    setOwnerErr(null);
    try {
      await onSaveSecuritySettings({
        ...securitySettings,
        requireUserSelectOnUnlock: !securitySettings.requireUserSelectOnUnlock,
      });
    } catch (err) {
      setOwnerErr(err instanceof Error ? err.message : 'No se pudo actualizar la preferencia.');
    }
  }

  async function handleCreateCustomRole(e: React.FormEvent) {
    e.preventDefault();
    setRoleErr(null);
    setRoleMsg(null);
    const cleanName = newRoleName.trim().slice(0, 48);
    if (cleanName.length < 2) {
      setRoleErr('Escribe un nombre de rol (ej. Barista, Cocinero, Mesero, Contador).');
      return;
    }
    if (
      securitySettings.customRoles.some(
        (r) => r.name.toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      setRoleErr('Ya existe un rol personalizado con ese nombre.');
      return;
    }
    if (securitySettings.customRoles.length >= 16) {
      setRoleErr('Puedes crear hasta 16 roles personalizados.');
      return;
    }
    const id = `role_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const basePerms =
      newRoleBase === 'encargado'
        ? { ...securitySettings.rolePermissions.encargado }
        : { ...securitySettings.rolePermissions.cajero };
    const newRole: CustomRoleDef = {
      id,
      name: cleanName,
      description: newRoleDesc.trim().slice(0, 120),
      baseLevel: newRoleBase,
      permissions: basePerms,
    };
    setRoleActionBusy(true);
    try {
      await onSaveSecuritySettings({
        ...securitySettings,
        customRoles: [...securitySettings.customRoles, newRole],
      });
      setNewRoleName('');
      setNewRoleDesc('');
      setSelectedRoleKey(id);
      setPermMode('role');
      setRoleMsg(`Rol "${cleanName}" creado. Ya puedes asignarlo y elegir sus cuadros abajo.`);
    } catch (err) {
      setRoleErr(err instanceof Error ? err.message : 'No se pudo crear el rol.');
    } finally {
      setRoleActionBusy(false);
    }
  }

  async function handleDeleteCustomRole(roleToDelete: CustomRoleDef) {
    setRoleErr(null);
    setRoleMsg(null);
    setRoleActionBusy(true);
    try {
      const nextEmployeePermissions = { ...securitySettings.employeePermissions };
      for (const [empId, entry] of Object.entries(nextEmployeePermissions)) {
        if (entry.customRoleId === roleToDelete.id) {
          nextEmployeePermissions[empId] = {
            useCustom: entry.useCustom,
            modules: entry.modules,
          };
        }
      }
      await onSaveSecuritySettings({
        ...securitySettings,
        customRoles: securitySettings.customRoles.filter((r) => r.id !== roleToDelete.id),
        employeePermissions: nextEmployeePermissions,
      });
      if (selectedRoleKey === roleToDelete.id) {
        setSelectedRoleKey('cajero');
      }
      setRoleMsg(`Rol "${roleToDelete.name}" eliminado.`);
    } catch (err) {
      setRoleErr(err instanceof Error ? err.message : 'No se pudo eliminar el rol.');
    } finally {
      setRoleActionBusy(false);
    }
  }

  async function handleAddEmployee(e: React.FormEvent) {
    e.preventDefault();
    if (!onCreateEmployee) return;
    setEmpErr(null);
    setEmpMsg(null);
    const cleanName = newEmpName.trim();
    if (!cleanName) {
      setEmpErr('Escribe el nombre del empleado.');
      return;
    }
    const rawPass = newEmpPass.trim();
    if (rawPass && (rawPass.length < 4 || rawPass.length > 32)) {
      setEmpErr('La contraseña debe tener entre 4 y 32 caracteres.');
      return;
    }
    const matchedCustom = securitySettings.customRoles.find((r) => r.id === newEmpRoleKey);
    const resolvedAccessRole: OperatorRole = matchedCustom
      ? matchedCustom.baseLevel
      : (newEmpRoleKey as OperatorRole);
    const resolvedRoleLabel = matchedCustom
      ? matchedCustom.name
      : OPERATOR_ROLE_LABELS[resolvedAccessRole];

    setAddingEmp(true);
    try {
      await onCreateEmployee(cleanName, resolvedRoleLabel, {
        accessRole: resolvedAccessRole,
        pin: rawPass || undefined,
      });
      setNewEmpName('');
      setNewEmpPass('');
      setEmpMsg(
        matchedCustom
          ? `Empleado "${cleanName}" agregado con puesto "${matchedCustom.name}". Asigna el rol personalizado en su selector si deseas vincular sus permisos específicos.`
          : `Empleado "${cleanName}" agregado correctamente.`
      );
    } catch (err) {
      setEmpErr(err instanceof Error ? err.message : 'No se pudo crear el empleado.');
    } finally {
      setAddingEmp(false);
    }
  }

  async function handleUpdateEmpRoleSelection(emp: Employee, nextRoleKey: string) {
    if (!onUpdateEmployee) return;
    setEmpErr(null);
    setEmpMsg(null);
    setSavingEmpId(emp.id);
    try {
      const matchedCustom = securitySettings.customRoles.find((r) => r.id === nextRoleKey);
      const existingEntry = securitySettings.employeePermissions[emp.id];

      if (matchedCustom) {
        await onUpdateEmployee(emp, { accessRole: matchedCustom.baseLevel });
        await onSaveSecuritySettings({
          ...securitySettings,
          employeePermissions: {
            ...securitySettings.employeePermissions,
            [emp.id]: {
              useCustom: existingEntry?.useCustom ?? false,
              customRoleId: matchedCustom.id,
              modules: existingEntry?.modules ?? { ...matchedCustom.permissions },
            },
          },
        });
        setEmpMsg(`Rol de ${emp.name} actualizado a "${matchedCustom.name}".`);
      } else {
        const nextAccessRole = nextRoleKey as OperatorRole;
        await onUpdateEmployee(emp, { accessRole: nextAccessRole });
        if (existingEntry?.customRoleId) {
          await onSaveSecuritySettings({
            ...securitySettings,
            employeePermissions: {
              ...securitySettings.employeePermissions,
              [emp.id]: {
                useCustom: existingEntry.useCustom,
                modules: existingEntry.modules,
              },
            },
          });
        }
        setEmpMsg(`Rol de ${emp.name} actualizado a ${OPERATOR_ROLE_LABELS[nextAccessRole]}.`);
      }
    } catch (err) {
      setEmpErr(err instanceof Error ? err.message : 'No se pudo actualizar el rol.');
    } finally {
      setSavingEmpId(null);
    }
  }

  async function verifyEmployeeOrOwnerCurrentPass(emp: Employee, candidate: string): Promise<boolean> {
    if (!candidate) return false;
    if (emp.pinSalt && emp.pinHash) {
      const matchesEmp = await verifyBranchPasscode(candidate, emp.pinSalt, emp.pinHash);
      if (matchesEmp) return true;
    }
    if (securitySettings.ownerPasscodeSalt && securitySettings.ownerPasscodeHash) {
      const matchesOwner = await verifyBranchPasscode(
        candidate,
        securitySettings.ownerPasscodeSalt,
        securitySettings.ownerPasscodeHash,
      );
      if (matchesOwner) return true;
    }
    return false;
  }

  async function handleSaveEmpPass(emp: Employee) {
    if (!onUpdateEmployee) return;
    setEmpErr(null);
    setEmpMsg(null);
    const empHasExistingPass = Boolean(emp.pinSalt && emp.pinHash);
    const currentCandidate = editEmpCurrentPass.trim();
    const raw = editEmpPassValue.trim();

    if (empHasExistingPass) {
      if (!currentCandidate) {
        setEmpErr(
          hasOwnerPassword
            ? `Ingresa la contraseña actual de ${emp.name} (o la clave del Dueño) para confirmar.`
            : `Ingresa la contraseña actual de ${emp.name} para poder cambiarla.`,
        );
        return;
      }
      const valid = await verifyEmployeeOrOwnerCurrentPass(emp, currentCandidate);
      if (!valid) {
        setEmpErr('La contraseña actual es incorrecta.');
        return;
      }
    }

    if (raw.length < 4 || raw.length > 32) {
      setEmpErr('La nueva contraseña debe tener entre 4 y 32 caracteres.');
      return;
    }
    if (raw !== editEmpPassConfirm.trim()) {
      setEmpErr('La confirmación de la nueva contraseña no coincide.');
      return;
    }
    setSavingEmpId(emp.id);
    try {
      await onUpdateEmployee(emp, { pin: raw });
      setEditingPassEmpId(null);
      setEditEmpCurrentPass('');
      setEditEmpPassValue('');
      setEditEmpPassConfirm('');
      setEmpMsg(`Contraseña actualizada para ${emp.name}.`);
    } catch (err) {
      setEmpErr(err instanceof Error ? err.message : 'No se pudo actualizar la contraseña.');
    } finally {
      setSavingEmpId(null);
    }
  }

  async function handleClearEmpPass(emp: Employee) {
    if (!onUpdateEmployee) return;
    setEmpErr(null);
    setEmpMsg(null);
    const currentCandidate = editEmpCurrentPass.trim();
    if (!currentCandidate) {
      setEmpErr(
        hasOwnerPassword
          ? `Confirma la contraseña actual de ${emp.name} (o la clave del Dueño) para quitarla.`
          : `Confirma la contraseña actual de ${emp.name} para quitarla.`,
      );
      return;
    }
    const valid = await verifyEmployeeOrOwnerCurrentPass(emp, currentCandidate);
    if (!valid) {
      setEmpErr('La contraseña actual es incorrecta.');
      return;
    }
    setSavingEmpId(emp.id);
    try {
      await onUpdateEmployee(emp, { clearPin: true });
      setEditingPassEmpId(null);
      setEditEmpCurrentPass('');
      setEditEmpPassValue('');
      setEditEmpPassConfirm('');
      setEmpMsg(`Se quitó la contraseña de ${emp.name}.`);
    } catch (err) {
      setEmpErr(err instanceof Error ? err.message : 'No se pudo quitar la contraseña.');
    } finally {
      setSavingEmpId(null);
    }
  }

  async function persistNextSecurity(next: SecuritySettingsRecord, msg: string) {
    setSavingPerms(true);
    setPermsFeedback(null);
    try {
      await onSaveSecuritySettings(next);
      setPermsFeedback(msg);
    } catch (err) {
      setPermsFeedback(err instanceof Error ? err.message : 'No se pudieron guardar los permisos.');
    } finally {
      setSavingPerms(false);
    }
  }

  const selectedCustomRole = useMemo(
    () => securitySettings.customRoles.find((r) => r.id === selectedRoleKey) ?? null,
    [securitySettings.customRoles, selectedRoleKey]
  );

  function handleToggleRoleModule(key: HomePermissionKey) {
    if (selectedCustomRole) {
      const next: SecuritySettingsRecord = {
        ...securitySettings,
        customRoles: securitySettings.customRoles.map((r) =>
          r.id === selectedCustomRole.id
            ? {
                ...r,
                permissions: {
                  ...r.permissions,
                  [key]: !r.permissions[key],
                },
              }
            : r
        ),
      };
      void persistNextSecurity(next, `Permiso actualizado para el rol "${selectedCustomRole.name}".`);
      return;
    }
    const builtinKey: 'encargado' | 'cajero' =
      selectedRoleKey === 'encargado' ? 'encargado' : 'cajero';
    const current = securitySettings.rolePermissions[builtinKey];
    const next: SecuritySettingsRecord = {
      ...securitySettings,
      rolePermissions: {
        ...securitySettings.rolePermissions,
        [builtinKey]: {
          ...current,
          [key]: !current[key],
        },
      },
    };
    void persistNextSecurity(next, 'Permisos del rol guardados y sincronizados.');
  }

  function handleApplyRolePreset(modules: ModulePermissionsMap, label: string) {
    if (selectedCustomRole) {
      const next: SecuritySettingsRecord = {
        ...securitySettings,
        customRoles: securitySettings.customRoles.map((r) =>
          r.id === selectedCustomRole.id ? { ...r, permissions: { ...modules } } : r
        ),
      };
      void persistNextSecurity(
        next,
        `Plantilla "${label}" aplicada al rol "${selectedCustomRole.name}".`
      );
      return;
    }
    const builtinKey: 'encargado' | 'cajero' =
      selectedRoleKey === 'encargado' ? 'encargado' : 'cajero';
    const next: SecuritySettingsRecord = {
      ...securitySettings,
      rolePermissions: {
        ...securitySettings.rolePermissions,
        [builtinKey]: { ...modules },
      },
    };
    void persistNextSecurity(next, `Plantilla "${label}" aplicada al rol.`);
  }

  function getEmployeeEntry(emp: Employee) {
    const existing = securitySettings.employeePermissions[emp.id];
    const baseModules = getEmployeeEffectiveRolePermissions(emp, securitySettings);
    return {
      useCustom: existing?.useCustom ?? false,
      customRoleId: existing?.customRoleId,
      modules: existing?.modules ? { ...baseModules, ...existing.modules } : { ...baseModules },
    };
  }

  function handleToggleEmployeeUseCustom(emp: Employee) {
    const current = getEmployeeEntry(emp);
    const nextUseCustom = !current.useCustom;
    const next: SecuritySettingsRecord = {
      ...securitySettings,
      employeePermissions: {
        ...securitySettings.employeePermissions,
        [emp.id]: {
          useCustom: nextUseCustom,
          ...(current.customRoleId ? { customRoleId: current.customRoleId } : {}),
          modules: current.modules,
        },
      },
    };
    void persistNextSecurity(
      next,
      nextUseCustom
        ? `Permisos personalizados activados para ${emp.name}.`
        : `${emp.name} ahora usa los permisos generales de su rol.`,
    );
  }

  function handleToggleEmployeeModule(emp: Employee, key: HomePermissionKey) {
    const current = getEmployeeEntry(emp);
    const next: SecuritySettingsRecord = {
      ...securitySettings,
      employeePermissions: {
        ...securitySettings.employeePermissions,
        [emp.id]: {
          useCustom: true,
          ...(current.customRoleId ? { customRoleId: current.customRoleId } : {}),
          modules: {
            ...current.modules,
            [key]: !current.modules[key],
          },
        },
      },
    };
    void persistNextSecurity(next, `Permiso actualizado para ${emp.name}.`);
  }

  function handleApplyEmployeePreset(emp: Employee, modules: ModulePermissionsMap, label: string) {
    const current = getEmployeeEntry(emp);
    const next: SecuritySettingsRecord = {
      ...securitySettings,
      employeePermissions: {
        ...securitySettings.employeePermissions,
        [emp.id]: {
          useCustom: true,
          ...(current.customRoleId ? { customRoleId: current.customRoleId } : {}),
          modules: { ...modules },
        },
      },
    };
    void persistNextSecurity(next, `Plantilla "${label}" aplicada a ${emp.name}.`);
  }

  const activePermissionMap: ModulePermissionsMap | null =
    permMode === 'role'
      ? selectedCustomRole
        ? selectedCustomRole.permissions
        : securitySettings.rolePermissions[selectedRoleKey === 'encargado' ? 'encargado' : 'cajero']
      : selectedEmployeeObj
        ? getEmployeeEntry(selectedEmployeeObj).modules
        : null;

  const isSelectedEmpCustom = selectedEmployeeObj
    ? getEmployeeEntry(selectedEmployeeObj).useCustom
    : false;

  return (
    <div className="space-y-6">
      {/* TARJETA 1: CONTRASEÑA MAESTRA DEL DUEÑO Y MODO DE ACCESO */}
      <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Contraseña del Dueño y Control de Acceso
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Protege el perfil de <strong>{ownerDisplayName || 'Dueño / Administrador'}</strong> con
                una contraseña personal cifrada para que nadie pueda cambiar a modo Dueño sin tu clave.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg border ${
              hasOwnerPassword
                ? 'bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)]'
                : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-muted)]'
            }`}
          >
            {hasOwnerPassword ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            {hasOwnerPassword ? 'Clave de Dueño activa' : 'Sin clave de Dueño'}
          </span>
        </div>

        <form
          onSubmit={(e) => void handleSaveOwnerPassword(e)}
          className={`grid grid-cols-1 gap-3 items-end ${
            hasOwnerPassword ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
          }`}
        >
          {hasOwnerPassword && (
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Contraseña actual del Dueño
              </label>
              <input
                type={showOwnerPass ? 'text' : 'password'}
                value={ownerCurrentPass}
                onChange={(e) => {
                  setOwnerCurrentPass(e.target.value.slice(0, 32));
                  setOwnerErr(null);
                }}
                placeholder="Confirmar clave actual"
                autoComplete="current-password"
                className="bizu-input w-full px-3.5 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-xl"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[var(--text-secondary)]">
              {hasOwnerPassword ? 'Nueva contraseña del Dueño' : 'Asignar contraseña del Dueño'}
            </label>
            <div className="relative">
              <input
                type={showOwnerPass ? 'text' : 'password'}
                value={ownerPass}
                onChange={(e) => {
                  setOwnerPass(e.target.value.slice(0, 32));
                  setOwnerErr(null);
                }}
                placeholder="4 a 32 caracteres"
                autoComplete="new-password"
                className="bizu-input w-full pl-3.5 pr-9 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-xl"
              />
              <button
                type="button"
                onClick={() => setShowOwnerPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Mostrar u ocultar contraseña"
              >
                {showOwnerPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[var(--text-secondary)]">
              Confirmar nueva contraseña
            </label>
            <input
              type={showOwnerPass ? 'text' : 'password'}
              value={ownerPassConfirm}
              onChange={(e) => {
                setOwnerPassConfirm(e.target.value.slice(0, 32));
                setOwnerErr(null);
              }}
              placeholder="Repite la contraseña"
              autoComplete="new-password"
              className="bizu-input w-full px-3.5 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-xl"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={ownerBusy}
              className="bizu-btn-primary flex-1 py-2 px-4 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-60"
            >
              {ownerBusy ? 'Verificando...' : hasOwnerPassword ? 'Cambiar clave' : 'Guardar clave'}
            </button>
            {hasOwnerPassword && (
              <button
                type="button"
                disabled={ownerBusy}
                onClick={() => void handleClearOwnerPassword()}
                title="Quitar contraseña del Dueño (requiere escribir tu clave actual)"
                className="p-2 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] hover:brightness-95 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>

        {ownerErr && (
          <p className="flex items-center gap-1.5 text-xs text-[var(--status-danger)]">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{ownerErr}</span>
          </p>
        )}
        {ownerMsg && (
          <p className="flex items-center gap-1.5 text-xs text-[var(--status-ok)]">
            <Check className="w-4 h-4 shrink-0" />
            <span>{ownerMsg}</span>
          </p>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
          <div>
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              Pedir elegir usuario y contraseña al entrar a la sucursal
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Cada vez que se desbloquee la sucursal, el sistema preguntará qué empleado va a usar la caja.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={securitySettings.requireUserSelectOnUnlock}
            onClick={() => void handleToggleRequireUserOnUnlock()}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              securitySettings.requireUserSelectOnUnlock
                ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                securitySettings.requireUserSelectOnUnlock ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>

      {/* TARJETA 1B: ROLES PERSONALIZADOS DE EMPLEADOS */}
      <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-start gap-3">
            <Users className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Roles Personalizados de Empleados
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Crea todos los roles que necesite tu negocio (ej. Barista, Cocinero, Mesero,
                Repartidor, Contador) y define qué cuadros del inicio puede abrir cada rol.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono-num px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
            {securitySettings.customRoles.length} rol(es) extra
          </span>
        </div>

        <form
          onSubmit={(e) => void handleCreateCustomRole(e)}
          className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
        >
          <div className="sm:col-span-3 space-y-1">
            <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
              Nombre del nuevo rol
            </label>
            <input
              type="text"
              value={newRoleName}
              maxLength={48}
              onChange={(e) => setNewRoleName(e.target.value)}
              placeholder="Ej. Cocinero, Barista..."
              className="bizu-input w-full px-3.5 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-lg"
            />
          </div>
          <div className="sm:col-span-4 space-y-1">
            <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
              Descripción (opcional)
            </label>
            <input
              type="text"
              value={newRoleDesc}
              maxLength={120}
              onChange={(e) => setNewRoleDesc(e.target.value)}
              placeholder="Ej. Solo comandas de cocina y recetas"
              className="bizu-input w-full px-3.5 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-lg"
            />
          </div>
          <div className="sm:col-span-3 space-y-1">
            <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
              Plantilla base
            </label>
            <select
              value={newRoleBase}
              onChange={(e) => setNewRoleBase(e.target.value as 'cajero' | 'encargado')}
              className="bizu-input w-full px-3.5 py-2 text-xs rounded-lg"
            >
              <option value="cajero">Base: Cajero / Operativo</option>
              <option value="encargado">Base: Encargado / Gerente</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={roleActionBusy}
              className="bizu-btn-primary w-full inline-flex items-center justify-center gap-1 py-2 px-3 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Crear rol</span>
            </button>
          </div>
        </form>

        {roleErr && (
          <p className="flex items-center gap-1.5 text-xs text-[var(--status-danger)]">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{roleErr}</span>
          </p>
        )}
        {roleMsg && (
          <p className="flex items-center gap-1.5 text-xs text-[var(--status-ok)]">
            <Check className="w-4 h-4 shrink-0" />
            <span>{roleMsg}</span>
          </p>
        )}

        {securitySettings.customRoles.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {securitySettings.customRoles.map((cr) => (
              <div
                key={cr.id}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs"
              >
                <div>
                  <span className="font-bold text-[var(--text-primary)]">{cr.name}</span>
                  {cr.description && (
                    <span className="ml-1.5 text-[11px] text-[var(--text-muted)]">
                      · {cr.description}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={roleActionBusy}
                  onClick={() => void handleDeleteCustomRole(cr)}
                  title={`Eliminar rol ${cr.name}`}
                  className="text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer p-0.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* TARJETA 2: GESTOR DE CONTRASEÑAS POR EMPLEADO / USUARIO */}
      <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Gestor de Contraseñas y Roles por Empleado
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Asigna un rol (predeterminado o personalizado) y una contraseña personal (PIN o clave
                de 4 a 32 caracteres) a cada empleado.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono-num px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
            {activeEmployees.length} empleado(s) activo(s)
          </span>
        </div>

        {/* Alta rápida de empleado */}
        {onCreateEmployee && (
          <form
            onSubmit={(e) => void handleAddEmployee(e)}
            className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
          >
            <div className="sm:col-span-4 space-y-1">
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                Nuevo empleado
              </label>
              <input
                type="text"
                value={newEmpName}
                onChange={(e) => setNewEmpName(e.target.value)}
                placeholder="Nombre completo"
                className="bizu-input w-full px-3.5 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-lg"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                Rol de acceso
              </label>
              <select
                value={newEmpRoleKey}
                onChange={(e) => setNewEmpRoleKey(e.target.value)}
                className="bizu-input w-full px-3.5 py-2 text-xs rounded-lg"
              >
                <option value="cajero">Cajero / Operador</option>
                <option value="encargado">Encargado de Turno</option>
                <option value="dueno">Dueño / Administrador</option>
                {securitySettings.customRoles.map((cr) => (
                  <option key={cr.id} value={cr.id}>
                    {cr.name} (Personalizado)
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                Contraseña inicial (opcional)
              </label>
              <input
                type="password"
                value={newEmpPass}
                onChange={(e) => setNewEmpPass(e.target.value.slice(0, 32))}
                placeholder="4 a 32 caracteres"
                className="bizu-input w-full px-3.5 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={addingEmp}
                className="bizu-btn-primary w-full inline-flex items-center justify-center gap-1 py-2 px-3 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{addingEmp ? '...' : 'Agregar'}</span>
              </button>
            </div>
          </form>
        )}

        {empErr && (
          <p className="flex items-center gap-1.5 text-xs text-[var(--status-danger)]">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{empErr}</span>
          </p>
        )}
        {empMsg && (
          <p className="flex items-center gap-1.5 text-xs text-[var(--status-ok)]">
            <Check className="w-4 h-4 shrink-0" />
            <span>{empMsg}</span>
          </p>
        )}

        {activeEmployees.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-center">
            Aún no hay empleados registrados. Agrega uno arriba para asignarle contraseña y permisos.
          </p>
        ) : (
          <div className="space-y-2.5">
            {activeEmployees.map((emp) => {
              const assignedCustom = getEmployeeCustomRole(emp.id, securitySettings);
              const currentRoleValue =
                emp.accessRole === 'dueno'
                  ? 'dueno'
                  : assignedCustom
                    ? assignedCustom.id
                    : (emp.accessRole ?? 'cajero');
              const hasPass = Boolean(emp.pinSalt && emp.pinHash);
              const isEditingThis = editingPassEmpId === emp.id;
              const isBusy = savingEmpId === emp.id;

              return (
                <div
                  key={emp.id}
                  className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-[var(--text-primary)]">{emp.name}</span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                            hasPass
                              ? 'bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)]'
                              : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          {hasPass ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                          {hasPass ? 'Con contraseña' : 'Sin contraseña'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        {getEmployeeRoleDisplayName(emp, securitySettings)}
                        {emp.role && emp.role !== getEmployeeRoleDisplayName(emp, securitySettings)
                          ? ` · ${emp.role}`
                          : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {onUpdateEmployee && (
                        <select
                          aria-label={`Rol de ${emp.name}`}
                          disabled={isBusy}
                          value={currentRoleValue}
                          onChange={(e) => void handleUpdateEmpRoleSelection(emp, e.target.value)}
                          className="bizu-input py-1.5 px-2.5 text-xs rounded-lg"
                        >
                          <option value="cajero">Cajero</option>
                          <option value="encargado">Encargado</option>
                          <option value="dueno">Dueño</option>
                          {securitySettings.customRoles.map((cr) => (
                            <option key={cr.id} value={cr.id}>
                              {cr.name}
                            </option>
                          ))}
                        </select>
                      )}

                      {onUpdateEmployee && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setEmpErr(null);
                            if (isEditingThis && editingPassMode === 'change') {
                              setEditingPassEmpId(null);
                              setEditEmpCurrentPass('');
                              setEditEmpPassValue('');
                              setEditEmpPassConfirm('');
                            } else {
                              setEditingPassEmpId(emp.id);
                              setEditingPassMode('change');
                              setEditEmpCurrentPass('');
                              setEditEmpPassValue('');
                              setEditEmpPassConfirm('');
                              setShowEditEmpPass(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] transition-colors cursor-pointer"
                        >
                          {isEditingThis && editingPassMode === 'change'
                            ? 'Cancelar'
                            : hasPass
                              ? 'Cambiar clave'
                              : 'Asignar clave'}
                        </button>
                      )}

                      {onUpdateEmployee && hasPass && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setEmpErr(null);
                            if (isEditingThis && editingPassMode === 'clear') {
                              setEditingPassEmpId(null);
                              setEditEmpCurrentPass('');
                            } else {
                              setEditingPassEmpId(emp.id);
                              setEditingPassMode('clear');
                              setEditEmpCurrentPass('');
                              setEditEmpPassValue('');
                              setEditEmpPassConfirm('');
                              setShowEditEmpPass(false);
                            }
                          }}
                          title="Quitar contraseña de este empleado"
                          className="p-1.5 rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] hover:brightness-95 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditingThis && editingPassMode === 'clear' && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
                      <div className="relative flex-1">
                        <input
                          type={showEditEmpPass ? 'text' : 'password'}
                          value={editEmpCurrentPass}
                          onChange={(e) => {
                            setEditEmpCurrentPass(e.target.value.slice(0, 32));
                            setEmpErr(null);
                          }}
                          placeholder={
                            hasOwnerPassword
                              ? `Contraseña actual de ${emp.name} (o clave del Dueño) para quitarla`
                              : `Contraseña actual de ${emp.name} para quitarla`
                          }
                          autoFocus
                          className="bizu-input w-full pl-3.5 pr-9 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditEmpPass((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] cursor-pointer"
                          aria-label="Mostrar contraseña"
                        >
                          {showEditEmpPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleClearEmpPass(emp)}
                        className="px-4 py-2 text-xs font-bold rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] hover:brightness-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        {isBusy ? 'Verificando...' : 'Confirmar y quitar clave'}
                      </button>
                    </div>
                  )}

                  {isEditingThis && editingPassMode === 'change' && (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-[var(--border-subtle)] items-center">
                      {hasPass && (
                        <div className="sm:col-span-4">
                          <input
                            type={showEditEmpPass ? 'text' : 'password'}
                            value={editEmpCurrentPass}
                            onChange={(e) => {
                              setEditEmpCurrentPass(e.target.value.slice(0, 32));
                              setEmpErr(null);
                            }}
                            placeholder={
                              hasOwnerPassword
                                ? 'Clave actual (o clave del Dueño)'
                                : 'Contraseña actual'
                            }
                            autoFocus
                            className="bizu-input w-full px-3.5 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-lg"
                          />
                        </div>
                      )}
                      <div className={hasPass ? 'relative sm:col-span-3' : 'relative sm:col-span-5'}>
                        <input
                          type={showEditEmpPass ? 'text' : 'password'}
                          value={editEmpPassValue}
                          onChange={(e) => {
                            setEditEmpPassValue(e.target.value.slice(0, 32));
                            setEmpErr(null);
                          }}
                          placeholder="Nueva clave (4-32)"
                          autoFocus={!hasPass}
                          className="bizu-input w-full pl-3.5 pr-9 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditEmpPass((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] cursor-pointer"
                          aria-label="Mostrar contraseña"
                        >
                          {showEditEmpPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <div className={hasPass ? 'sm:col-span-3' : 'sm:col-span-5'}>
                        <input
                          type={showEditEmpPass ? 'text' : 'password'}
                          value={editEmpPassConfirm}
                          onChange={(e) => {
                            setEditEmpPassConfirm(e.target.value.slice(0, 32));
                            setEmpErr(null);
                          }}
                          placeholder="Confirmar nueva"
                          className="bizu-input w-full px-3.5 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-lg"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveEmpPass(emp)}
                          className="bizu-btn-primary w-full px-3 py-2 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                        >
                          {isBusy ? '...' : 'Guardar'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* TARJETA 3: PERMISOS DE CUADROS DE LA PANTALLA DE INICIO (UNO POR UNO) */}
      <section className="bizu-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-start gap-3">
            <Users className="w-5 h-5 text-[var(--accent-primary)] mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Permisos de Cuadros de la Pantalla de Inicio
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Selecciona uno por uno a qué cuadros del inicio puede entrar cada rol o cada empleado en
                específico. El perfil <strong>Dueño / Administrador</strong> siempre conserva acceso total.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                setPermMode('role');
                setPermsFeedback(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                permMode === 'role'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Por Rol
            </button>
            <button
              type="button"
              onClick={() => {
                setPermMode('employee');
                setPermsFeedback(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                permMode === 'employee'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Por Empleado
            </button>
          </div>
        </div>

        {/* Selector de Rol o Empleado */}
        {permMode === 'role' ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['cajero', 'encargado'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setSelectedRoleKey(r);
                    setPermsFeedback(null);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    selectedRoleKey === r
                      ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                      : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {OPERATOR_ROLE_LABELS[r]}
                </button>
              ))}
              {securitySettings.customRoles.map((cr) => (
                <button
                  key={cr.id}
                  type="button"
                  onClick={() => {
                    setSelectedRoleKey(cr.id);
                    setPermsFeedback(null);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    selectedRoleKey === cr.id
                      ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                      : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {cr.name}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={savingPerms}
                onClick={() => handleApplyRolePreset(buildAllPermissions(true), 'Permitir todos')}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] cursor-pointer"
              >
                Permitir todos
              </button>
              <button
                type="button"
                disabled={savingPerms}
                onClick={() =>
                  handleApplyRolePreset(
                    selectedRoleKey === 'encargado' || selectedCustomRole?.baseLevel === 'encargado'
                      ? DEFAULT_ENCARGADO_PERMISSIONS
                      : DEFAULT_CAJERO_PERMISSIONS,
                    'Recomendado',
                  )
                }
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] cursor-pointer"
              >
                Recomendado
              </button>
              <button
                type="button"
                disabled={savingPerms}
                onClick={() => handleApplyRolePreset(buildAllPermissions(false), 'Bloquear todos')}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--status-danger)] cursor-pointer"
              >
                Bloquear todos
              </button>
            </div>
          </div>
        ) : nonOwnerEmployees.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-center">
            No hay empleados con rol Cajero o Encargado registrados aún. Los empleados con rol Dueño siempre
            tienen acceso completo.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {nonOwnerEmployees.map((emp) => {
                const active = emp.id === resolvedSelectedEmpId;
                const customOn = Boolean(securitySettings.employeePermissions[emp.id]?.useCustom);
                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => {
                      setSelectedEmpId(emp.id);
                      setPermsFeedback(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                        : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>{emp.name}</span>
                    {customOn && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]">
                        Personal
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {selectedEmployeeObj && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                <div>
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    Personalizar permisos individuales para {selectedEmployeeObj.name}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {isSelectedEmpCustom
                      ? 'Activo: este empleado usa exactamente los interruptores que marques abajo.'
                      : `Heredando los permisos generales de su rol (${getEmployeeRoleDisplayName(
                          selectedEmployeeObj,
                          securitySettings
                        )}). Activa este interruptor para elegir cuadros uno por uno solo para esta persona.`}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  disabled={savingPerms}
                  aria-checked={isSelectedEmpCustom}
                  onClick={() => handleToggleEmployeeUseCustom(selectedEmployeeObj)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                    isSelectedEmpCustom
                      ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      isSelectedEmpCustom ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            )}

            {selectedEmployeeObj && isSelectedEmpCustom && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={savingPerms}
                  onClick={() =>
                    handleApplyEmployeePreset(selectedEmployeeObj, buildAllPermissions(true), 'Permitir todos')
                  }
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] cursor-pointer"
                >
                  Permitir todos
                </button>
                <button
                  type="button"
                  disabled={savingPerms}
                  onClick={() =>
                    handleApplyEmployeePreset(
                      selectedEmployeeObj,
                      getEmployeeEffectiveRolePermissions(selectedEmployeeObj, securitySettings),
                      'Copiar de su rol',
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] cursor-pointer"
                >
                  Copiar de su rol
                </button>
                <button
                  type="button"
                  disabled={savingPerms}
                  onClick={() =>
                    handleApplyEmployeePreset(selectedEmployeeObj, buildAllPermissions(false), 'Bloquear todos')
                  }
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--status-danger)] cursor-pointer"
                >
                  Bloquear todos
                </button>
              </div>
            )}
          </div>
        )}

        {permsFeedback && (
          <p className="text-xs text-[var(--status-ok)] bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] rounded-xl px-3.5 py-2">
            {permsFeedback}
          </p>
        )}

        {/* Lista de todos los cuadros de inicio agrupados con interruptor individual */}
        {activePermissionMap && (permMode === 'role' || (selectedEmployeeObj && isSelectedEmpCustom)) && (
          <div className="space-y-4">
            {PERMISSION_GROUPS.map((groupName) => {
              const items = HOME_PERMISSION_CATALOG.filter((item) => item.group === groupName);
              return (
                <div key={groupName} className="space-y-2">
                  <h3 className="text-xs font-semibold text-[var(--text-secondary)] px-0.5">
                    {groupName}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {items.map((item) => {
                      const allowed = activePermissionMap[item.id] !== false;
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]"
                        >
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                              {item.label}
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                              {item.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            disabled={savingPerms}
                            aria-label={item.label}
                            aria-checked={allowed}
                            onClick={() => {
                              if (permMode === 'role') {
                                handleToggleRoleModule(item.id);
                              } else if (selectedEmployeeObj) {
                                handleToggleEmployeeModule(selectedEmployeeObj, item.id);
                              }
                            }}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                              allowed
                                ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)]'
                                : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                allowed ? 'translate-x-6' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
