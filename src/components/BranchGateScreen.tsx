import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { LIMITS, type Branch } from '../types/bizu';
import { validateBranchPasscode, verifyBranchPasscode } from '../utils/crypto';
import type { FullResetResult } from '../services/bizuService';
import { BizuBrandMark } from './BizuMinimalIcons';

interface Props {
  userEmail: string;
  userDisplayName: string;
  businessName?: string;
  businessLogoDataUrl?: string | null;
  branches: Branch[];
  isAdmin: boolean;
  preselectedBranchId?: string | null;
  lockNotice?: string | null;
  canReturnToBranch?: boolean;
  previousBranchName?: string | null;
  onGoBack: () => void;
  onUnlockBranch: (branchId: string) => void;
  onCreateBranchWithPasscode: (params: {
    name: string;
    address: string;
    passcode: string;
  }) => Promise<string | void>;
  onSetLegacyBranchPasscode: (branch: Branch, passcode: string) => Promise<void>;
  onFullDatabaseReset: () => Promise<FullResetResult | void>;
  onSignOut: () => Promise<void>;
}

export function BranchGateScreen({
  userEmail,
  userDisplayName,
  businessName,
  businessLogoDataUrl,
  branches,
  isAdmin,
  preselectedBranchId,
  lockNotice,
  canReturnToBranch = false,
  previousBranchName,
  onGoBack,
  onUnlockBranch,
  onCreateBranchWithPasscode,
  onSetLegacyBranchPasscode,
  onFullDatabaseReset,
  onSignOut,
}: Props) {
  const displayBrand = businessName?.trim() || 'BizuApp';
  const backLabel = canReturnToBranch
    ? previousBranchName
      ? `Volver a ${previousBranchName}`
      : 'Volver a mi sucursal'
    : 'Volver atrás';
  const activeBranches = useMemo(() => branches.filter((b) => b.active), [branches]);
  const [mode, setMode] = useState<'select' | 'create'>(
    activeBranches.length > 0 ? 'select' : 'create',
  );

  const [selectedId, setSelectedId] = useState<string>(() => {
    if (preselectedBranchId && activeBranches.some((b) => b.id === preselectedBranchId)) {
      return preselectedBranchId;
    }
    return activeBranches[0]?.id ?? '';
  });

  // Unlock existing branch state
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmLegacyPasscode, setConfirmLegacyPasscode] = useState('');
  const [showUnlockPass, setShowUnlockPass] = useState(false);

  // Create new branch state
  const [newName, setNewName] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [newPasscodeConfirm, setNewPasscodeConfirm] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetResultMsg, setResetResultMsg] = useState<string | null>(null);

  useEffect(() => {
    if (activeBranches.length === 0) {
      setMode('create');
      setSelectedId('');
      return;
    }
    if (preselectedBranchId && activeBranches.some((b) => b.id === preselectedBranchId)) {
      setSelectedId(preselectedBranchId);
      setMode('select');
      return;
    }
    if (!selectedId || !activeBranches.some((b) => b.id === selectedId)) {
      setSelectedId(activeBranches[0].id);
    }
  }, [activeBranches, preselectedBranchId, selectedId]);

  const selectedBranch = useMemo(
    () => activeBranches.find((b) => b.id === selectedId) ?? null,
    [activeBranches, selectedId],
  );

  const isLegacyBranchWithoutPasscode = Boolean(
    selectedBranch && (!selectedBranch.passcodeHash || !selectedBranch.passcodeSalt),
  );

  async function handleUnlockSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!selectedBranch) {
      setError('Selecciona una sucursal.');
      return;
    }

    setBusy(true);
    try {
      if (isLegacyBranchWithoutPasscode) {
        const valErr = validateBranchPasscode(passcodeInput);
        if (valErr) {
          setError(valErr);
          return;
        }
        if (passcodeInput.trim() !== confirmLegacyPasscode.trim()) {
          setError('Las contraseñas de la sucursal no coinciden.');
          return;
        }
        await onSetLegacyBranchPasscode(selectedBranch, passcodeInput.trim());
        onUnlockBranch(selectedBranch.id);
      } else {
        const ok = await verifyBranchPasscode(
          passcodeInput,
          selectedBranch.passcodeSalt ?? '',
          selectedBranch.passcodeHash ?? '',
        );
        if (!ok) {
          setError('Contraseña incorrecta para esta sucursal.');
          return;
        }
        onUnlockBranch(selectedBranch.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo acceder a la sucursal.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!newName.trim()) {
      setError('Escribe el nombre de la nueva sucursal.');
      return;
    }
    const passErr = validateBranchPasscode(newPasscode);
    if (passErr) {
      setError(passErr);
      return;
    }
    if (newPasscode.trim() !== newPasscodeConfirm.trim()) {
      setError('Las contraseñas de la sucursal no coinciden.');
      return;
    }

    setBusy(true);
    try {
      const createdId = await onCreateBranchWithPasscode({
        name: newName.trim(),
        address: newAddress.trim(),
        passcode: newPasscode.trim(),
      });
      if (createdId) {
        onUnlockBranch(createdId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la sucursal.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmFullReset() {
    setResetting(true);
    setError(null);
    setResetResultMsg(null);
    try {
      const res = await onFullDatabaseReset();
      setConfirmReset(false);
      if (res) {
        setResetResultMsg(
          `Base de datos reiniciada desde cero: ${res.deletedBranches} sucursal(es), ${res.deletedUsers} usuario(s), ${res.deletedEmployees} empleado(s) y ${res.deletedCuts} jornada(s) eliminados.`,
        );
      } else {
        setResetResultMsg('Base de datos reiniciada por completo desde cero.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo reiniciar la base de datos.');
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="min-h-screen bg-transparent relative z-10 text-[var(--text-primary)] flex flex-col">
      {/* Compact Cyberpunk top bar with Back button */}
      <header className="px-3.5 sm:px-6 py-3 sm:py-3.5 bizu-topbar-glass sticky top-0 z-20 flex items-center justify-between gap-2.5 sm:gap-4">
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          <button
            type="button"
            onClick={onGoBack}
            title={backLabel}
            aria-label={backLabel}
            className="bizu-hud-bevel inline-flex items-center justify-center gap-1.5 h-10 px-3 text-xs font-bold text-[var(--text-primary)] bg-[var(--bg-subtle)]/90 hover:bg-[var(--accent-primary-soft)] border border-[var(--border-strong)] hover:border-[var(--accent-secondary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" />
            <span className="hidden sm:inline">{backLabel}</span>
            <span className="sm:hidden">Atrás</span>
          </button>

          <span
            className="hidden sm:block h-6 w-px bg-[var(--border-strong)] shrink-0"
            aria-hidden="true"
          />

          <div className="flex items-center gap-2.5 min-w-0">
            {businessLogoDataUrl ? (
              <div className="p-1 bg-[var(--accent-primary-soft)] border border-[var(--border-strong)] bizu-hud-bevel shrink-0">
                <img
                  src={businessLogoDataUrl}
                  alt={displayBrand}
                  className="w-7 h-7 sm:w-8 sm:h-8 object-contain"
                />
              </div>
            ) : (
              <BizuBrandMark className="w-9 h-9 sm:w-10 sm:h-10 text-[var(--text-primary)] shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-brand-cyber text-sm sm:text-base text-[var(--text-primary)] truncate leading-none">
                {displayBrand}
              </div>
              <div className="font-mono-num text-[10px] sm:text-[11px] text-[var(--accent-secondary)] truncate mt-1">
                {userDisplayName || 'Cuenta'} · {userEmail}
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onSignOut()}
          title="Cerrar sesión"
          aria-label="Cerrar sesión"
          className="bizu-btn-secondary inline-flex items-center justify-center gap-1.5 h-10 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
          <span className="hidden sm:inline">Cerrar sesión</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-3xl bizu-card rounded-2xl p-6 sm:p-10 space-y-7">
          {lockNotice && (
            <div
              role="status"
              className="p-3.5 rounded-xl border text-xs flex items-center gap-2.5"
              style={{
                backgroundColor: 'var(--status-warn-bg)',
                borderColor: 'var(--status-warn-border)',
                color: 'var(--status-warn)',
              }}
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span className="font-medium text-[var(--text-primary)]">{lockNotice}</span>
            </div>
          )}

          <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (mode === 'create' && activeBranches.length > 0) {
                      setMode('select');
                      setError(null);
                    } else {
                      onGoBack();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>
                    {mode === 'create' && activeBranches.length > 0
                      ? 'Volver a mis sucursales'
                      : canReturnToBranch
                        ? backLabel
                        : 'Volver al inicio'}
                  </span>
                </button>
                <span className="text-[var(--border-strong)]" aria-hidden="true">
                  /
                </span>
                <p className="text-xs font-medium text-[var(--accent-primary)]">
                  Control de Acceso por Sucursal
                </p>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                {mode === 'select' && activeBranches.length > 0
                  ? 'Selecciona tu sucursal'
                  : 'Crea una sucursal protegida'}
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                Cada sucursal tiene su propia contraseña para separar cajas entre Windows y tu celular Android.
              </p>
            </div>

            {activeBranches.length > 0 && (
              <div className="inline-flex p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('select');
                    setError(null);
                  }}
                  className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                    mode === 'select'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Mis sucursales ({activeBranches.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('create');
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                    mode === 'create'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nueva sucursal
                </button>
              </div>
            )}
          </div>

          {mode === 'select' && activeBranches.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              {/* Branch list */}
              <div className="md:col-span-6 space-y-2.5">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Sucursales disponibles
                </p>
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {activeBranches.map((br) => {
                    const isSelected = br.id === selectedId;
                    const hasPass = Boolean(br.passcodeHash && br.passcodeSalt);
                    return (
                      <button
                        key={br.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(br.id);
                          setPasscodeInput('');
                          setConfirmLegacyPasscode('');
                          setError(null);
                        }}
                        className={`w-full text-left p-4 rounded-xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                          isSelected
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:border-[var(--accent-secondary)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Building2 className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                            <span className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                              {br.name}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-muted)] truncate mt-0.5 pl-6">
                            {br.address || 'Sin dirección registrada'}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-medium shrink-0 inline-flex items-center gap-1 ${
                            hasPass ? 'text-[var(--status-ok)]' : 'text-[var(--status-warn)]'
                          }`}
                        >
                          <Lock className="w-3 h-3" />
                          {hasPass ? 'Protegida' : 'Crear clave'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Passcode verification / setup panel */}
              <form
                onSubmit={handleUnlockSubmit}
                className="md:col-span-6 p-5 rounded-xl bizu-subtle space-y-4"
              >
                {selectedBranch ? (
                  <>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-primary)]">
                        <KeyRound className="w-4 h-4" />
                        <span>
                          {isLegacyBranchWithoutPasscode
                            ? 'Asigna contraseña a esta sucursal'
                            : 'Ingresa la contraseña de la sucursal'}
                        </span>
                      </div>
                      <p className="font-display text-base font-bold text-[var(--text-primary)] truncate">
                        {selectedBranch.name}
                      </p>
                      {isLegacyBranchWithoutPasscode && (
                        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                          Esta sucursal se creó antes del sistema de contraseñas. Define una clave ahora para protegerla en PC y celular.
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[var(--text-secondary)]">
                        {isLegacyBranchWithoutPasscode
                          ? 'Nueva contraseña de sucursal'
                          : 'Contraseña de sucursal'}
                      </label>
                      <div className="flex items-center bizu-input rounded-xl overflow-hidden focus-within:border-[var(--accent-primary)]">
                        <input
                          type={showUnlockPass ? 'text' : 'password'}
                          value={passcodeInput}
                          onChange={(e) => setPasscodeInput(e.target.value)}
                          placeholder="PIN o contraseña (mín. 4 caracteres)"
                          className="flex-1 min-w-0 bg-transparent px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none"
                          autoFocus
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowUnlockPass((v) => !v)}
                          className="px-3 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                          aria-label="Mostrar u ocultar contraseña"
                        >
                          {showUnlockPass ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isLegacyBranchWithoutPasscode && (
                      <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-[var(--text-secondary)]">
                          Confirmar contraseña
                        </label>
                        <input
                          type={showUnlockPass ? 'text' : 'password'}
                          value={confirmLegacyPasscode}
                          onChange={(e) => setConfirmLegacyPasscode(e.target.value)}
                          placeholder="Repite la contraseña"
                          className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-xl"
                          required
                        />
                      </div>
                    )}

                    {error && (
                      <p role="alert" className="text-xs text-[var(--status-danger)]">
                        {error}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="bizu-btn-primary w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold disabled:opacity-60 cursor-pointer"
                    >
                      <span>
                        {busy
                          ? 'Verificando...'
                          : isLegacyBranchWithoutPasscode
                            ? 'Guardar clave y abrir'
                            : 'Desbloquear sucursal'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    Elige una sucursal de la lista para entrar.
                  </p>
                )}
              </form>
            </div>
          ) : (
            <form onSubmit={handleCreateSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Nombre de la sucursal
                  </label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    maxLength={LIMITS.NAME_MAX}
                    placeholder="Ej. Cafe Bizu Matriz"
                    className="bizu-input w-full px-3.5 py-3 text-sm rounded-xl"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Dirección (opcional)
                  </label>
                  <input
                    type="text"
                    value={newAddress}
                    onChange={(e) => setNewAddress(e.target.value)}
                    maxLength={LIMITS.ADDRESS_MAX}
                    placeholder="Ej. Av. Principal #123"
                    className="bizu-input w-full px-3.5 py-3 text-sm rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Contraseña para esta sucursal
                  </label>
                  <div className="flex items-center bizu-input rounded-xl overflow-hidden focus-within:border-[var(--accent-primary)]">
                    <input
                      type={showNewPass ? 'text' : 'password'}
                      value={newPasscode}
                      onChange={(e) => setNewPasscode(e.target.value)}
                      placeholder="PIN o contraseña (mín. 4)"
                      className="flex-1 min-w-0 bg-transparent px-3.5 py-3 text-sm text-[var(--text-primary)] outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass((v) => !v)}
                      className="px-3 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      aria-label="Mostrar u ocultar contraseña"
                    >
                      {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Confirmar contraseña
                  </label>
                  <input
                    type={showNewPass ? 'text' : 'password'}
                    value={newPasscodeConfirm}
                    onChange={(e) => setNewPasscodeConfirm(e.target.value)}
                    placeholder="Repite la contraseña"
                    className="bizu-input w-full px-3.5 py-3 text-sm rounded-xl"
                    required
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[var(--status-ok)] shrink-0 mt-0.5" />
                <span>
                  La contraseña se cifra con PBKDF2-SHA256 antes de guardarse en la base de datos local de tu PC y se sincroniza de forma segura con tu versión de Android.
                </span>
              </div>

              {error && (
                <p role="alert" className="text-xs text-[var(--status-danger)]">
                  {error}
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="bizu-btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 text-sm font-bold rounded-xl disabled:opacity-60 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{busy ? 'Creando sucursal...' : 'Crear y entrar a la sucursal'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* Panel de reinicio completo desde cero (solo Admin) */}
          {isAdmin && (
            <div className="pt-5 border-t border-[var(--border-subtle)] space-y-3">
              {resetResultMsg && (
                <div className="p-3 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)]">
                  {resetResultMsg}
                </div>
              )}

              {!confirmReset ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[var(--text-muted)]">
                    ¿Quieres empezar limpio desde cero? Borra todas las sucursales, empleados, usuarios registrados y cortes.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(true);
                      setResetResultMsg(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)] hover:opacity-90 whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reiniciar base de datos desde cero
                  </button>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] space-y-3">
                  <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                    <strong>Confirmar reinicio total:</strong> Se eliminarán permanentemente todas las{' '}
                    <strong>sucursales</strong>, <strong>usuarios registrados en la base de datos</strong>,{' '}
                    <strong>empleados</strong> y <strong>jornadas/comandas</strong> para comenzar desde cero.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={() => void handleConfirmFullReset()}
                      className="px-4 py-2 text-xs font-bold rounded-lg bg-[var(--status-danger)] text-white disabled:opacity-60 cursor-pointer"
                    >
                      {resetting ? 'Borrando todo...' : 'Sí, borrar todo y empezar de cero'}
                    </button>
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={() => setConfirmReset(false)}
                      className="bizu-btn-secondary px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
