import { useEffect, useState } from 'react';
import { sendEmailVerification, signOut, type User } from 'firebase/auth';
import { CheckCircle2, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { auth } from '../firebase';
import { BizuBrandMark } from './BizuMinimalIcons';

interface Props {
  user: User;
  onVerified: () => void;
}

export function EmailVerificationScreen({ user, onVerified }: Props) {
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const silentCheck = async () => {
      try {
        await user.reload();
        if (!active || !auth.currentUser?.emailVerified) return;
        const tokenRes = await user.getIdTokenResult(true);
        if (active && tokenRes.claims.email_verified === true) {
          await new Promise((resolve) => setTimeout(resolve, 350));
          if (active) onVerified();
        }
      } catch {
        // Silent background check — ignore transient errors
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void silentCheck();
      }
    };
    const handleFocus = () => {
      void silentCheck();
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      active = false;
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user, onVerified]);

  async function handleCheckVerified() {
    setChecking(true);
    setError(null);
    setFeedback(null);
    try {
      await user.reload();
      const tokenRes = await user.getIdTokenResult(true);
      if (auth.currentUser?.emailVerified && tokenRes.claims.email_verified === true) {
        // Give Firestore's internal auth credentials provider a brief moment to apply the refreshed JWT
        await new Promise((resolve) => setTimeout(resolve, 350));
        onVerified();
      } else {
        setError(
          'Tu correo todavía no aparece verificado. Abre el enlace que enviamos a tu bandeja de entrada (o carpeta de spam) y vuelve a presionar este botón.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo comprobar la verificación.');
    } finally {
      setChecking(false);
    }
  }

  async function handleResend() {
    setResending(true);
    setError(null);
    setFeedback(null);
    try {
      await sendEmailVerification(user);
      setFeedback('Enviamos un nuevo correo de verificación. Revisa tu bandeja de entrada o spam.');
    } catch {
      setError('Espera un minuto antes de solicitar otro correo de verificación.');
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="min-h-screen bg-transparent relative z-10 text-[var(--text-primary)] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-md bizu-card rounded-2xl p-8 space-y-6 text-center">
        <div className="w-12 h-12 rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] flex items-center justify-center mx-auto">
          <MailCheck className="w-6 h-6" />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)]">
            <BizuBrandMark className="w-4 h-4 text-[var(--text-primary)]" />
            <span>POS &amp; Data</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            Verifica tu correo
          </h1>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Para proteger tu base de datos y sincronizarla entre tu PC y tu celular, enviamos un enlace de confirmación a{' '}
            <strong className="text-[var(--text-primary)]">{user.email}</strong>.
          </p>
        </div>

        {feedback && (
          <div className="p-3 rounded-xl bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] text-xs text-[var(--status-ok)]">
            {feedback}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-xs text-[var(--status-danger)]"
          >
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheckVerified()}
            className="bizu-btn-primary w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold disabled:opacity-60 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{checking ? 'Comprobando...' : 'Ya verifiqué mi correo (Entrar)'}</span>
          </button>

          <button
            type="button"
            disabled={resending}
            onClick={() => void handleResend()}
            className="bizu-btn-secondary w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{resending ? 'Reenviando...' : 'Reenviar enlace de verificación'}</span>
          </button>
        </div>

        <div className="pt-4 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar sesión o usar otra cuenta</span>
          </button>
        </div>
      </div>
    </div>
  );
}
