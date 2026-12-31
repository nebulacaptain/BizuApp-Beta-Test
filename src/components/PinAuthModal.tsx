import React, { useEffect, useState } from 'react';
import { Delete, KeyRound, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import {
  OPERATOR_ROLE_LABELS,
  type Employee,
  type OperatorRole,
  type SensitiveActionKey,
} from '../types/bizu';
import { formatCurrency } from '../utils/calculations';
import {
  clearPasscodeFailures,
  getPasscodeLockoutRemainingMs,
  recordPasscodeFailure,
  verifyBranchPasscode,
} from '../utils/crypto';

export interface PinAuthRequest {
  actionLabel: string;
  requiredMinRole: 'encargado' | 'dueno';
  sensitiveKey?: SensitiveActionKey;
  requireReason?: boolean;
  affectedAmount?: number;
  referenceFolio?: string;
}

export interface PinAuthApproval {
  id: string;
  name: string;
  role: OperatorRole;
  reason: string;
}

interface PinAuthModalProps {
  request: PinAuthRequest | null;
  employees: Employee[];
  ownerName?: string;
  ownerPasscodeSalt?: string;
  ownerPasscodeHash?: string;
  onAuthorized: (authorizer: PinAuthApproval) => void;
  onCancel: () => void;
}

const ROLE_WEIGHT: Record<OperatorRole, number> = {
  cajero: 1,
  encargado: 2,
  dueno: 3,
};

const QUICK_REASONS = [
  'Error de captura',
  'Solicitud del cliente',
  'Cortesía autorizada',
  'Cambio de platillo',
  'Ajuste de caja / arqueo',
  'Falla de terminal',
];

export function PinAuthModal({
  request,
  employees,
  ownerName = 'Dueño',
  ownerPasscodeSalt,
  ownerPasscodeHash,
  onAuthorized,
  onCancel,
}: PinAuthModalProps) {
  const [pin, setPin] = useState('');
  const [reason, setReason] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (request) {
      setPin('');
      setReason('');
      setError(null);
      setChecking(false);
    }
  }, [request]);

  if (!request) return null;

  const requireReason = request.requireReason !== false;

  const eligibleEmployees = employees.filter((e) => {
    if (!e.active || !e.pinHash || !e.pinSalt) return false;
    const role: OperatorRole = e.accessRole ?? 'cajero';
    return ROLE_WEIGHT[role] >= ROLE_WEIGHT[request.requiredMinRole];
  });

  const hasOwnerPin = Boolean(ownerPasscodeSalt && ownerPasscodeHash);
  const hasAnyApprover = eligibleEmployees.length > 0 || hasOwnerPin;

  const handleDigit = (d: string) => {
    if (pin.length >= 8 || checking) return;
    setError(null);
    setPin((prev) => prev + d);
  };

  const handleBackspace = () => {
    if (checking) return;
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleVerify = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanReason = reason.trim();
    if (requireReason && cleanReason.length < 4) {
      setError('Escribe o selecciona un motivo obligatorio (mínimo 4 caracteres).');
      return;
    }

    const raw = pin.trim();
    if (raw.length < 4) {
      setError('Ingresa el PIN de supervisor (mínimo 4 dígitos).');
      return;
    }

    if (!hasAnyApprover) {
      setError(
        `No hay un PIN de ${OPERATOR_ROLE_LABELS[request.requiredMinRole]} o Dueño configurado. Asígnalo en Configuración → Seguridad o Base de Datos → Empleados.`,
      );
      return;
    }

    const lockoutRemainingMs = getPasscodeLockoutRemainingMs('pin_auth');
    if (lockoutRemainingMs > 0) {
      const waitSec = Math.max(1, Math.ceil(lockoutRemainingMs / 1000));
      setError(`Demasiados intentos fallidos. Espera ${waitSec}s antes de reintentar.`);
      setPin('');
      return;
    }

    setChecking(true);
    setError(null);
    try {
      // 1. Check owner passcode first (owner can always authorize any sensitive action)
      if (ownerPasscodeSalt && ownerPasscodeHash) {
        const isOwnerOk = await verifyBranchPasscode(raw, ownerPasscodeSalt, ownerPasscodeHash);
        if (isOwnerOk) {
          clearPasscodeFailures('pin_auth');
          onAuthorized({
            id: 'owner',
            name: ownerName,
            role: 'dueno',
            reason: cleanReason || 'Autorizado por Dueño',
          });
          return;
        }
      }

      // 2. Check eligible supervisors / managers
      for (const emp of eligibleEmployees) {
        if (!emp.pinSalt || !emp.pinHash) continue;
        const ok = await verifyBranchPasscode(raw, emp.pinSalt, emp.pinHash);
        if (ok) {
          clearPasscodeFailures('pin_auth');
          onAuthorized({
            id: emp.id,
            name: emp.name,
            role: emp.accessRole ?? 'encargado',
            reason: cleanReason || 'Autorizado por supervisor',
          });
          return;
        }
      }

      const failRes = recordPasscodeFailure('pin_auth');
      if (failRes.lockedMs > 0) {
        setError(
          `Demasiados intentos fallidos. Bloqueado por ${Math.ceil(failRes.lockedMs / 1000)}s.`,
        );
      } else {
        setError(
          `PIN incorrecto o sin nivel suficiente (te quedan ${failRes.remainingBeforeLock} intento${failRes.remainingBeforeLock === 1 ? '' : 's'}).`,
        );
      }
      setPin('');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Autorización antifraude con PIN de gerente"
    >
      <div className="bizu-card w-full max-w-md rounded-2xl overflow-hidden border border-[var(--border-strong)] shadow-2xl max-h-[94vh] flex flex-col">
        <div className="px-4 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                Autorización de Gerente / Supervisor
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                Control antifraude · Nivel mínimo: {OPERATOR_ROLE_LABELS[request.requiredMinRole]}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Cancelar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleVerify(e)}
          className="p-4 space-y-3.5 overflow-y-auto"
        >
          {/* Action Summary */}
          <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs space-y-1">
            <div className="text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--text-primary)]">Acción sensible: </span>
              {request.actionLabel}
            </div>
            {(request.affectedAmount !== undefined && request.affectedAmount > 0) ||
            request.referenceFolio ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--text-muted)] font-mono-num">
                {request.referenceFolio && <span>Folio: {request.referenceFolio}</span>}
                {request.affectedAmount !== undefined && request.affectedAmount > 0 && (
                  <span className="font-bold text-[var(--status-warn)]">
                    Monto afectado: {formatCurrency(request.affectedAmount)}
                  </span>
                )}
              </div>
            ) : null}
          </div>

          {/* Mandatory Reason Input + Quick Presets */}
          {requireReason && (
            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-[var(--text-secondary)]">
                Motivo obligatorio (se guarda en bitácora de auditoría) *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_REASONS.map((preset) => {
                  const selected = reason === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setReason(preset);
                        setError(null);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                maxLength={180}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError(null);
                }}
                placeholder="Describe el motivo exacto de esta autorización..."
                className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
              />
            </div>
          )}

          {/* PIN Input */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold text-[var(--text-secondary)]">
              PIN de Gerente o Dueño
            </label>
            <input
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => {
                setError(null);
                setPin(e.target.value.slice(0, 8));
              }}
              placeholder="••••"
              autoFocus
              className="bizu-input w-full text-center font-mono-num text-2xl tracking-[0.45em] py-2 rounded-xl"
            />
            {error && (
              <p className="flex items-start gap-1.5 text-[11px] text-[var(--status-danger)]">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </p>
            )}
          </div>

          {/* Numeric Touch Keypad */}
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDigit(d)}
                className="min-h-[44px] py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] font-mono-num text-base font-bold text-[var(--text-primary)] cursor-pointer active:scale-95 transition-transform"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setPin('');
                setError(null);
              }}
              className="min-h-[44px] py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-muted)] cursor-pointer"
            >
              Limpiar
            </button>
            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="min-h-[44px] py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] font-mono-num text-base font-bold text-[var(--text-primary)] cursor-pointer active:scale-95 transition-transform"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              className="min-h-[44px] py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
              aria-label="Borrar dígito"
            >
              <Delete className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="bizu-btn-secondary flex-1 min-h-[44px] py-2.5 text-xs font-semibold rounded-xl cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={checking || pin.trim().length < 4 || (requireReason && reason.trim().length < 4)}
              className="bizu-btn-primary flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{checking ? 'Validando...' : 'Autorizar'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
