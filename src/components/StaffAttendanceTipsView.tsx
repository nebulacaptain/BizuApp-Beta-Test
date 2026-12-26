import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Coins,
  Fingerprint,
  FolderKanban,
  Keyboard,
  LogIn,
  LogOut,
  Percent,
  Trash2,
  Unplug,
  Usb,
  Users,
} from 'lucide-react';
import type {
  AttendanceRecord,
  Branch,
  DailyCut,
  Employee,
  TipCommissionRecord,
} from '../types/bizu';
import { playActionChime } from '../utils/appPreferences';
import { formatCurrency, getCurrentHHMM, getTodayIsoDate, roundMoney } from '../utils/calculations';
import { verifyBranchPasscode } from '../utils/crypto';
import {
  enrollWebAuthnFingerprint,
  isWebAuthnAvailable,
  isWebSerialAvailable,
  loadBiometricEnrollments,
  normalizeScannerToken,
  requestUsbSerialFingerprintPort,
  saveBiometricEnrollments,
  verifyWebAuthnFingerprint,
  type BiometricEnrollment,
  type BiometricLinkMode,
  type SerialPortLike,
} from '../utils/usbFingerprint';
import * as extService from '../services/bizuExtendedService';
import type { EmployeePayrollRow } from '../utils/staffPayrollExport';
import { EmployeeDirectoryPanel } from './EmployeeDirectoryPanel';

type StaffTab = 'checador' | 'propinas' | 'directorio';

interface StaffAttendanceTipsViewProps {
  uid: string;
  activeBranch: Branch;
  branches?: Branch[];
  activeCut: DailyCut | null;
  businessName?: string;
  soundEnabled?: boolean;
  employees: Employee[];
  attendanceLogs: AttendanceRecord[];
  tipCommissions: TipCommissionRecord[];
  onPostPayrollExpense?: (row: EmployeePayrollRow, fromDate: string, toDate: string) => Promise<void>;
  onJumpToCashDesk?: () => void;
  onNotify: (title: string, message: string, amount?: number) => void;
}

