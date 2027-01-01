import React, { useEffect, useMemo, useState } from 'react';
import {
  Bug,
  Check,
  CheckCircle2,
  Clock,
  Inbox,
  Lightbulb,
  Mail,
  MessageSquarePlus,
  Palette,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  SUGGESTION_CATEGORY_META,
  SUGGESTION_LIMITS,
  SUGGESTION_STATUS_META,
  type AppSuggestionRecord,
  type Branch,
  type SuggestionCategory,
  type SuggestionStatus,
} from '../types/bizu';
import { CURRENT_APP_VERSION } from '../utils/appUpdater';
import {
  checkProductionBridgeHealth,
  loadProductionBridgeConfig,
  notifyCreatorSuggestionViaBridge,
} from '../utils/productionBridge';
import {
  CREATOR_SUPPORT_EMAIL,
  buildSuggestionMailtoHref,
  createAppSuggestion,
  deleteAppSuggestion,
  detectClientPlatformInfo,
  markSuggestionEmailDispatched,
  subscribeAllSuggestionsAdmin,
  subscribeMySuggestions,
  updateAppSuggestionAdmin,
} from '../services/suggestionsService';

interface Props {
  uid: string;
  userEmail: string;
  userDisplayName: string;
  activeBranch: Branch | null;
  isAdmin: boolean;
}

const CATEGORY_ORDER: SuggestionCategory[] = [
  'nueva_funcion',
  'mejora',
  'error',
  'diseno',
  'otro',
];

const STATUS_ORDER: SuggestionStatus[] = [
  'recibida',
  'en_revision',
  'implementada',
  'descartada',
];

function formatSuggestionTimestamp(record: AppSuggestionRecord): string {
  const date = record.createdAt?.toDate?.();
  if (!date) return 'Reciente';
  try {
    return date.toLocaleString('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function getStatusBadgeClasses(status: SuggestionStatus): string {
  const tone = SUGGESTION_STATUS_META[status]?.tone ?? 'info';
  if (tone === 'ok') {
    return 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]';
  }
  if (tone === 'warn') {
    return 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]';
  }
  if (tone === 'muted') {
    return 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border-[var(--border-subtle)]';
  }
  return 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border-[var(--accent-primary)]/30';
}

function CategoryIcon({ category, className }: { category: SuggestionCategory; className?: string }) {
  if (category === 'nueva_funcion') return <Sparkles className={className} />;
  if (category === 'mejora') return <Lightbulb className={className} />;
  if (category === 'error') return <Bug className={className} />;
  if (category === 'diseno') return <Palette className={className} />;
  return <MessageSquarePlus className={className} />;
}

