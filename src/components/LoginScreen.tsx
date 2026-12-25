import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Smartphone,
  User,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { LIMITS } from '../types/bizu';
import { BizuBrandMark } from './BizuMinimalIcons';
import { PWAInstallButton } from './PWAInstallButton';

interface Props {
  linkedBranchHint?: string | null;
  onBackToHome?: () => void;
  onProfileUpdated?: () => void;
}

type AuthMode = 'login' | 'register';

function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return 'El acceso con correo y contraseña aún no está activado en Firebase Console (Authentication → Sign-in method → Email/Password). Mientras lo activas, puedes entrar ahora mismo con Google y configurar tus sucursales dentro de la cuenta.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos. Verifica tus datos e intenta de nuevo.';
    case 'auth/email-already-in-use':
      return 'Ya existe una cuenta registrada con ese correo. Cambia a "Iniciar sesión".';
    case 'auth/weak-password':
      return 'La contraseña de la cuenta debe tener al menos 6 caracteres.';
    case 'auth/invalid-email':
      return 'Escribe una dirección de correo electrónico válida.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos seguidos. Espera un momento antes de volver a intentar.';
    case 'auth/popup-closed-by-user':
      return 'Se cerró la ventana de Google antes de completar el acceso.';
    case 'auth/unauthorized-domain':
      return 'Este dominio o app local aún no está autorizado en Firebase Console (Authentication → Settings → Authorized domains).';
    case 'auth/network-request-failed':
      return 'Sin conexión a internet para validar el acceso. Revisa tu red e intenta de nuevo.';
    default:
      return err instanceof Error ? err.message : 'No se pudo completar la autenticación.';
  }
}

export function LoginScreen({ linkedBranchHint, onBackToHome, onProfileUpdated }: Props) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Ingresa tu correo electrónico.');
      return;
    }

    if (mode === 'register') {
      if (!fullName.trim()) {
        setError('Escribe tu Nombre Completo.');
        return;
      }
      if (password.length < 6) {
        setError('La contraseña de la cuenta debe tener al menos 6 caracteres.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, {
          displayName: fullName.trim().slice(0, LIMITS.NAME_MAX),
        });
        onProfileUpdated?.();
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // If verification email rate-limits, EmailVerificationScreen allows resending
        }
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      const isCapacitorNative =
        typeof window !== 'undefined' &&
        Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
      if (
        isCapacitorNative &&
        (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setError(mapFirebaseAuthError(redirectErr));
          return;
        }
      }
      setError(mapFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-transparent relative z-10 text-[var(--text-primary)] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bizu-card rounded-2xl overflow-hidden">
        {/* Left brand panel */}
        <aside className="lg:col-span-5 bg-[var(--bg-sidebar)] text-[var(--text-sidebar)] p-8 sm:p-10 flex flex-col justify-between gap-8 border-b lg:border-b-0 lg:border-r border-[var(--border-sidebar)]">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <BizuBrandMark className="w-11 h-11 text-[var(--text-sidebar)] shrink-0" />
              <div>
                <h1 className="font-brand-cyber text-xl text-[var(--text-sidebar)] leading-none">
                  BizuApp
                </h1>
                <p className="font-mono-num text-xs text-[var(--accent-secondary)] mt-1">
                  Cafe Bizu · Corte de Caja Diario
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight">
                Tu caja en Windows y tu celular, siempre enlazados.
              </h2>
              <p className="text-sm text-[var(--text-sidebar-muted)] leading-relaxed">
                Crea tu cuenta en segundos para entrar. Una vez dentro podrás crear y elegir tus sucursales, cada una protegida con su propia contraseña.
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs text-[var(--text-sidebar-muted)] pt-4 border-t border-[var(--border-sidebar)]">
            <div className="flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <span>Acceso protegido por sucursal con contraseña cifrada</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" />
              <span>Base de datos local en PC enlazada en vivo con Android</span>
            </div>
            <div className="pt-2">
              <PWAInstallButton />
            </div>
          </div>
        </aside>

        {/* Right auth form */}
        <section className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center space-y-6">
          {onBackToHome && (
            <div>
              <button
                type="button"
                onClick={onBackToHome}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--accent-primary)] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Volver al inicio</span>
              </button>
            </div>
          )}
          {linkedBranchHint && (
            <div className="p-3.5 rounded-xl bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)]/40 text-xs text-[var(--text-primary)] flex items-center gap-2.5">
              <Smartphone className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <span>
                Enlace desde PC detectado. Inicia sesión con tu cuenta de Cafe Bizu para abrir la sucursal vinculada.
              </span>
            </div>
          )}

          {/* Mode tabs */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Crear cuenta
            </button>
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Nombre Completo
                </label>
                <div className="flex items-center bizu-input rounded-xl overflow-hidden focus-within:border-[var(--accent-primary)]">
                  <span className="pl-3.5 text-[var(--text-muted)]">
                    <User className="w-4 h-4" />
                  </span>
                  <input
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    maxLength={LIMITS.NAME_MAX}
                    placeholder="Ej. Ana López"
                    className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none"
                    required
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Correo electrónico
              </label>
              <div className="flex items-center bizu-input rounded-xl overflow-hidden focus-within:border-[var(--accent-primary)]">
                <span className="pl-3.5 text-[var(--text-muted)]">
                  <Mail className="w-4 h-4" />
                </span>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="correo@cafebizu.com"
                  className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Contraseña
              </label>
              <div className="flex items-center bizu-input rounded-xl overflow-hidden focus-within:border-[var(--accent-primary)]">
                <span className="pl-3.5 text-[var(--text-muted)]">
                  <Lock className="w-4 h-4" />
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="px-3 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-xs text-[var(--status-danger)] leading-relaxed"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="bizu-btn-primary w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold disabled:opacity-60 cursor-pointer"
            >
              <span>
                {loading
                  ? mode === 'login'
                    ? 'Iniciando sesión...'
                    : 'Creando cuenta...'
                  : mode === 'login'
                    ? 'Entrar a BizuApp'
                    : 'Crear cuenta'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="relative flex items-center justify-center">
            <div className="w-full border-t border-[var(--border-subtle)]" />
            <span className="px-3 text-[11px] text-[var(--text-muted)] bg-[var(--bg-surface)] whitespace-nowrap">
              o acceso rápido
            </span>
            <div className="w-full border-t border-[var(--border-subtle)]" />
          </div>

          <button
            type="button"
            onClick={() => void handleGoogleLogin()}
            disabled={loading || googleLoading}
            className="bizu-btn-secondary w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl text-xs font-semibold disabled:opacity-60 cursor-pointer"
          >
            <span>
              {googleLoading ? 'Conectando con Google...' : 'Continuar con cuenta de Google'}
            </span>
          </button>
        </section>
      </div>
    </div>
  );
}
