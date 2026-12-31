import React, { useEffect, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import { type Employee, type OperatorRole } from '../types/bizu';
import {
  clearPasscodeFailures,
  getPasscodeLockoutRemainingMs,
  recordPasscodeFailure,
  verifyBranchPasscode,
} from '../utils/crypto';
import {
  getEmployeeRoleDisplayName,
  getSessionRoleDisplayName,
  type ActiveOperatorSession,
  type SecuritySettingsRecord,
} from '../utils/securityPermissions';

interface OperatorSessionModalProps {
  open: boolean;
  mandatory?: boolean;
  defaultTarget?: 'owner' | string | null;
  ownerDisplayName: string;
  employees: Employee[];
  activeSession: ActiveOperatorSession;
  securitySettings: SecuritySettingsRecord;
  onSelectSession: (session: ActiveOperatorSession) => void;
  onChangeOwnPassword: (params: {
    target: 'owner' | 'employee';
    employee?: Employee;
    currentPassword: string;
    newPassword: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function OperatorSessionModal({
  open,
  mandatory = false,
  defaultTarget = null,
  ownerDisplayName,
  employees,
  activeSession,
  securitySettings,
  onSelectSession,
  onChangeOwnPassword,
  onClose,
}: OperatorSessionModalProps) {
  const activeEmployees = employees.filter((e) => e.active);
  const hasOwnerPassword = Boolean(
    securitySettings.ownerPasscodeSalt && securitySettings.ownerPasscodeHash,
  );

  const [tab, setTab] = useState<'switch' | 'change_pass'>('switch');
  const [selectedId, setSelectedId] = useState<string>('owner');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Change own password fields
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmNewPass, setConfirmNewPass] = useState('');
  const [changeMsg, setChangeMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab('switch');
      if (defaultTarget) {
        setSelectedId(defaultTarget);
      } else {
        setSelectedId(activeSession.type === 'employee' && activeSession.employeeId ? activeSession.employeeId : 'owner');
      }
      setPassword('');
      setShowPass(false);
      setError(null);
      setCurrentPass('');
      setNewPass('');
      setConfirmNewPass('');
      setChangeMsg(null);
    }
  }, [open, defaultTarget, activeSession]);

  if (!open) return null;

  const selectedEmployee =
    selectedId !== 'owner' ? activeEmployees.find((e) => e.id === selectedId) ?? null : null;

  const selectedRequiresPassword =
    selectedId === 'owner'
      ? hasOwnerPassword
      : Boolean(selectedEmployee?.pinSalt && selectedEmployee?.pinHash);

  const activeEmployeeObj =
    activeSession.type === 'employee' && activeSession.employeeId
      ? activeEmployees.find((e) => e.id === activeSession.employeeId) ?? null
      : null;

  const activeUserHasPassword =
    activeSession.type === 'owner'
      ? hasOwnerPassword
      : Boolean(activeEmployeeObj?.pinSalt && activeEmployeeObj?.pinHash);

  async function handleSwitchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (selectedId === 'owner') {
      if (hasOwnerPassword) {
        const lockKey = 'operator_owner';
        const lockedMs = getPasscodeLockoutRemainingMs(lockKey);
        if (lockedMs > 0) {
          setError(
            `Demasiados intentos fallidos. Espera ${Math.max(1, Math.ceil(lockedMs / 1000))}s antes de reintentar.`,
          );
          setPassword('');
          return;
        }
        if (!password.trim()) {
          setError('Ingresa la contraseña del Dueño / Administrador.');
          return;
        }
        setBusy(true);
        try {
          const ok = await verifyBranchPasscode(
            password.trim(),
            securitySettings.ownerPasscodeSalt!,
            securitySettings.ownerPasscodeHash!,
          );
          if (!ok) {
            const failRes = recordPasscodeFailure(lockKey);
            setError(
              failRes.lockedMs > 0
                ? `Demasiados intentos fallidos. Bloqueado por ${Math.ceil(failRes.lockedMs / 1000)}s.`
                : `Contraseña del Dueño incorrecta (te quedan ${failRes.remainingBeforeLock} intento${failRes.remainingBeforeLock === 1 ? '' : 's'}).`,
            );
            setPassword('');
            return;
          }
          clearPasscodeFailures(lockKey);
        } finally {
          setBusy(false);
        }
      }
      onSelectSession({
        type: 'owner',
        name: ownerDisplayName || 'Dueño',
        role: 'dueno',
      });
      onClose();
      return;
    }

    if (!selectedEmployee) {
      setError('Selecciona un usuario válido.');
      return;
    }

    const empHasPassword = Boolean(selectedEmployee.pinSalt && selectedEmployee.pinHash);
    if (empHasPassword) {
      const lockKey = `operator_emp_${selectedEmployee.id}`;
      const lockedMs = getPasscodeLockoutRemainingMs(lockKey);
      if (lockedMs > 0) {
        setError(
          `Demasiados intentos fallidos para ${selectedEmployee.name}. Espera ${Math.max(1, Math.ceil(lockedMs / 1000))}s.`,
        );
        setPassword('');
        return;
      }
      if (!password.trim()) {
        setError(`Ingresa la contraseña o PIN de ${selectedEmployee.name}.`);
        return;
      }
      setBusy(true);
      try {
        const ok = await verifyBranchPasscode(
          password.trim(),
          selectedEmployee.pinSalt!,
          selectedEmployee.pinHash!,
        );
        if (!ok) {
          const failRes = recordPasscodeFailure(lockKey);
          setError(
            failRes.lockedMs > 0
              ? `Demasiados intentos fallidos. Bloqueado por ${Math.ceil(failRes.lockedMs / 1000)}s.`
              : `Contraseña incorrecta para ${selectedEmployee.name} (te quedan ${failRes.remainingBeforeLock} intento${failRes.remainingBeforeLock === 1 ? '' : 's'}).`,
          );
          setPassword('');
          return;
        }
        clearPasscodeFailures(lockKey);
      } finally {
        setBusy(false);
      }
    }

    const role: OperatorRole = selectedEmployee.accessRole ?? 'cajero';
    onSelectSession({
      type: 'employee',
      employeeId: selectedEmployee.id,
      name: selectedEmployee.name,
      role,
    });
    onClose();
  }

  async function handleChangePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setChangeMsg(null);

    const trimmedNew = newPass.trim();
    if (trimmedNew.length < 4 || trimmedNew.length > 32) {
      setError('La nueva contraseña debe tener entre 4 y 32 caracteres.');
      return;
    }
    if (trimmedNew !== confirmNewPass.trim()) {
      setError('La confirmación no coincide con la nueva contraseña.');
      return;
    }

    setBusy(true);
    try {
      await onChangeOwnPassword({
        target: activeSession.type,
        employee: activeEmployeeObj ?? undefined,
        currentPassword: currentPass.trim(),
        newPassword: trimmedNew,
      });
      setCurrentPass('');
      setNewPass('');
      setConfirmNewPass('');
      setChangeMsg('Tu contraseña se actualizó y se sincronizó correctamente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Gestor de usuario y contraseñas"
    >
      <div className="bizu-card w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 sticky top-0 bg-[var(--bg-surface)] z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                Acceso por Usuario y Contraseña
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                Activo: {activeSession.name} (
                {getSessionRoleDisplayName(activeSession, securitySettings, employees)})
              </p>
            </div>
          </div>
          {!mandatory && (
            <button
              type="button"
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="px-4 pt-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setTab('switch');
              setError(null);
              setChangeMsg(null);
            }}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              tab === 'switch'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Cambiar usuario
          </button>
          {!mandatory && (
            <button
              type="button"
              onClick={() => {
                setTab('change_pass');
                setError(null);
                setChangeMsg(null);
              }}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'change_pass'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Mi contraseña
            </button>
          )}
        </div>

        {tab === 'switch' ? (
          <form onSubmit={(e) => void handleSwitchSubmit(e)} className="p-4 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                ¿Quién va a ocupar la caja ahora?
              </label>
              <div className="max-h-52 overflow-y-auto space-y-1.5 pr-0.5">
                {/* Owner Option */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId('owner');
                    setPassword('');
                    setError(null);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    selectedId === 'owner'
                      ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]'
                      : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {ownerDisplayName || 'Dueño / Administrador'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Dueño / Administrador · Acceso total
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] shrink-0">
                    {hasOwnerPassword ? (
                      <>
                        <Lock className="w-3 h-3 text-[var(--accent-primary)]" />
                        Clave
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3 h-3 text-[var(--text-muted)]" />
                        Libre
                      </>
                    )}
                  </span>
                </button>

                {/* Active Employees */}
                {activeEmployees.map((emp) => {
                  const hasPin = Boolean(emp.pinSalt && emp.pinHash);
                  const active = selectedId === emp.id;
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(emp.id);
                        setPassword('');
                        setError(null);
                      }}
                      className={`w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                          {emp.name}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {getEmployeeRoleDisplayName(emp, securitySettings)}
                          {emp.role && emp.role !== getEmployeeRoleDisplayName(emp, securitySettings)
                            ? ` · ${emp.role}`
                            : ''}
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] shrink-0">
                        {hasPin ? (
                          <>
                            <Lock className="w-3 h-3 text-[var(--accent-primary)]" />
                            Clave
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3 h-3 text-[var(--text-muted)]" />
                            Sin clave
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedRequiresPassword ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Contraseña o PIN de {selectedId === 'owner' ? 'Dueño' : selectedEmployee?.name}
                </label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value.slice(0, 32));
                      setError(null);
                    }}
                    placeholder="Ingresa tu contraseña personal"
                    autoFocus
                    className="bizu-input w-full pl-3.5 pr-10 py-2.5 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[var(--text-muted)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] rounded-xl p-2.5">
                Este usuario todavía no tiene contraseña personal. El Dueño puede asignarle una en{' '}
                <strong>Configuración → Seguridad</strong>.
              </p>
            )}

            {error && (
              <p className="flex items-start gap-1.5 text-xs text-[var(--status-danger)]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              {!mandatory && (
                <button
                  type="button"
                  onClick={onClose}
                  className="bizu-btn-secondary flex-1 py-2.5 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
              )}
              <button
                type="submit"
                disabled={busy}
                className="bizu-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-60"
              >
                <UserCheck className="w-4 h-4" />
                <span>{busy ? 'Verificando...' : 'Entrar con este usuario'}</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleChangePasswordSubmit(e)} className="p-4 space-y-3.5">
            <p className="text-xs text-[var(--text-muted)]">
              Cambia la contraseña personal de <strong>{activeSession.name}</strong> (4 a 32 caracteres,
              números o letras). Se guarda cifrada y se sincroniza en todos tus dispositivos.
            </p>

            {activeUserHasPassword && (
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Contraseña actual
                </label>
                <input
                  type={showPass ? 'text' : 'password'}
                  value={currentPass}
                  onChange={(e) => {
                    setCurrentPass(e.target.value.slice(0, 32));
                    setError(null);
                  }}
                  placeholder="Escribe tu contraseña actual"
                  className="bizu-input w-full px-3.5 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-xl"
                />
              </div>
            )}

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Nueva contraseña
              </label>
              <input
                type={showPass ? 'text' : 'password'}
                value={newPass}
                onChange={(e) => {
                  setNewPass(e.target.value.slice(0, 32));
                  setError(null);
                }}
                placeholder="Mínimo 4 caracteres"
                className="bizu-input w-full px-3.5 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-xl"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Confirmar nueva contraseña
              </label>
              <input
                type={showPass ? 'text' : 'password'}
                value={confirmNewPass}
                onChange={(e) => {
                  setConfirmNewPass(e.target.value.slice(0, 32));
                  setError(null);
                }}
                placeholder="Repite la nueva contraseña"
                className="bizu-input w-full px-3.5 py-2 text-xs placeholder:text-[11px] placeholder:opacity-50 rounded-xl"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={showPass}
                onChange={(e) => setShowPass(e.target.checked)}
                className="rounded"
              />
              Mostrar contraseñas
            </label>

            {error && (
              <p className="flex items-start gap-1.5 text-xs text-[var(--status-danger)]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </p>
            )}

            {changeMsg && (
              <p className="flex items-start gap-1.5 text-xs text-[var(--status-ok)]">
                <Check className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{changeMsg}</span>
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="bizu-btn-secondary flex-1 py-2.5 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="bizu-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{busy ? 'Guardando...' : 'Guardar contraseña'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