function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export const StaffAttendanceTipsView = memo(function StaffAttendanceTipsView({
  uid,
  activeBranch,
  branches = [],
  activeCut,
  businessName = 'POS & Data',
  soundEnabled = true,
  employees,
  attendanceLogs,
  tipCommissions,
  onPostPayrollExpense,
  onJumpToCashDesk,
  onNotify,
}: StaffAttendanceTipsViewProps) {
  const [tab, setTab] = useState<StaffTab>('checador');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  // Clock-in / Clock-out state
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [clockNote, setClockNote] = useState('');

  // USB Fingerprint Reader state
  const [bioMode, setBioMode] = useState<BiometricLinkMode>('webauthn');
  const [enrollments, setEnrollments] = useState<BiometricEnrollment[]>(() =>
    loadBiometricEnrollments(activeBranch.id)
  );
  const [bioBusy, setBioBusy] = useState(false);
  const [serialBaud, setSerialBaud] = useState<number>(9600);
  const [serialConnectedLabel, setSerialConnectedLabel] = useState<string | null>(null);
  const [serialEnrollingEmpId, setSerialEnrollingEmpId] = useState<string | null>(null);
  const [lastScannedToken, setLastScannedToken] = useState<string>('');
  const [hidScanInput, setHidScanInput] = useState<string>('');
  const [hidEnrollEmpId, setHidEnrollEmpId] = useState<string>('');
  const serialPortRef = useRef<SerialPortLike | null>(null);
  const serialReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const serialStopRef = useRef<boolean>(false);

  // Tip pool & direct entry state
  const [poolAmount, setPoolAmount] = useState('');
  const [selectedPoolEmpIds, setSelectedPoolEmpIds] = useState<string[]>([]);
  const [directEmpId, setDirectEmpId] = useState('');
  const [directType, setDirectType] = useState<'propina' | 'comision'>('propina');
  const [directAmount, setDirectAmount] = useState('');
  const [directNote, setDirectNote] = useState('');
  const [commissionDrafts, setCommissionDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setEnrollments(loadBiometricEnrollments(activeBranch.id));
  }, [activeBranch.id]);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.active).sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [employees],
  );

  const branchAttendance = useMemo(
    () =>
      attendanceLogs
        .filter((a) => a.branchId === activeBranch.id || a.branchId === 'all')
        .sort((a, b) => `${b.date} ${b.clockInTime}`.localeCompare(`${a.date} ${a.clockInTime}`)),
    [attendanceLogs, activeBranch.id],
  );

  const currentlyClockedIn = useMemo(
    () => branchAttendance.filter((a) => a.status === 'en_turno'),
    [branchAttendance],
  );

  const branchTips = useMemo(
    () =>
      tipCommissions
        .filter((t) => t.branchId === activeBranch.id || t.branchId === 'all')
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)),
    [tipCommissions, activeBranch.id],
  );

  const totalsByEmployee = useMemo(() => {
    const map = new Map<string, { name: string; tips: number; commissions: number; minutes: number }>();
    for (const emp of activeEmployees) {
      map.set(emp.id, { name: emp.name, tips: 0, commissions: 0, minutes: 0 });
    }
    for (const t of branchTips) {
      const entry = map.get(t.employeeId) ?? {
        name: t.employeeName,
        tips: 0,
        commissions: 0,
        minutes: 0,
      };
      if (t.type === 'propina') entry.tips = roundMoney(entry.tips + t.amount);
      else entry.commissions = roundMoney(entry.commissions + t.amount);
      map.set(t.employeeId, entry);
    }
    for (const a of branchAttendance) {
      const entry = map.get(a.employeeId) ?? {
        name: a.employeeName,
        tips: 0,
        commissions: 0,
        minutes: 0,
      };
      entry.minutes += a.workedMinutes;
      map.set(a.employeeId, entry);
    }
    return Array.from(map.entries()).map(([id, v]) => ({ id, ...v }));
  }, [activeEmployees, branchTips, branchAttendance]);

  const selectedEmployee = activeEmployees.find((e) => e.id === selectedEmpId) ?? null;
  const openLogForSelected = selectedEmployee
    ? currentlyClockedIn.find((a) => a.employeeId === selectedEmployee.id) ?? null
    : null;

  const performAutoClockForEmployee = useCallback(
    async (emp: Employee, sourceLabel: string) => {
      setErrorMsg(null);
      setOkMsg(null);
      setBusy(true);
      try {
        const nowTime = getCurrentHHMM();
        const openLog = currentlyClockedIn.find((a) => a.employeeId === emp.id) ?? null;
        if (!openLog) {
          await extService.clockInEmployee(uid, {
            branchId: activeBranch.id,
            employee: emp,
            date: getTodayIsoDate(),
            time: nowTime,
            notes: `${sourceLabel}${clockNote ? ` · ${clockNote}` : ''}`,
          });
          if (soundEnabled) playActionChime('entrada');
          setOkMsg(`Huella verificada · ENTRADA de ${emp.name} registrada a las ${nowTime}.`);
          onNotify('Checador Huella · Entrada', `${emp.name} (${nowTime})`);
        } else {
          const res = await extService.clockOutEmployee(
            openLog,
            nowTime,
            `${sourceLabel}${clockNote ? ` · ${clockNote}` : ''}`
          );
          if (soundEnabled) playActionChime('salida');
          setOkMsg(
            `Huella verificada · SALIDA de ${emp.name} a las ${nowTime} · Laborado: ${formatDuration(res.workedMinutes)}.`
          );
          onNotify('Checador Huella · Salida', `${emp.name} (${formatDuration(res.workedMinutes)})`);
        }
        setClockNote('');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Error al registrar asistencia por huella.');
      } finally {
        setBusy(false);
      }
    },
    [uid, activeBranch.id, currentlyClockedIn, clockNote, soundEnabled, onNotify]
  );

  // Refs for stable access inside async serial loop
  const enrollmentsRef = useRef(enrollments);
  enrollmentsRef.current = enrollments;
  const activeEmployeesRef = useRef(activeEmployees);
  activeEmployeesRef.current = activeEmployees;
  const serialEnrollingRef = useRef(serialEnrollingEmpId);
  serialEnrollingRef.current = serialEnrollingEmpId;
  const performAutoClockRef = useRef(performAutoClockForEmployee);
  performAutoClockRef.current = performAutoClockForEmployee;

  const persistEnrollments = useCallback(
    (next: BiometricEnrollment[]) => {
      setEnrollments(next);
      saveBiometricEnrollments(activeBranch.id, next);
    },
    [activeBranch.id]
  );

  const handleDisconnectUsbSerial = useCallback(async () => {
    serialStopRef.current = true;
    try {
      await serialReaderRef.current?.cancel();
    } catch {
      // ignore
    }
    try {
      await serialPortRef.current?.close();
    } catch {
      // ignore
    }
    serialReaderRef.current = null;
    serialPortRef.current = null;
    setSerialConnectedLabel(null);
    setSerialEnrollingEmpId(null);
  }, []);

  useEffect(() => {
    return () => {
      void handleDisconnectUsbSerial();
    };
  }, [handleDisconnectUsbSerial]);

  const handleScannedToken = useCallback(
    async (rawToken: string, mode: 'serial' | 'hid') => {
      const token = normalizeScannerToken(rawToken);
      if (!token) return;
      setLastScannedToken(token);

      // Enrollment mode
      const targetEnrollId = mode === 'serial' ? serialEnrollingRef.current : hidEnrollEmpId;
      if (targetEnrollId) {
        const emp = activeEmployeesRef.current.find((e) => e.id === targetEnrollId);
        if (!emp) return;
        const nextList: BiometricEnrollment[] = [
          ...enrollmentsRef.current.filter(
            (e) => !(e.token === token && e.mode === mode) && !(e.employeeId === emp.id && e.mode === mode)
          ),
          {
            employeeId: emp.id,
            employeeName: emp.name,
            mode,
            token,
            label: mode === 'serial' ? `Huella USB Serial (${token})` : `Lector USB HID (${token})`,
            enrolledAt: new Date().toISOString(),
          },
        ];
        persistEnrollments(nextList);
        if (mode === 'serial') setSerialEnrollingEmpId(null);
        else setHidEnrollEmpId('');
        if (soundEnabled) playActionChime('entrada');
        setOkMsg(`Huella vinculada a ${emp.name} (ID: ${token}).`);
        return;
      }

      // Verification mode
      const match = enrollmentsRef.current.find((e) => e.mode === mode && e.token === token);
      if (!match) {
        if (soundEnabled) playActionChime('alerta');
        setErrorMsg(`Huella / código USB "${token}" no está vinculado a ningún empleado.`);
        return;
      }
      const emp = activeEmployeesRef.current.find((e) => e.id === match.employeeId);
      if (!emp) {
        setErrorMsg('El empleado vinculado está inactivo o fue eliminado.');
        return;
      }
      await performAutoClockRef.current(emp, mode === 'serial' ? 'Huella USB Serial' : 'Huella USB HID');
    },
    [hidEnrollEmpId, persistEnrollments, soundEnabled]
  );

  async function handleConnectUsbSerial() {
    setErrorMsg(null);
    setOkMsg(null);
    setBioBusy(true);
    try {
      const { port, label } = await requestUsbSerialFingerprintPort(serialBaud);
      serialPortRef.current = port;
      serialStopRef.current = false;
      setSerialConnectedLabel(label);
      setOkMsg(`${label} conectado. Coloca el dedo en el sensor para checar automáticamente.`);

      if (port.readable) {
        const reader = port.readable.getReader();
        serialReaderRef.current = reader;
        const decoder = new TextDecoder();
        let buffer = '';
        void (async () => {
          try {
            while (!serialStopRef.current) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) {
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split(/\r?\n/);
                buffer = lines.pop() ?? '';
                for (const line of lines) {
                  const cleaned = normalizeScannerToken(line);
                  if (cleaned.length >= 1) {
                    await handleScannedToken(cleaned, 'serial');
                  }
                }
              }
            }
          } catch {
            // port closed or disconnected
          } finally {
            try {
              reader.releaseLock();
            } catch {
              // ignore
            }
          }
        })();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo conectar el lector biométrico USB Serial.'
      );
    } finally {
      setBioBusy(false);
    }
  }

  async function handleWebAuthnEnroll() {
    setErrorMsg(null);
    setOkMsg(null);
    if (!selectedEmployee) {
      setErrorMsg('Primero selecciona un empleado arriba para vincular su huella USB.');
      return;
    }
    setBioBusy(true);
    try {
      const { credentialId } = await enrollWebAuthnFingerprint({
        employeeId: selectedEmployee.id,
        employeeName: selectedEmployee.name,
        businessName,
      });
      const nextList: BiometricEnrollment[] = [
        ...enrollments.filter(
          (e) => !(e.employeeId === selectedEmployee.id && e.mode === 'webauthn')
        ),
        {
          employeeId: selectedEmployee.id,
          employeeName: selectedEmployee.name,
          mode: 'webauthn',
          token: credentialId,
          label: 'Huella USB / Windows Hello',
          enrolledAt: new Date().toISOString(),
        },
      ];
      persistEnrollments(nextList);
      if (soundEnabled) playActionChime('entrada');
      setOkMsg(`Huella USB vinculada correctamente para ${selectedEmployee.name}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo registrar la huella en este dispositivo.'
      );
    } finally {
      setBioBusy(false);
    }
  }

  async function handleWebAuthnClock() {
    setErrorMsg(null);
    setOkMsg(null);
    setBioBusy(true);
    try {
      const matched = await verifyWebAuthnFingerprint(enrollments);
      const emp = activeEmployees.find((e) => e.id === matched.employeeId);
      if (!emp) {
        setErrorMsg('El empleado vinculado está inactivo.');
        return;
      }
      await performAutoClockForEmployee(emp, 'Huella USB / Windows Hello');
    } catch (err) {
      if (soundEnabled) playActionChime('alerta');
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo verificar la huella.');
    } finally {
      setBioBusy(false);
    }
  }

  async function handleClockAction(action: 'in' | 'out') {
    setErrorMsg(null);
    setOkMsg(null);
    if (!selectedEmployee) {
      setErrorMsg('Selecciona tu nombre de empleado.');
      return;
    }

    // Verify employee PIN if configured
    if (selectedEmployee.pinSalt && selectedEmployee.pinHash) {
      if (!pinInput.trim()) {
        setErrorMsg('Ingresa tu PIN de empleado para checar.');
        return;
      }
      const valid = await verifyBranchPasscode(
        pinInput.trim(),
        selectedEmployee.pinSalt,
        selectedEmployee.pinHash,
      );
      if (!valid) {
        if (soundEnabled) playActionChime('alerta');
        setErrorMsg('PIN incorrecto. Verifica e intenta de nuevo.');
        return;
      }
    }

    setBusy(true);
    try {
      const nowTime = getCurrentHHMM();
      if (action === 'in') {
        if (openLogForSelected) {
          setErrorMsg(`${selectedEmployee.name} ya tiene una entrada abierta hoy a las ${openLogForSelected.clockInTime}.`);
          return;
        }
        await extService.clockInEmployee(uid, {
          branchId: activeBranch.id,
          employee: selectedEmployee,
          date: getTodayIsoDate(),
          time: nowTime,
          notes: clockNote,
        });
        if (soundEnabled) playActionChime('entrada');
        setOkMsg(`Entrada registrada para ${selectedEmployee.name} a las ${nowTime}.`);
        onNotify('Checador · Entrada', `${selectedEmployee.name} (${nowTime})`);
      } else {
        if (!openLogForSelected) {
          setErrorMsg(`${selectedEmployee.name} no tiene un turno abierto para marcar salida.`);
          return;
        }
        const res = await extService.clockOutEmployee(openLogForSelected, nowTime, clockNote);
        if (soundEnabled) playActionChime('salida');
        setOkMsg(
          `Salida registrada para ${selectedEmployee.name} a las ${nowTime} · Tiempo laborado: ${formatDuration(res.workedMinutes)}.`,
        );
        onNotify('Checador · Salida', `${selectedEmployee.name} (${formatDuration(res.workedMinutes)})`);
      }
      setPinInput('');
      setClockNote('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al registrar asistencia.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDistributeTipPool(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setOkMsg(null);
    const total = parseFloat(poolAmount);
    if (!Number.isFinite(total) || total <= 0) {
      setErrorMsg('Ingresa el total del bote de propinas.');
      return;
    }
    const targetIds =
      selectedPoolEmpIds.length > 0
        ? selectedPoolEmpIds
        : currentlyClockedIn.map((a) => a.employeeId);
    const recipients = activeEmployees
      .filter((e) => targetIds.includes(e.id))
      .map((e) => ({ id: e.id, name: e.name }));
    if (recipients.length === 0) {
      setErrorMsg('Selecciona al menos un empleado (o registra entradas en el checador).');
      return;
    }

    setBusy(true);
    try {
      const perPerson = await extService.distributeTipPool(uid, {
        branchId: activeBranch.id,
        cutId: activeCut?.id ?? '',
        date: getTodayIsoDate(),
        time: getCurrentHHMM(),
        totalPoolAmount: total,
        recipients,
      });
      setPoolAmount('');
      setOkMsg(
        `Bote de ${formatCurrency(total)} repartido entre ${recipients.length} persona(s): ${formatCurrency(perPerson)} c/u.`,
      );
      onNotify('Bote de propinas repartido', `${formatCurrency(perPerson)} c/u`, total);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al repartir propinas.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddDirectEntry(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setOkMsg(null);
    const emp = activeEmployees.find((em) => em.id === directEmpId);
    if (!emp) {
      setErrorMsg('Selecciona un empleado.');
      return;
    }
    const amt = parseFloat(directAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg('Ingresa un monto mayor a $0.00.');
      return;
    }
    setBusy(true);
    try {
      await extService.createTipCommission(uid, {
        branchId: activeBranch.id,
        cutId: activeCut?.id ?? '',
        date: getTodayIsoDate(),
        time: getCurrentHHMM(),
        employeeId: emp.id,
        employeeName: emp.name,
        type: directType,
        amount: amt,
        notes: directNote,
      });
      setDirectAmount('');
      setDirectNote('');
      setOkMsg(
        `${directType === 'propina' ? 'Propina' : 'Comisión'} de ${formatCurrency(amt)} registrada para ${emp.name}.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al registrar.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveCommission(emp: Employee) {
    const raw = commissionDrafts[emp.id];
    const num = parseFloat(raw ?? String(emp.commissionPercent ?? 0));
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      setErrorMsg('El porcentaje de comisión debe estar entre 0 y 100.');
      return;
    }
    setErrorMsg(null);
    try {
      await extService.updateEmployeeCommission(emp.id, num);
      setOkMsg(`Comisión de ${emp.name} actualizada a ${num}%.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar comisión.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="bizu-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)]">
            Personal, Checador y Propinas
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Registro de entradas/salidas con PIN, horas trabajadas y reparto de propinas o comisiones.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-[var(--bg-subtle)] p-1 rounded-lg border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setTab('checador')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold cursor-pointer ${
              tab === 'checador' ? 'bizu-btn-primary' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Checador ({currentlyClockedIn.length} en turno)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('propinas')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold cursor-pointer ${
              tab === 'propinas' ? 'bizu-btn-primary' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Coins className="w-3.5 h-3.5" />
            <span>Propinas y Comisiones</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('directorio')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold cursor-pointer ${
              tab === 'directorio' ? 'bizu-btn-primary' : 'text-[var(--text-secondary)]'
            }`}
          >
            <FolderKanban className="w-3.5 h-3.5" />
            <span>Base de datos y nómina ({employees.length})</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg border bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)] text-sm font-medium">
          {errorMsg}
        </div>
      )}
      {okMsg && (
        <div className="p-3 rounded-lg border bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)] text-sm font-medium flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{okMsg}</span>
        </div>
      )}

      {/* TAB 1: CHECADOR */}
      {tab === 'checador' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="bizu-card p-4 sm:p-5 lg:col-span-5 space-y-4">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--accent-primary)]" />
              Registrar Entrada o Salida
            </h2>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Empleado
              </label>
              <select
                value={selectedEmpId}
                onChange={(e) => {
                  setSelectedEmpId(e.target.value);
                  setPinInput('');
                  setErrorMsg(null);
                }}
                className="bizu-input w-full px-3 py-2.5 rounded-lg text-sm font-semibold"
              >
                <option value="">-- Selecciona tu nombre --</option>
                {activeEmployees.map((emp) => {
                  const isIn = currentlyClockedIn.some((a) => a.employeeId === emp.id);
                  return (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.role || 'Staff'}) {isIn ? '· EN TURNO' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            {selectedEmployee?.pinHash && (
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  PIN de empleado (requerido)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={16}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Ingresa tu PIN"
                  className="bizu-input w-full px-3 py-2.5 rounded-lg text-base font-mono-num tracking-widest"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Nota opcional (ej. Turno matutino, permiso)
              </label>
              <input
                type="text"
                maxLength={160}
                value={clockNote}
                onChange={(e) => setClockNote(e.target.value)}
                placeholder="Opcional..."
                className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={busy || !selectedEmployee || Boolean(openLogForSelected)}
                onClick={() => void handleClockAction('in')}
                className="py-3 px-4 rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 bg-[#15803D] text-white hover:bg-[#166534] disabled:opacity-45 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Entrada</span>
              </button>

              <button
                type="button"
                disabled={busy || !selectedEmployee || !openLogForSelected}
                onClick={() => void handleClockAction('out')}
                className="py-3 px-4 rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 bg-[#B91C1C] text-white hover:bg-[#991B1B] disabled:opacity-45 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Salida</span>
              </button>
            </div>

            {/* USB Fingerprint Reader Panel */}
            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-[var(--accent-secondary)] flex items-center gap-1.5">
                  <Fingerprint className="w-4 h-4" />
                  <span>Detector de Huellas USB</span>
                </h3>
                <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                  {enrollments.length} vinculada(s)
                </span>
              </div>

              {/* 3 Hardware Modes */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setBioMode('webauthn')}
                  className={`px-2 py-1.5 rounded-md text-[11px] font-bold border cursor-pointer flex items-center justify-center gap-1 ${
                    bioMode === 'webauthn'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  <Fingerprint className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">USB Hello</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBioMode('serial')}
                  className={`px-2 py-1.5 rounded-md text-[11px] font-bold border cursor-pointer flex items-center justify-center gap-1 ${
                    bioMode === 'serial'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  <Usb className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">USB Serial</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBioMode('hid')}
                  className={`px-2 py-1.5 rounded-md text-[11px] font-bold border cursor-pointer flex items-center justify-center gap-1 ${
                    bioMode === 'hid'
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  <Keyboard className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">USB HID</span>
                </button>
              </div>

              {/* Mode 1: Windows Hello / FIDO2 USB Fingerprint Sensor */}
              {bioMode === 'webauthn' && (
                <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2.5 text-xs">
                  <p className="text-[var(--text-secondary)] leading-relaxed">
                    Compatible con lectores USB de huella con Windows Hello / FIDO2 (DigitalPersona,
                    Kensington, Eikon) o lector integrado de laptop/Touch ID.
                  </p>
                  {!isWebAuthnAvailable() ? (
                    <p className="text-[var(--status-warn)] font-semibold">
                      Este navegador no soporta lectores biométricos WebAuthn.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={bioBusy || busy}
                        onClick={() => void handleWebAuthnClock()}
                        className="bizu-btn-primary py-2 px-3 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Fingerprint className="w-4 h-4" />
                        <span>Checar con Huella</span>
                      </button>
                      <button
                        type="button"
                        disabled={bioBusy || !selectedEmployee}
                        onClick={() => void handleWebAuthnEnroll()}
                        className="bizu-btn-secondary py-2 px-3 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        title="Selecciona primero un empleado arriba"
                      >
                        <Usb className="w-3.5 h-3.5" />
                        <span>
                          {selectedEmployee
                            ? `Vincular a ${selectedEmployee.name.split(' ')[0]}`
                            : 'Elige empleado'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Mode 2: Web Serial USB COM Fingerprint Reader */}
              {bioMode === 'serial' && (
                <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2.5 text-xs">
                  <p className="text-[var(--text-secondary)] leading-relaxed">
                    Conecta lectores biométricos USB-Serial (COM / R307 / AS608 / ZKTeco Serial)
                    directamente en Chrome o Edge de escritorio.
                  </p>
                  {!isWebSerialAvailable() ? (
                    <p className="text-[var(--status-warn)] font-semibold">
                      Web Serial requiere Google Chrome o Microsoft Edge en PC.
                    </p>
                  ) : !serialConnectedLabel ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={serialBaud}
                        onChange={(e) => setSerialBaud(Number(e.target.value))}
                        className="bizu-input px-2 py-1.5 text-xs font-mono-num rounded-md"
                      >
                        <option value={9600}>9600 baud</option>
                        <option value={57600}>57600 baud</option>
                        <option value={115200}>115200 baud</option>
                      </select>
                      <button
                        type="button"
                        disabled={bioBusy}
                        onClick={() => void handleConnectUsbSerial()}
                        className="bizu-btn-primary flex-1 py-2 px-3 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Usb className="w-4 h-4" />
                        <span>Conectar Lector USB</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-[var(--status-ok)] font-semibold">
                        <span className="truncate">Conectado: {serialConnectedLabel}</span>
                        <button
                          type="button"
                          onClick={() => void handleDisconnectUsbSerial()}
                          className="inline-flex items-center gap-1 text-[11px] font-bold underline cursor-pointer shrink-0"
                        >
                          <Unplug className="w-3 h-3" />
                          Desconectar
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={!selectedEmployee}
                          onClick={() =>
                            setSerialEnrollingEmpId((prev) =>
                              prev ? null : selectedEmployee?.id ?? null
                            )
                          }
                          className={`flex-1 py-1.5 px-2.5 rounded-md text-xs font-bold border cursor-pointer disabled:opacity-50 ${
                            serialEnrollingEmpId
                              ? 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]'
                              : 'bizu-btn-secondary'
                          }`}
                        >
                          {serialEnrollingEmpId
                            ? 'Esperando dedo en sensor... (Clic para cancelar)'
                            : selectedEmployee
                              ? `Vincular siguiente lectura a ${selectedEmployee.name.split(' ')[0]}`
                              : 'Elige empleado arriba para enrolar'}
                        </button>
                      </div>
                      {lastScannedToken && (
                        <div className="text-[11px] font-mono-num text-[var(--text-muted)]">
                          Último ID leído: {lastScannedToken}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Mode 3: USB HID Keyboard Wedge Reader */}
              {bioMode === 'hid' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = hidScanInput;
                    setHidScanInput('');
                    void handleScannedToken(v, 'hid');
                  }}
                  className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2 text-xs"
                >
                  <p className="text-[var(--text-secondary)] leading-relaxed">
                    Ideal para lectores biométricos o credenciales USB en modo teclado (ZKTeco/Anviz
                    HID): enfoca el campo y coloca la huella.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={hidEnrollEmpId}
                      onChange={(e) => setHidEnrollEmpId(e.target.value)}
                      className="bizu-input flex-1 px-2 py-1.5 text-xs rounded-md"
                    >
                      <option value="">Modo Checador (auto entrada/salida)</option>
                      {activeEmployees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          Vincular lectura a: {emp.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={hidScanInput}
                      onChange={(e) => setHidScanInput(e.target.value)}
                      placeholder="Coloca la huella o escanea ID USB aquí..."
                      className="bizu-input flex-1 px-2.5 py-2 text-xs font-mono-num rounded-md"
                    />
                    <button
                      type="submit"
                      disabled={!hidScanInput.trim()}
                      className="bizu-btn-primary px-3 py-2 text-xs font-bold rounded-md cursor-pointer disabled:opacity-50"
                    >
                      Registrar
                    </button>
                  </div>
                </form>
              )}

              {/* Enrolled Fingerprints List */}
              {enrollments.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-[var(--text-muted)]">
                    Huellas vinculadas en esta terminal:
                  </div>
                  {enrollments.map((item) => (
                    <div
                      key={`${item.mode}_${item.employeeId}_${item.token}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-[var(--text-primary)]">
                          {item.employeeName}
                        </span>
                        <span className="ml-1.5 text-[10px] text-[var(--text-muted)]">
                          {item.label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          persistEnrollments(
                            enrollments.filter(
                              (e) => !(e.employeeId === item.employeeId && e.mode === item.mode && e.token === item.token)
                            )
                          )
                        }
                        className="text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer p-1"
                        title="Desvincular huella"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {currentlyClockedIn.length > 0 && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                <p className="text-xs font-bold text-[var(--status-ok)]">
                  Personal en turno ahora ({currentlyClockedIn.length}):
                </p>
                {currentlyClockedIn.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between text-xs bizu-subtle px-3 py-2 rounded-md"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">{a.employeeName}</span>
                    <span className="font-mono-num text-[var(--text-secondary)]">
                      Entró {a.clockInTime}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bizu-card p-4 sm:p-5 lg:col-span-7 space-y-3">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              Historial de Asistencia ({branchAttendance.length})
            </h2>

            {branchAttendance.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-muted)] bizu-subtle rounded-lg">
                Aún no hay registros de entrada o salida en esta sucursal.
              </div>
            ) : (
              <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
                {branchAttendance.map((a) => (
                  <div
                    key={a.id}
                    className="bizu-perf-list bizu-subtle p-3 rounded-lg flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-bold text-[var(--text-primary)]">{a.employeeName}</span>
                        <span className="font-mono-num text-xs text-[var(--text-muted)]">{a.date}</span>
                        <span
                          className={`text-xs font-bold ${
                            a.status === 'en_turno'
                              ? 'text-[var(--status-ok)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          · {a.status === 'en_turno' ? 'En turno' : formatDuration(a.workedMinutes)}
                        </span>
                      </div>
                      <div className="text-xs font-mono-num text-[var(--text-secondary)] mt-0.5">
                        Entrada: {a.clockInTime} · Salida: {a.clockOutTime || 'Pendiente'}
                        {a.notes ? ` · ${a.notes}` : ''}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void extService.deleteAttendanceLog(a.id)}
                      className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                      title="Eliminar registro"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PROPINAS Y COMISIONES */}
      {tab === 'propinas' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Tip pool distributor */}
            <form onSubmit={handleDistributeTipPool} className="bizu-card p-4 sm:p-5 lg:col-span-6 space-y-3">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Coins className="w-4 h-4 text-[var(--accent-primary)]" />
                Repartir Bote de Propinas
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Divide el bote del turno en partes iguales entre el personal en turno o los empleados que marques.
              </p>
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Total del bote de propinas ($)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  required
                  value={poolAmount}
                  onChange={(e) => setPoolAmount(e.target.value)}
                  placeholder="Ej. 450.00"
                  className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {activeEmployees.map((emp) => {
                  const selected = selectedPoolEmpIds.includes(emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() =>
                        setSelectedPoolEmpIds((prev) =>
                          prev.includes(emp.id)
                            ? prev.filter((id) => id !== emp.id)
                            : [...prev, emp.id],
                        )
                      }
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                        selected
                          ? 'bizu-btn-primary border-transparent'
                          : 'bizu-btn-secondary'
                      }`}
                    >
                      {emp.name}
                    </button>
                  );
                })}
              </div>

              <button
                type="submit"
                disabled={busy}
                className="bizu-btn-primary w-full py-2.5 rounded-lg text-sm font-bold cursor-pointer"
              >
                {busy ? 'Repartiendo...' : 'Repartir Bote Ahora'}
              </button>
            </form>

            {/* Direct tip / commission entry */}
            <form onSubmit={handleAddDirectEntry} className="bizu-card p-4 sm:p-5 lg:col-span-6 space-y-3">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Registrar Propina o Comisión Individual
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Empleado
                  </label>
                  <select
                    value={directEmpId}
                    onChange={(e) => setDirectEmpId(e.target.value)}
                    className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
                  >
                    <option value="">Selecciona empleado...</option>
                    {activeEmployees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Tipo
                  </label>
                  <select
                    value={directType}
                    onChange={(e) => setDirectType(e.target.value as 'propina' | 'comision')}
                    className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
                  >
                    <option value="propina">Propina</option>
                    <option value="comision">Comisión por venta/servicio</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Monto ($)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.01"
                    required
                    value={directAmount}
                    onChange={(e) => setDirectAmount(e.target.value)}
                    placeholder="Ej. 85.00"
                    className="bizu-input w-full px-3 py-2 rounded-lg text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Concepto / Nota
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={directNote}
                    onChange={(e) => setDirectNote(e.target.value)}
                    placeholder="Ej. Mesa 5, Pulido SUV..."
                    className="bizu-input w-full px-3 py-2 rounded-lg text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="bizu-btn-secondary w-full py-2.5 rounded-lg text-sm font-bold cursor-pointer"
              >
                Guardar Movimiento
              </button>
            </form>
          </div>

          {/* Summary per employee + commission % configuration */}
          <div className="bizu-card p-4 sm:p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Percent className="w-4 h-4 text-[var(--accent-primary)]" />
              Resumen por Empleado y % de Comisión Automática en POS
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-left text-xs text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Empleado</th>
                    <th className="py-2 pr-3 text-right">Horas Reg.</th>
                    <th className="py-2 pr-3 text-right">Propinas</th>
                    <th className="py-2 pr-3 text-right">Comisiones</th>
                    <th className="py-2 text-right">% Comisión POS</th>
                  </tr>
                </thead>
                <tbody>
                  {totalsByEmployee.map((row) => {
                    const empObj = activeEmployees.find((e) => e.id === row.id);
                    const draftVal =
                      commissionDrafts[row.id] ?? String(empObj?.commissionPercent ?? 0);
                    return (
                      <tr key={row.id} className="border-b border-[var(--border-subtle)] last:border-b-0">
                        <td className="py-2.5 pr-3 font-semibold text-[var(--text-primary)]">
                          {row.name}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono-num text-[var(--text-secondary)]">
                          {formatDuration(row.minutes)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono-num font-semibold text-[var(--status-ok)]">
                          {formatCurrency(row.tips)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono-num font-semibold text-[var(--accent-secondary)]">
                          {formatCurrency(row.commissions)}
                        </td>
                        <td className="py-2.5 text-right">
                          {empObj ? (
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.5"
                                value={draftVal}
                                onChange={(e) =>
                                  setCommissionDrafts((prev) => ({
                                    ...prev,
                                    [row.id]: e.target.value,
                                  }))
                                }
                                className="bizu-input w-16 px-2 py-1 rounded text-xs font-mono-num text-right"
                              />
                              <button
                                type="button"
                                onClick={() => void handleSaveCommission(empObj)}
                                className="bizu-btn-secondary px-2 py-1 rounded text-xs font-semibold cursor-pointer"
                              >
                                Guardar
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-[var(--text-muted)]">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {/* TAB 3: BASE DE DATOS DE EMPLEADOS Y PRE-NÓMINA */}
      {tab === 'directorio' && (
        <EmployeeDirectoryPanel
          uid={uid}
          businessName={businessName}
          activeBranch={activeBranch}
          activeCut={activeCut}
          branches={branches.length > 0 ? branches : [activeBranch]}
          employees={employees}
          attendanceLogs={attendanceLogs}
          tipCommissions={tipCommissions}
          onPostPayrollExpense={onPostPayrollExpense}
          onJumpToCashDesk={onJumpToCashDesk}
          onNotify={onNotify}
        />
      )}
    </div>
  );
});