export function SuggestionsPanel({
  uid,
  userEmail,
  userDisplayName,
  activeBranch,
  isAdmin,
}: Props) {
  const [activeSubTab, setActiveSubTab] = useState<'form' | 'inbox'>(isAdmin ? 'inbox' : 'form');

  // Form states
  const [category, setCategory] = useState<SuggestionCategory>('mejora');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastSubmitted, setLastSubmitted] = useState<{
    id: string;
    emailDelivered: boolean;
    mailtoHref: string;
  } | null>(null);

  // Subscriptions
  const [mySuggestions, setMySuggestions] = useState<AppSuggestionRecord[]>([]);
  const [allSuggestions, setAllSuggestions] = useState<AppSuggestionRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  // Admin inbox filter & inline edit states
  const [statusFilter, setStatusFilter] = useState<SuggestionStatus | 'todas'>('todas');
  const [categoryFilter, setCategoryFilter] = useState<SuggestionCategory | 'todas'>('todas');
  const [searchQuery, setSearchQuery] = useState('');
  const [draftEdits, setDraftEdits] = useState<
    Record<string, { status: SuggestionStatus; adminNote: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedFeedbackId, setSavedFeedbackId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Server email-forwarding status detection
  const [emailBridgeStatus, setEmailBridgeStatus] = useState<{
    checked: boolean;
    configured: boolean;
    provider: string;
  }>({ checked: false, configured: false, provider: 'none' });

  const platformInfo = useMemo(() => detectClientPlatformInfo(), []);

  useEffect(() => {
    if (!uid) {
      setLoadingList(false);
      return;
    }
    setLoadingList(true);
    setListError(null);

    if (isAdmin) {
      const unsub = subscribeAllSuggestionsAdmin(
        (items) => {
          setAllSuggestions(items);
          setMySuggestions(items.filter((i) => i.ownerId === uid));
          setLoadingList(false);
        },
        () => {
          setListError('No se pudo cargar la bandeja de sugerencias en este momento.');
          setLoadingList(false);
        },
      );
      return () => unsub();
    }

    const unsub = subscribeMySuggestions(
      uid,
      (items) => {
        setMySuggestions(items);
        setLoadingList(false);
      },
      () => {
        setListError('No se pudo cargar tu historial de sugerencias.');
        setLoadingList(false);
      },
    );
    return () => unsub();
  }, [uid, isAdmin]);

  useEffect(() => {
    let active = true;
    checkProductionBridgeHealth(loadProductionBridgeConfig())
      .then((res) => {
        if (!active) return;
        setEmailBridgeStatus({
          checked: true,
          configured: Boolean(res.ok && res.capabilities?.suggestionsEmailConfigured),
          provider: res.capabilities?.suggestionsEmailProvider || 'none',
        });
      })
      .catch(() => {
        if (!active) return;
        setEmailBridgeStatus({ checked: true, configured: false, provider: 'none' });
      });
    return () => {
      active = false;
    };
  }, []);

  const unreadCount = useMemo(
    () => allSuggestions.filter((item) => item.status === 'recibida').length,
    [allSuggestions],
  );

  const adminStats = useMemo(() => {
    let recibidas = 0;
    let enRevision = 0;
    let implementadas = 0;
    for (const item of allSuggestions) {
      if (item.status === 'recibida') recibidas += 1;
      else if (item.status === 'en_revision') enRevision += 1;
      else if (item.status === 'implementada') implementadas += 1;
    }
    return { total: allSuggestions.length, recibidas, enRevision, implementadas };
  }, [allSuggestions]);

  const filteredAdminSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allSuggestions.filter((item) => {
      if (statusFilter !== 'todas' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'todas' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.subject.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        item.senderName.toLowerCase().includes(q) ||
        item.senderEmail.toLowerCase().includes(q) ||
        item.branchName.toLowerCase().includes(q)
      );
    });
  }, [allSuggestions, statusFilter, categoryFilter, searchQuery]);

  async function handleSubmitSuggestion(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setLastSubmitted(null);

    if (!uid) {
      setFormError('Inicia sesión verificada para enviar una sugerencia.');
      return;
    }
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    if (cleanSubject.length < SUGGESTION_LIMITS.SUBJECT_MIN) {
      setFormError(`Escribe un asunto de al menos ${SUGGESTION_LIMITS.SUBJECT_MIN} caracteres.`);
      return;
    }
    if (cleanMessage.length < SUGGESTION_LIMITS.MESSAGE_MIN) {
      setFormError(`Describe tu idea o reporte con al menos ${SUGGESTION_LIMITS.MESSAGE_MIN} caracteres.`);
      return;
    }

    setSubmitting(true);
    try {
      const { id, payload } = await createAppSuggestion({
        uid,
        senderName: userDisplayName || userEmail || 'Usuario POS & Data',
        senderEmail: userEmail || '',
        branchName: activeBranch?.name || '',
        category,
        subject: cleanSubject,
        message: cleanMessage,
        appVersion: CURRENT_APP_VERSION,
        platformInfo,
      });

      let emailDelivered = false;
      const notifyRes = await notifyCreatorSuggestionViaBridge({
        suggestionId: id,
        category: payload.category,
        subject: payload.subject,
        message: payload.message,
        senderName: payload.senderName,
        senderEmail: payload.senderEmail,
        branchName: payload.branchName,
        appVersion: payload.appVersion,
        platformInfo: payload.platformInfo,
      });

      if (notifyRes.ok && notifyRes.delivered) {
        emailDelivered = true;
        await markSuggestionEmailDispatched(id);
      }

      const mailtoHref = buildSuggestionMailtoHref({
        category: payload.category,
        subject: payload.subject,
        message: payload.message,
        senderName: payload.senderName,
        senderEmail: payload.senderEmail,
        branchName: payload.branchName,
        appVersion: payload.appVersion,
        platformInfo: payload.platformInfo,
        suggestionId: id,
      });

      setLastSubmitted({ id, emailDelivered, mailtoHref });
      setSubject('');
      setMessage('');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'No se pudo enviar tu sugerencia. Intenta de nuevo.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  function getItemDraft(item: AppSuggestionRecord): { status: SuggestionStatus; adminNote: string } {
    return (
      draftEdits[item.id] ?? {
        status: item.status,
        adminNote: item.adminNote,
      }
    );
  }

  function setItemDraft(
    item: AppSuggestionRecord,
    patch: Partial<{ status: SuggestionStatus; adminNote: string }>,
  ) {
    setDraftEdits((prev) => ({
      ...prev,
      [item.id]: {
        status: patch.status ?? prev[item.id]?.status ?? item.status,
        adminNote: patch.adminNote ?? prev[item.id]?.adminNote ?? item.adminNote,
      },
    }));
  }

  async function handleSaveAdminTriage(item: AppSuggestionRecord) {
    const draft = getItemDraft(item);
    setSavingId(item.id);
    setSavedFeedbackId(null);
    try {
      await updateAppSuggestionAdmin(item.id, draft);
      setDraftEdits((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setSavedFeedbackId(item.id);
      window.setTimeout(() => {
        setSavedFeedbackId((curr) => (curr === item.id ? null : curr));
      }, 2400);
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'No se pudieron guardar los cambios en esta sugerencia.',
      );
    } finally {
      setSavingId(null);
    }
  }

  async function handleDeleteSuggestion(id: string) {
    setDeletingId(id);
    try {
      await deleteAppSuggestion(id);
      setConfirmDeleteId(null);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'No se pudo eliminar la sugerencia.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header + Sub-tabs (Admin sees both Creator Inbox & Form) */}
      <div className="bizu-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
              <MessageSquarePlus className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
              <span>Buzón de Sugerencias y Mejoras</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Envía ideas, mejoras o reportes directo al creador de POS &amp; Data. Todo se guarda en la nube con seguimiento de estado.
            </p>
          </div>
          {isAdmin && (
            <div className="inline-flex rounded-xl p-1 bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setActiveSubTab('inbox')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeSubTab === 'inbox'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Inbox className="w-3.5 h-3.5" />
                <span>Bandeja Admin</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-black/25 text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('form')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeSubTab === 'form'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Formulario</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* FORMULARIO DE SUGERENCIAS */}
      {(!isAdmin || activeSubTab === 'form') && (
        <div className="space-y-4">
          <form onSubmit={handleSubmitSuggestion} className="bizu-card p-5 space-y-4">
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                ¿Sobre qué nos escribes?
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {CATEGORY_ORDER.map((catId) => {
                  const meta = SUGGESTION_CATEGORY_META[catId];
                  const selected = category === catId;
                  return (
                    <button
                      key={catId}
                      type="button"
                      onClick={() => setCategory(catId)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        selected
                          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)]/40'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <CategoryIcon
                          category={catId}
                          className={`w-3.5 h-3.5 shrink-0 ${
                            selected ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                          }`}
                        />
                        <span className="text-xs font-bold truncate">{meta.label}</span>
                      </div>
                      <p className="text-[10px] text-[var(--text-muted)] mt-1 leading-snug line-clamp-2">
                        {meta.hint}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="suggestion-subject"
                  className="text-xs font-semibold text-[var(--text-primary)]"
                >
                  Asunto breve
                </label>
                <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                  {subject.length}/{SUGGESTION_LIMITS.SUBJECT_MAX}
                </span>
              </div>
              <input
                id="suggestion-subject"
                type="text"
                value={subject}
                maxLength={SUGGESTION_LIMITS.SUBJECT_MAX}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ej. Agregar filtro por mesero en el corte o reportar detalle en ticket 80mm"
                className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-xl"
                required
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="suggestion-message"
                  className="text-xs font-semibold text-[var(--text-primary)]"
                >
                  Cuéntanos el detalle
                </label>
                <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                  {message.length}/{SUGGESTION_LIMITS.MESSAGE_MAX}
                </span>
              </div>
              <textarea
                id="suggestion-message"
                rows={4}
                value={message}
                maxLength={SUGGESTION_LIMITS.MESSAGE_MAX}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe qué te gustaría mejorar o qué ocurrió, en qué pantalla estabas y cómo ayudaría a tu negocio..."
                className="bizu-input w-full px-3.5 py-2.5 text-sm rounded-xl resize-y"
                required
              />
            </div>

            {/* Automatic diagnostic context */}
            <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
              <span>
                Se adjunta automáticamente: <strong className="text-[var(--text-secondary)]">v{CURRENT_APP_VERSION}</strong>
                {activeBranch?.name ? ` · ${activeBranch.name}` : ''} · {platformInfo}
              </span>
              {userEmail && (
                <span className="font-mono-num truncate max-w-[240px]">{userEmail}</span>
              )}
            </div>

            {formError && (
              <div className="rounded-xl px-3.5 py-2.5 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)] border border-[var(--status-danger-border)]">
                {formError}
              </div>
            )}

            {lastSubmitted && (
              <div className="rounded-xl p-3.5 bg-[var(--status-ok-bg)] border border-[var(--status-ok-border)] space-y-2">
                <div className="flex items-start gap-2 text-xs text-[var(--status-ok)] font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p>
                      ¡Gracias! Tu sugerencia quedó guardada en la bandeja del creador.
                      {lastSubmitted.emailDelivered
                        ? ' También se envió copia automática al correo del creador.'
                        : ''}
                    </p>
                  </div>
                </div>
                {!lastSubmitted.emailDelivered && (
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <a
                      href={lastSubmitted.mailtoHref}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50 transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      <span>Enviar también copia desde mi correo ({CREATOR_SUPPORT_EMAIL})</span>
                    </a>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-[var(--text-muted)]">
                Tu mensaje llega directo a la bandeja de Firebase del creador
                {emailBridgeStatus.configured ? ' y con copia automática a su correo.' : '.'}
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="bizu-btn-primary px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Enviando sugerencia...' : 'Enviar sugerencia'}</span>
              </button>
            </div>
          </form>

          {/* HISTORIAL DEL USUARIO */}
          <div className="bizu-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Mis sugerencias enviadas ({mySuggestions.length})
              </h3>
              <span className="text-[11px] text-[var(--text-muted)]">
                Seguimiento en tiempo real
              </span>
            </div>

            {loadingList ? (
              <p className="text-xs text-[var(--text-muted)] py-3">Cargando sugerencias...</p>
            ) : mySuggestions.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-3">
                Aún no has enviado sugerencias desde esta cuenta. Cuando envíes una, podrás ver aquí su estado y respuesta.
              </p>
            ) : (
              <div className="space-y-2.5">
                {mySuggestions.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-xl p-3.5 bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border ${getStatusBadgeClasses(item.status)}`}
                        >
                          {SUGGESTION_STATUS_META[item.status].label}
                        </span>
                        <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                          {SUGGESTION_CATEGORY_META[item.category].label}
                        </span>
                        <h4 className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                          {item.subject}
                        </h4>
                      </div>
                      <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                        {formatSuggestionTimestamp(item)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                      {item.message}
                    </p>
                    {item.adminNote && (
                      <div className="rounded-lg px-3 py-2 bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)]/25 text-xs text-[var(--text-primary)]">
                        <span className="font-bold text-[var(--accent-primary)]">
                          Respuesta del creador:{' '}
                        </span>
                        <span className="whitespace-pre-wrap">{item.adminNote}</span>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* BANDEJA DE ENTRADA DEL CREADOR / ADMINISTRADOR */}
      {isAdmin && activeSubTab === 'inbox' && (
        <div className="space-y-4">
          {/* Email forwarding status & quick setup info */}
          <div className="bizu-card p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  Copia automática a tu correo ({CREATOR_SUPPORT_EMAIL})
                </span>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border ${
                  emailBridgeStatus.configured
                    ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
                    : 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]'
                }`}
              >
                {emailBridgeStatus.configured
                  ? `Activa (${emailBridgeStatus.provider})`
                  : 'Pendiente de llave en servidor'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Todas las sugerencias ya llegan en tiempo real a esta bandeja de Firebase. Para recibir también copia automática por correo al instante, define en tu servidor una de estas variables de entorno:{' '}
              <code className="px-1 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-primary)]">
                RESEND_API_KEY
              </code>
              ,{' '}
              <code className="px-1 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-primary)]">
                WEB3FORMS_ACCESS_KEY
              </code>{' '}
              o{' '}
              <code className="px-1 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-primary)]">
                FORMSPREE_ENDPOINT
              </code>{' '}
              (con{' '}
              <code className="px-1 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-primary)]">
                SUGGESTIONS_TO_EMAIL
              </code>
              ).
            </p>
          </div>

          {/* KPI Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bizu-card p-3.5">
              <p className="text-[11px] text-[var(--text-muted)]">Total recibidas</p>
              <p className="font-mono-num text-xl font-bold text-[var(--text-primary)] mt-0.5">
                {adminStats.total}
              </p>
            </div>
            <div className="bizu-card p-3.5">
              <p className="text-[11px] text-[var(--accent-primary)] font-semibold">Nuevas / Sin revisar</p>
              <p className="font-mono-num text-xl font-bold text-[var(--accent-primary)] mt-0.5">
                {adminStats.recibidas}
              </p>
            </div>
            <div className="bizu-card p-3.5">
              <p className="text-[11px] text-[var(--status-warn)] font-semibold">En revisión</p>
              <p className="font-mono-num text-xl font-bold text-[var(--status-warn)] mt-0.5">
                {adminStats.enRevision}
              </p>
            </div>
            <div className="bizu-card p-3.5">
              <p className="text-[11px] text-[var(--status-ok)] font-semibold">Implementadas</p>
              <p className="font-mono-num text-xl font-bold text-[var(--status-ok)] mt-0.5">
                {adminStats.implementadas}
              </p>
            </div>
          </div>

          {/* Filters */}
          <div className="bizu-card p-4 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por asunto, mensaje, correo o sucursal..."
                className="bizu-input w-full pl-9 pr-3 py-2 text-xs rounded-xl"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as SuggestionStatus | 'todas')}
              className="bizu-input px-3 py-2 text-xs rounded-xl"
              aria-label="Filtrar por estado"
            >
              <option value="todas">Todos los estados</option>
              {STATUS_ORDER.map((st) => (
                <option key={st} value={st}>
                  {SUGGESTION_STATUS_META[st].label}
                </option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as SuggestionCategory | 'todas')}
              className="bizu-input px-3 py-2 text-xs rounded-xl"
              aria-label="Filtrar por categoría"
            >
              <option value="todas">Todas las categorías</option>
              {CATEGORY_ORDER.map((cat) => (
                <option key={cat} value={cat}>
                  {SUGGESTION_CATEGORY_META[cat].label}
                </option>
              ))}
            </select>
          </div>

          {listError && (
            <div className="rounded-xl px-4 py-3 text-xs bg-[var(--status-danger-bg)] text-[var(--status-danger)] border border-[var(--status-danger-border)]">
              {listError}
            </div>
          )}

          {/* Suggestions Inbox List */}
          {loadingList ? (
            <div className="bizu-card p-6 text-center text-xs text-[var(--text-muted)]">
              Cargando bandeja de sugerencias...
            </div>
          ) : filteredAdminSuggestions.length === 0 ? (
            <div className="bizu-card p-8 text-center space-y-2">
              <Inbox className="w-8 h-8 text-[var(--text-muted)] mx-auto opacity-60" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                No hay sugerencias en esta vista
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Cuando tus usuarios envíen ideas o reportes desde Configuración → Sugerencias, aparecerán aquí automáticamente.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAdminSuggestions.map((item) => {
                const draft = getItemDraft(item);
                const isDirty =
                  draft.status !== item.status || draft.adminNote !== item.adminNote;
                const isSaving = savingId === item.id;
                const justSaved = savedFeedbackId === item.id;
                const validReplyEmail =
                  item.senderEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.senderEmail);

                return (
                  <article key={item.id} className="bizu-card p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border ${getStatusBadgeClasses(item.status)}`}
                          >
                            {SUGGESTION_STATUS_META[item.status].label}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                            <CategoryIcon category={item.category} className="w-3 h-3" />
                            <span>{SUGGESTION_CATEGORY_META[item.category].label}</span>
                          </span>
                          {item.emailDispatched && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-[var(--status-ok-bg)] text-[var(--status-ok)] border border-[var(--status-ok-border)]">
                              <Mail className="w-3 h-3" />
                              <span>Copia correo</span>
                            </span>
                          )}
                        </div>
                        <h3 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)] break-words">
                          {item.subject}
                        </h3>
                        <p className="text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <strong className="text-[var(--text-secondary)]">{item.senderName}</strong>
                          {item.senderEmail && <span>· {item.senderEmail}</span>}
                          {item.branchName && <span>· {item.branchName}</span>}
                          <span>· v{item.appVersion}</span>
                          {item.platformInfo && <span>· {item.platformInfo}</span>}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono-num text-[var(--text-muted)] shrink-0">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{formatSuggestionTimestamp(item)}</span>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed bg-[var(--bg-subtle)] rounded-xl p-3 border border-[var(--border-subtle)]">
                      {item.message}
                    </p>

                    {/* Admin triage controls */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-1">
                      <div className="md:col-span-3 space-y-1">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          Estado
                        </label>
                        <select
                          value={draft.status}
                          onChange={(e) =>
                            setItemDraft(item, { status: e.target.value as SuggestionStatus })
                          }
                          className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                        >
                          {STATUS_ORDER.map((st) => (
                            <option key={st} value={st}>
                              {SUGGESTION_STATUS_META[st].label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-9 space-y-1">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          Nota / respuesta visible para el usuario
                        </label>
                        <input
                          type="text"
                          value={draft.adminNote}
                          maxLength={SUGGESTION_LIMITS.ADMIN_NOTE_MAX}
                          onChange={(e) => setItemDraft(item, { adminNote: e.target.value })}
                          placeholder="Ej. ¡Gracias! Lo incluiremos en el siguiente parche."
                          className="bizu-input w-full px-3 py-2 text-xs rounded-xl"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {validReplyEmail && (
                          <a
                            href={`mailto:${encodeURIComponent(item.senderEmail)}?subject=${encodeURIComponent(`Re: [POS & Data] ${item.subject}`)}`}
                            className="bizu-btn-secondary px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>Responder por correo</span>
                          </a>
                        )}
                        {confirmDeleteId === item.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => handleDeleteSuggestion(item.id)}
                              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[var(--status-danger)] text-white cursor-pointer disabled:opacity-60"
                            >
                              {deletingId === item.id ? 'Eliminando...' : 'Confirmar borrado'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="bizu-btn-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Eliminar</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {justSaved && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--status-ok)]">
                            <Check className="w-3.5 h-3.5" />
                            <span>Guardado</span>
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={!isDirty || isSaving}
                          onClick={() => handleSaveAdminTriage(item)}
                          className="bizu-btn-primary px-4 py-1.5 rounded-lg text-xs font-bold disabled:opacity-45 cursor-pointer"
                        >
                          {isSaving ? 'Guardando...' : 'Guardar respuesta'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
