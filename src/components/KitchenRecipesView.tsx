import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Edit3,
  Flame,
  Package,
  Play,
  Plus,
  Printer,
  Save,
  Search,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  LIMITS,
  PREP_STATUS_LABELS,
  parsePrepTicketItems,
  parseProductRecipe,
  type Branch,
  type PrepTicketItemSnapshot,
  type PrepTicketRecord,
  type PrepTicketStatus,
  type Product,
  type RecipeIngredientItem,
} from '../types/bizu';
import { playActionChime, type AppPreferences } from '../utils/appPreferences';
import { formatCurrency, getCurrentHHMM, roundMoney } from '../utils/calculations';

export interface KitchenRecipeSheetMeta {
  prepMinutes: number;
  servings: string;
  station: string;
  difficulty: 'Fácil' | 'Media' | 'Avanzada';
  steps: string[];
  chefNotes: string;
  allergens: string;
}

const DEFAULT_RECIPE_META: KitchenRecipeSheetMeta = {
  prepMinutes: 10,
  servings: '1 porción',
  station: 'Cocina',
  difficulty: 'Fácil',
  steps: [],
  chefNotes: '',
  allergens: '',
};

const RECIPE_SHEETS_STORAGE_PREFIX = 'bizu_kitchen_recipe_sheets_v1_';

function loadRecipeSheetsMap(branchId: string): Record<string, KitchenRecipeSheetMeta> {
  try {
    const raw = localStorage.getItem(`${RECIPE_SHEETS_STORAGE_PREFIX}${branchId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<KitchenRecipeSheetMeta>>;
    const result: Record<string, KitchenRecipeSheetMeta> = {};
    for (const [id, v] of Object.entries(parsed)) {
      if (!v || typeof v !== 'object') continue;
      result[id] = {
        prepMinutes:
          typeof v.prepMinutes === 'number' && Number.isFinite(v.prepMinutes) && v.prepMinutes >= 0
            ? Math.round(v.prepMinutes)
            : 10,
        servings: typeof v.servings === 'string' && v.servings.trim() ? v.servings.slice(0, 40) : '1 porción',
        station: typeof v.station === 'string' && v.station.trim() ? v.station.slice(0, 32) : 'Cocina',
        difficulty:
          v.difficulty === 'Fácil' || v.difficulty === 'Media' || v.difficulty === 'Avanzada'
            ? v.difficulty
            : 'Fácil',
        steps: Array.isArray(v.steps)
          ? v.steps.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 20)
          : [],
        chefNotes: typeof v.chefNotes === 'string' ? v.chefNotes.slice(0, 400) : '',
        allergens: typeof v.allergens === 'string' ? v.allergens.slice(0, 140) : '',
      };
    }
    return result;
  } catch {
    return {};
  }
}

function saveRecipeSheetsMap(branchId: string, map: Record<string, KitchenRecipeSheetMeta>): void {
  try {
    localStorage.setItem(`${RECIPE_SHEETS_STORAGE_PREFIX}${branchId}`, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function getNextPrepFolio(items: { folio: string }[]): string {
  let maxNum = 0;
  for (const it of items) {
    const m = it.folio.match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `KDS-${String(maxNum + 1).padStart(3, '0')}`;
}

function getElapsedMinutes(createdTime: string, nowDate: Date): number {
  const m = createdTime.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 0;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const createdTotal = h * 60 + min;
  const currentTotal = nowDate.getHours() * 60 + nowDate.getMinutes();
  let diff = currentTotal - createdTotal;
  if (diff < -720) diff += 1440;
  return Math.max(0, diff);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface KitchenRecipesViewProps {
  activeBranch: Branch;
  businessName: string;
  prepTickets: PrepTicketRecord[];
  products: Product[];
  preferences: AppPreferences;
  onCreatePrepTicket: (params: {
    branchId: string;
    folio: string;
    accountName: string;
    customerName: string;
    station: string;
    items: PrepTicketItemSnapshot[];
    notes: string;
    createdTime: string;
  }) => Promise<void>;
  onUpdatePrepStatus: (ticketId: string, status: PrepTicketStatus) => Promise<void>;
  onDeletePrepTicket: (ticketId: string) => Promise<void>;
  onPrintPrepTicket: (ticket: PrepTicketRecord) => void;
  onUpdateProduct?: (product: Product, updates: Partial<Product>) => Promise<void>;
}

type KitchenSubTab = 'kds' | 'recetario';

export function KitchenRecipesView({
  activeBranch,
  businessName,
  prepTickets,
  products,
  preferences,
  onCreatePrepTicket,
  onUpdatePrepStatus,
  onDeletePrepTicket,
  onPrintPrepTicket,
  onUpdateProduct,
}: KitchenRecipesViewProps) {
  const [subTab, setSubTab] = useState<KitchenSubTab>('kds');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const [kdsSoundOn, setKdsSoundOn] = useState<boolean>(preferences.soundEnabled);

  // KDS state
  const stations = useMemo<string[]>(() => {
    const set = new Set<string>(['Cocina', 'Barra', 'Repostería', 'Empaque', 'General']);
    prepTickets.forEach((t) => {
      if (t.station && t.station.trim()) {
        set.add(t.station.trim());
      }
    });
    return Array.from(set);
  }, [prepTickets]);

  const [stationFilter, setStationFilter] = useState<string>('all');
  const [showDelivered, setShowDelivered] = useState(false);
  const [manualAccount, setManualAccount] = useState('');
  const [manualStation, setManualStation] = useState(stations[0] || 'Cocina');
  const [manualItemName, setManualItemName] = useState('');
  const [manualItemQty, setManualItemQty] = useState('1');
  const [manualNotes, setManualNotes] = useState('');
  const [kdsBusy, setKdsBusy] = useState(false);
  const [checkedItemsMap, setCheckedItemsMap] = useState<Record<string, boolean>>({});
  const prevPendingCountRef = useRef<number>(
    prepTickets.filter((t) => t.status === 'pendiente').length
  );

  // Recetario state
  const [recipeSheets, setRecipeSheets] = useState<Record<string, KitchenRecipeSheetMeta>>(() =>
    loadRecipeSheetsMap(activeBranch.id)
  );
  const [recipeSearch, setRecipeSearch] = useState('');
  const [recipeCategory, setRecipeCategory] = useState<string>('all');
  const [onlyWithRecipe, setOnlyWithRecipe] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [editingRecipe, setEditingRecipe] = useState(false);
  const [recipeBusy, setRecipeBusy] = useState(false);

  // Recipe editor draft state
  const [draftIngredients, setDraftIngredients] = useState<RecipeIngredientItem[]>([]);
  const [newIngProductId, setNewIngProductId] = useState('');
  const [newIngCustomName, setNewIngCustomName] = useState('');
  const [newIngQty, setNewIngQty] = useState('1');
  const [newIngUnit, setNewIngUnit] = useState('g');
  const [draftPrepMinutes, setDraftPrepMinutes] = useState('10');
  const [draftServings, setDraftServings] = useState('1 porción');
  const [draftStation, setDraftStation] = useState(stations[0] || 'Cocina');
  const [draftDifficulty, setDraftDifficulty] = useState<'Fácil' | 'Media' | 'Avanzada'>('Fácil');
  const [draftStepsText, setDraftStepsText] = useState('');
  const [draftChefNotes, setDraftChefNotes] = useState('');
  const [draftAllergens, setDraftAllergens] = useState('');

  useEffect(() => {
    setRecipeSheets(loadRecipeSheetsMap(activeBranch.id));
  }, [activeBranch.id]);

  // Update wait-time clock every 20s
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 20000);
    return () => window.clearInterval(id);
  }, []);

  // Chime when a new pending kitchen ticket arrives
  const pendingCount = useMemo(
    () => prepTickets.filter((t) => t.status === 'pendiente').length,
    [prepTickets]
  );
  useEffect(() => {
    if (pendingCount > prevPendingCountRef.current && kdsSoundOn) {
      playActionChime('cuenta');
    }
    prevPendingCountRef.current = pendingCount;
  }, [pendingCount, kdsSoundOn]);

  const showFeedback = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  // KDS metrics
  const kdsStats = useMemo(() => {
    const pending = prepTickets.filter((t) => t.status === 'pendiente');
    const preparing = prepTickets.filter((t) => t.status === 'preparando');
    const ready = prepTickets.filter((t) => t.status === 'listo');
    const delivered = prepTickets.filter((t) => t.status === 'entregado');
    const active = [...pending, ...preparing];
    const delayed = active.filter((t) => getElapsedMinutes(t.createdTime, nowTick) >= 15).length;
    return {
      pending: pending.length,
      preparing: preparing.length,
      ready: ready.length,
      delivered: delivered.length,
      activeTotal: pending.length + preparing.length + ready.length,
      delayed,
    };
  }, [prepTickets, nowTick]);

  const visibleTickets = useMemo(() => {
    return prepTickets.filter((t) => {
      if (!showDelivered && t.status === 'entregado') return false;
      if (stationFilter !== 'all' && t.station.toLowerCase() !== stationFilter.toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [prepTickets, showDelivered, stationFilter]);

  const sellableProducts = useMemo(
    () =>
      products
        .filter((p) => p.active && !p.isIngredient)
        .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)),
    [products]
  );

  const ingredientCatalog = useMemo(
    () =>
      products
        .filter((p) => p.active)
        .sort((a, b) => {
          if (Boolean(a.isIngredient) !== Boolean(b.isIngredient)) {
            return a.isIngredient ? -1 : 1;
          }
          return a.name.localeCompare(b.name);
        }),
    [products]
  );

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const recipeCategories = useMemo(() => {
    const set = new Set<string>();
    for (const p of sellableProducts) {
      if (p.category.trim()) set.add(p.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sellableProducts]);

  const filteredRecipes = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    return sellableProducts.filter((p) => {
      if (recipeCategory !== 'all' && p.category !== recipeCategory) return false;
      const ingredients = parseProductRecipe(p.recipeJson);
      const sheet = recipeSheets[p.id];
      const hasRecipe = ingredients.length > 0 || (sheet && sheet.steps.length > 0);
      if (onlyWithRecipe && !hasRecipe) return false;
      if (q) {
        const hay = `${p.name} ${p.category} ${p.sku}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sellableProducts, recipeCategory, onlyWithRecipe, recipeSearch, recipeSheets]);

  const selectedProduct = useMemo(() => {
    if (selectedProductId) {
      const found = filteredRecipes.find((p) => p.id === selectedProductId);
      if (found) return found;
    }
    return filteredRecipes[0] ?? null;
  }, [filteredRecipes, selectedProductId]);

  const selectedIngredients = useMemo(
    () => (selectedProduct ? parseProductRecipe(selectedProduct.recipeJson) : []),
    [selectedProduct]
  );

  const selectedMeta: KitchenRecipeSheetMeta = useMemo(() => {
    if (!selectedProduct) return DEFAULT_RECIPE_META;
    return recipeSheets[selectedProduct.id] ?? {
      ...DEFAULT_RECIPE_META,
      station: stations[0] || 'Cocina',
    };
  }, [selectedProduct, recipeSheets, stations]);

  const estimatedRecipeCost = useMemo(() => {
    if (!selectedProduct) return 0;
    if (selectedIngredients.length === 0) return roundMoney(selectedProduct.cost ?? 0);
    let total = 0;
    for (const item of selectedIngredients) {
      const ingProd = productById.get(item.ingredientId);
      if (ingProd && typeof ingProd.cost === 'number' && ingProd.cost > 0) {
        total += ingProd.cost * item.qty;
      }
    }
    return roundMoney(total > 0 ? total : (selectedProduct.cost ?? 0));
  }, [selectedProduct, selectedIngredients, productById]);

  const startEditingSelectedRecipe = () => {
    if (!selectedProduct) return;
    setDraftIngredients(selectedIngredients);
    setDraftPrepMinutes(String(selectedMeta.prepMinutes));
    setDraftServings(selectedMeta.servings);
    setDraftStation(selectedMeta.station || stations[0] || 'Cocina');
    setDraftDifficulty(selectedMeta.difficulty);
    setDraftStepsText(selectedMeta.steps.join('\n'));
    setDraftChefNotes(selectedMeta.chefNotes);
    setDraftAllergens(selectedMeta.allergens);
    setNewIngProductId('');
    setNewIngCustomName('');
    setNewIngQty('1');
    setNewIngUnit('g');
    setEditingRecipe(true);
  };

  const handleAddDraftIngredient = () => {
    const qty = parseFloat(newIngQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      showFeedback('err', 'Indica una cantidad válida mayor a 0.');
      return;
    }
    if (newIngProductId) {
      const ing = productById.get(newIngProductId);
      if (!ing) return;
      setDraftIngredients((prev) => [
        ...prev,
        {
          ingredientId: ing.id,
          ingredientName: ing.name,
          qty: Math.round(qty * 1000) / 1000,
          unit: (newIngUnit.trim() || ing.unitLabel || 'pz').slice(0, 20),
        },
      ]);
      setNewIngProductId('');
      setNewIngQty('1');
      return;
    }
    const customName = newIngCustomName.trim();
    if (!customName) {
      showFeedback('err', 'Selecciona un insumo del inventario o escribe el nombre del ingrediente.');
      return;
    }
    setDraftIngredients((prev) => [
      ...prev,
      {
        ingredientId: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ingredientName: customName.slice(0, 90),
        qty: Math.round(qty * 1000) / 1000,
        unit: (newIngUnit.trim() || 'pz').slice(0, 20),
      },
    ]);
    setNewIngCustomName('');
    setNewIngQty('1');
  };

  const handleSaveRecipe = async () => {
    if (!selectedProduct) return;
    setRecipeBusy(true);
    try {
      const steps = draftStepsText
        .split('\n')
        .map((s) => s.replace(/^\d+[.)]\s*/, '').trim())
        .filter(Boolean)
        .slice(0, 20);
      const nextMeta: KitchenRecipeSheetMeta = {
        prepMinutes: Math.max(0, Math.min(600, parseInt(draftPrepMinutes, 10) || 0)),
        servings: draftServings.trim().slice(0, 40) || '1 porción',
        station: draftStation.trim().slice(0, 32) || stations[0] || 'Cocina',
        difficulty: draftDifficulty,
        steps,
        chefNotes: draftChefNotes.trim().slice(0, 400),
        allergens: draftAllergens.trim().slice(0, 140),
      };
      const nextMap = { ...recipeSheets, [selectedProduct.id]: nextMeta };
      setRecipeSheets(nextMap);
      saveRecipeSheetsMap(activeBranch.id, nextMap);

      if (onUpdateProduct) {
        const serializedRecipe = draftIngredients.length > 0 ? JSON.stringify(draftIngredients) : '';
        await onUpdateProduct(selectedProduct, { recipeJson: serializedRecipe });
      }
      setEditingRecipe(false);
      showFeedback('ok', `Receta de "${selectedProduct.name}" guardada correctamente.`);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'No se pudo guardar la receta.');
    } finally {
      setRecipeBusy(false);
    }
  };

  const handlePrintRecipeCard = () => {
    if (!selectedProduct) return;
    const ingRows =
      selectedIngredients.length > 0
        ? selectedIngredients
            .map(
              (ing) =>
                `<tr><td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;font-weight:600;">${escapeHtml(
                  ing.ingredientName
                )}</td><td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;font-weight:700;">${ing.qty} ${escapeHtml(
                  ing.unit
                )}</td></tr>`
            )
            .join('')
        : '<tr><td colspan="2" style="padding:10px;color:#64748b;">Sin ingredientes registrados aún.</td></tr>';

    const stepsHtml =
      selectedMeta.steps.length > 0
        ? selectedMeta.steps
            .map(
              (step, idx) =>
                `<li style="margin-bottom:8px;line-height:1.5;"><strong>Paso ${idx + 1}:</strong> ${escapeHtml(
                  step
                )}</li>`
            )
            .join('')
        : '<li style="color:#64748b;">Sin pasos de preparación registrados.</li>';

    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Receta - ${escapeHtml(
      selectedProduct.name
    )}</title><style>
      body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;margin:28px;max-width:740px;}
      .header{border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:18px;display:flex;justify-content:space-between;align-items:flex-end;}
      .meta{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:20px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;}
      .meta div small{display:block;font-size:11px;text-transform:uppercase;color:#64748b;letter-spacing:.06em;}
      .meta div strong{font-size:14px;color:#0f172a;}
      h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:#334155;margin:18px 0 8px;}
      table{width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;}
      ol{padding-left:20px;margin:0;}
      .notes{margin-top:16px;padding:12px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:13px;}
    </style></head><body>
      <div class="header">
        <div>
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#64748b;">${escapeHtml(
            businessName || 'BizuApp'
          )} · Ficha Técnica de Cocina</div>
          <h1 style="margin:4px 0 0;font-size:24px;">${escapeHtml(selectedProduct.name)}</h1>
        </div>
        <div style="text-align:right;font-size:12px;color:#475569;">
          <div>Categoría: <strong>${escapeHtml(selectedProduct.category || 'General')}</strong></div>
          <div>Sucursal: ${escapeHtml(activeBranch.name)}</div>
        </div>
      </div>
      <div class="meta">
        <div><small>Tiempo</small><strong>${selectedMeta.prepMinutes} min</strong></div>
        <div><small>Rendimiento</small><strong>${escapeHtml(selectedMeta.servings)}</strong></div>
        <div><small>Estación</small><strong>${escapeHtml(selectedMeta.station)}</strong></div>
        <div><small>Dificultad</small><strong>${escapeHtml(selectedMeta.difficulty)}</strong></div>
      </div>
      <h2>Ingredientes (${selectedIngredients.length})</h2>
      <table><tbody>${ingRows}</tbody></table>
      <h2>Preparación Paso a Paso</h2>
      <ol>${stepsHtml}</ol>
      ${
        selectedMeta.allergens
          ? `<div class="notes" style="background:#fef2f2;border-color:#fecaca;"><strong>Alérgenos:</strong> ${escapeHtml(
              selectedMeta.allergens
            )}</div>`
          : ''
      }
      ${
        selectedMeta.chefNotes
          ? `<div class="notes"><strong>Emplatado y Notas del Chef:</strong> ${escapeHtml(
              selectedMeta.chefNotes
            )}</div>`
          : ''
      }
    </body></html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      window.setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          window.setTimeout(() => {
            if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          }, 1500);
        }
      }, 200);
    }
  };

  const handleQuickCreatePrep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualAccount.trim() || !manualItemName.trim()) {
      showFeedback('err', 'Indica el nombre de la mesa/orden y el platillo o bebida.');
      return;
    }
    const qty = Math.max(1, parseFloat(manualItemQty) || 1);
    setKdsBusy(true);
    try {
      await onCreatePrepTicket({
        branchId: activeBranch.id,
        folio: getNextPrepFolio(prepTickets),
        accountName: manualAccount.trim(),
        customerName: '',
        station: manualStation,
        items: [{ name: manualItemName.trim(), qty }],
        notes: manualNotes.trim(),
        createdTime: getCurrentHHMM(),
      });
      setManualAccount('');
      setManualItemName('');
      setManualItemQty('1');
      setManualNotes('');
      showFeedback('ok', 'Comanda enviada al monitor de cocina.');
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'Error al enviar comanda.');
    } finally {
      setKdsBusy(false);
    }
  };

  const columns: { status: PrepTicketStatus; title: string; accent: string; badgeBg: string }[] = [
    {
      status: 'pendiente',
      title: 'Pendientes',
      accent: 'text-[var(--status-warn)]',
      badgeBg: 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]',
    },
    {
      status: 'preparando',
      title: 'En Preparación',
      accent: 'text-[var(--accent-secondary)]',
      badgeBg:
        'bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border-[var(--accent-secondary-border)]',
    },
    {
      status: 'listo',
      title: 'Listas para Entregar',
      accent: 'text-[var(--status-ok)]',
      badgeBg: 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]',
    },
  ];

  const recipesWithDetailsCount = useMemo(
    () =>
      sellableProducts.filter((p) => {
        const ings = parseProductRecipe(p.recipeJson);
        const meta = recipeSheets[p.id];
        return ings.length > 0 || (meta && meta.steps.length > 0);
      }).length,
    [sellableProducts, recipeSheets]
  );

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Header + Sub-tabs */}
      <div className="bizu-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
              {subTab === 'kds' ? (
                <ChefHat className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
              ) : (
                <BookOpen className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
              )}
              <span>
                {subTab === 'kds'
                  ? 'Gestión de Cocina y Monitor KDS'
                  : 'Recetario y Fichas Técnicas de Cocina'}
              </span>
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {subTab === 'kds'
                ? 'Controla tiempos de espera en vivo, marca platillos listos por estación e imprime comandas térmicas sin precios.'
                : 'Consulta, edita e imprime recetas claras paso a paso con ingredientes, porciones, tiempos y disponibilidad de inventario.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setKdsSoundOn((v) => !v)}
              title="Activar o silenciar campana al llegar comandas nuevas"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                kdsSoundOn
                  ? 'bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border-[var(--accent-secondary-border)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border-[var(--border-subtle)]'
              }`}
            >
              {kdsSoundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{kdsSoundOn ? 'Campana Activa' : 'Silencio'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => {
              setSubTab('kds');
              setEditingRecipe(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-md border cursor-pointer ${
              subTab === 'kds'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Monitor de Cocina ({kdsStats.activeTotal} activas)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('recetario')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-md border cursor-pointer ${
              subTab === 'recetario'
                ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Recetario Visual ({recipesWithDetailsCount} recetas)</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`px-3 py-2 rounded-md border text-xs font-semibold flex items-center justify-between ${
              feedback.type === 'ok'
                ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
                : 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* ================= TAB 1: KDS ================= */}
      {subTab === 'kds' && (
        <div className="space-y-4">
          {/* Live Kitchen KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="bizu-card p-3">
              <div className="text-[11px] text-[var(--text-muted)] font-semibold">Pendientes</div>
              <div className="font-mono-num text-xl font-extrabold text-[var(--status-warn)]">
                {kdsStats.pending}
              </div>
            </div>
            <div className="bizu-card p-3">
              <div className="text-[11px] text-[var(--text-muted)] font-semibold">En Fuego / Prep</div>
              <div className="font-mono-num text-xl font-extrabold text-[var(--accent-secondary)]">
                {kdsStats.preparing}
              </div>
            </div>
            <div className="bizu-card p-3">
              <div className="text-[11px] text-[var(--text-muted)] font-semibold">Listas</div>
              <div className="font-mono-num text-xl font-extrabold text-[var(--status-ok)]">
                {kdsStats.ready}
              </div>
            </div>
            <div className="bizu-card p-3">
              <div className="text-[11px] text-[var(--text-muted)] font-semibold">Entregadas</div>
              <div className="font-mono-num text-xl font-extrabold text-[var(--text-primary)]">
                {kdsStats.delivered}
              </div>
            </div>
            <div className="bizu-card p-3 col-span-2 sm:col-span-1">
              <div className="text-[11px] text-[var(--text-muted)] font-semibold">Demoradas (+15m)</div>
              <div
                className={`font-mono-num text-xl font-extrabold ${
                  kdsStats.delayed > 0 ? 'text-[var(--status-danger)]' : 'text-[var(--text-muted)]'
                }`}
              >
                {kdsStats.delayed}
              </div>
            </div>
          </div>

          {/* Station Filter Pills + Quick Manual Comanda */}
          <form onSubmit={(e) => void handleQuickCreatePrep(e)} className="bizu-card p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStationFilter('all')}
                  className={`px-2.5 py-1 text-xs font-bold rounded-md border cursor-pointer ${
                    stationFilter === 'all'
                      ? 'bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border-[var(--accent-secondary-border)]'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  Todas las estaciones
                </button>
                {stations.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStationFilter(s)}
                    className={`px-2.5 py-1 text-xs font-bold rounded-md border cursor-pointer ${
                      stationFilter === s
                        ? 'bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border-[var(--accent-secondary-border)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDelivered}
                  onChange={(e) => setShowDelivered(e.target.checked)}
                  className="accent-[var(--accent-primary)]"
                />
                <span>Ver historial entregadas</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <input
                type="text"
                value={manualAccount}
                maxLength={LIMITS.ACCOUNT_NAME_MAX}
                onChange={(e) => setManualAccount(e.target.value)}
                placeholder="Mesa / Orden / Cliente *"
                required
                className="bizu-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-md"
              />
              <select
                value={manualStation}
                onChange={(e) => setManualStation(e.target.value)}
                className="bizu-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-md"
              >
                {stations.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input
                type="text"
                list="bizu-kitchen-products-list"
                value={manualItemName}
                maxLength={80}
                onChange={(e) => setManualItemName(e.target.value)}
                placeholder="Platillo o bebida *"
                required
                className="bizu-input sm:col-span-3 px-2.5 py-1.5 text-xs rounded-md"
              />
              <datalist id="bizu-kitchen-products-list">
                {sellableProducts.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
              <input
                type="number"
                min="1"
                step="any"
                value={manualItemQty}
                onChange={(e) => setManualItemQty(e.target.value)}
                placeholder="Cant."
                className="bizu-input sm:col-span-1 px-2 py-1.5 text-xs font-mono-num rounded-md"
              />
              <input
                type="text"
                value={manualNotes}
                maxLength={140}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Alergias / sin cebolla / urgente..."
                className="bizu-input sm:col-span-2 px-2.5 py-1.5 text-xs rounded-md"
              />
              <button
                type="submit"
                disabled={kdsBusy}
                className="bizu-btn-primary sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Enviar Comanda</span>
              </button>
            </div>
          </form>

          {/* 3-Column KDS Board with live wait-time badges and item checkoffs */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {columns.map((col) => {
              const colTickets = visibleTickets.filter((t) => t.status === col.status);
              return (
                <div key={col.status} className="bizu-card p-3 space-y-2.5 min-h-[300px]">
                  <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
                    <h2 className={`font-display text-sm font-bold uppercase tracking-wider ${col.accent}`}>
                      {col.title}
                    </h2>
                    <span
                      className={`font-mono-num text-xs font-bold px-2 py-0.5 rounded border ${col.badgeBg}`}
                    >
                      {colTickets.length}
                    </span>
                  </div>

                  {colTickets.length === 0 ? (
                    <div className="py-14 text-center text-xs text-[var(--text-muted)]">
                      Sin comandas en {col.title.toLowerCase()}.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {colTickets.map((t) => {
                        const items = parsePrepTicketItems(t.itemsJson);
                        const elapsed = getElapsedMinutes(t.createdTime, nowTick);
                        const isDelayed = col.status !== 'listo' && elapsed >= 15;
                        const isWarm = col.status !== 'listo' && elapsed >= 8 && elapsed < 15;
                        return (
                          <div
                            key={t.id}
                            className={`p-3 rounded-lg bg-[var(--bg-subtle)] border space-y-2 ${
                              isDelayed
                                ? 'border-[var(--status-danger)]'
                                : isWarm
                                  ? 'border-[var(--status-warn-border)]'
                                  : 'border-[var(--border-subtle)]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono-num text-xs font-extrabold text-[var(--accent-secondary)]">
                                    {t.folio}
                                  </span>
                                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                                    {t.station}
                                  </span>
                                </div>
                                <div className="text-sm font-bold text-[var(--text-primary)] mt-0.5">
                                  {t.accountName}
                                </div>
                                {t.customerName && (
                                  <div className="text-[11px] text-[var(--text-muted)]">
                                    {t.customerName}
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <span className="inline-flex items-center gap-1 text-[11px] font-mono-num text-[var(--text-muted)]">
                                  <Clock className="w-3 h-3" />
                                  {t.createdTime}
                                </span>
                                {col.status !== 'listo' && (
                                  <span
                                    className={`text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded border ${
                                      isDelayed
                                        ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]'
                                        : isWarm
                                          ? 'bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-[var(--status-warn-border)]'
                                          : 'bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-[var(--status-ok-border)]'
                                    }`}
                                  >
                                    {elapsed === 0 ? 'Recién' : `${elapsed} min`}
                                  </span>
                                )}
                              </div>
                            </div>

                            <ul className="space-y-1.5 pt-1.5 border-t border-[var(--border-subtle)] text-xs">
                              {items.map((it, idx) => {
                                const checkKey = `${t.id}_${idx}`;
                                const isDone = Boolean(checkedItemsMap[checkKey]);
                                const matchedProd = sellableProducts.find(
                                  (p) => p.name.toLowerCase() === it.name.toLowerCase()
                                );
                                return (
                                  <li key={idx} className="leading-snug flex items-start gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCheckedItemsMap((prev) => ({
                                          ...prev,
                                          [checkKey]: !prev[checkKey],
                                        }))
                                      }
                                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                                        isDone
                                          ? 'bg-[var(--status-ok)] border-[var(--status-ok)] text-black'
                                          : 'bg-[var(--bg-card)] border-[var(--border-strong)]'
                                      }`}
                                      aria-label={`Marcar ${it.name} listo`}
                                    >
                                      {isDone && <Check className="w-3 h-3" />}
                                    </button>
                                    <div className={`flex-1 min-w-0 ${isDone ? 'line-through opacity-55' : ''}`}>
                                      <span className="font-mono-num font-extrabold text-[var(--accent-primary)] mr-1.5">
                                        {it.qty}x
                                      </span>
                                      <span className="font-semibold text-[var(--text-primary)]">
                                        {it.name}
                                      </span>
                                      {matchedProd && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedProductId(matchedProd.id);
                                            setSubTab('recetario');
                                          }}
                                          title="Ver ficha de receta"
                                          className="ml-1.5 text-[10px] font-bold text-[var(--accent-secondary)] underline cursor-pointer"
                                        >
                                          Receta
                                        </button>
                                      )}
                                      {it.modifiersSummary && (
                                        <div className="text-[11px] text-[var(--accent-secondary)]">
                                          {it.modifiersSummary}
                                        </div>
                                      )}
                                      {it.note && (
                                        <div className="text-[11px] italic text-[var(--text-muted)]">
                                          {it.note}
                                        </div>
                                      )}
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>

                            {t.notes && (
                              <p className="text-[11px] px-2 py-1.5 rounded bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] text-[var(--status-warn)] font-semibold">
                                Nota: {t.notes}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onPrintPrepTicket(t)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer"
                                  title="Imprimir comanda térmica sin precios"
                                >
                                  <Printer className="w-3 h-3" />
                                  <span>Imprimir</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void onDeletePrepTicket(t.id)}
                                  className="p-1 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                                  aria-label={`Eliminar ${t.folio}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {t.status === 'pendiente' && (
                                <button
                                  type="button"
                                  onClick={() => void onUpdatePrepStatus(t.id, 'preparando')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] border border-[var(--accent-secondary-border)] cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>Preparar</span>
                                </button>
                              )}
                              {t.status === 'preparando' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void onUpdatePrepStatus(t.id, 'listo');
                                    if (kdsSoundOn) playActionChime('entrada');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded bg-[var(--status-ok-bg)] text-[var(--status-ok)] border border-[var(--status-ok-border)] cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>¡Listo!</span>
                                </button>
                              )}
                              {t.status === 'listo' && (
                                <button
                                  type="button"
                                  onClick={() => void onUpdatePrepStatus(t.id, 'entregado')}
                                  className="bizu-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Entregado</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {showDelivered && (
            <div className="bizu-card p-3.5 space-y-2">
              <h3 className="text-xs font-bold uppercase text-[var(--text-muted)]">
                Entregadas Recientes
              </h3>
              <div className="flex flex-wrap gap-2">
                {prepTickets
                  .filter((t) => t.status === 'entregado')
                  .slice(0, 15)
                  .map((t) => (
                    <div
                      key={t.id}
                      className="px-2.5 py-1.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs flex items-center gap-2"
                    >
                      <span className="font-mono-num font-bold text-[var(--status-ok)]">
                        {t.folio}
                      </span>
                      <span className="font-semibold text-[var(--text-primary)]">{t.accountName}</span>
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {PREP_STATUS_LABELS[t.status]} {t.completedTime}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 2: RECETARIO VISUAL ================= */}
      {subTab === 'recetario' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left column: Dish / Recipe Index */}
          <div className="lg:col-span-4 bizu-card p-3.5 space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={recipeSearch}
                onChange={(e) => setRecipeSearch(e.target.value)}
                placeholder="Buscar platillo o bebida..."
                className="bizu-input w-full pl-8 pr-3 py-2 text-xs rounded-md"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={recipeCategory}
                onChange={(e) => setRecipeCategory(e.target.value)}
                className="bizu-input flex-1 px-2.5 py-1.5 text-xs rounded-md"
              >
                <option value="all">Todas las categorías ({sellableProducts.length})</option>
                {recipeCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyWithRecipe}
                  onChange={(e) => setOnlyWithRecipe(e.target.checked)}
                  className="accent-[var(--accent-primary)]"
                />
                <span>Solo con receta</span>
              </label>
            </div>

            <div className="max-h-[540px] overflow-y-auto space-y-1.5 pr-0.5">
              {filteredRecipes.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                  No se encontraron productos. Agrega platillos en Base de Datos → Productos.
                </div>
              ) : (
                filteredRecipes.map((prod) => {
                  const ings = parseProductRecipe(prod.recipeJson);
                  const meta = recipeSheets[prod.id];
                  const isSelected = selectedProduct?.id === prod.id;
                  const hasDetail = ings.length > 0 || (meta && meta.steps.length > 0);
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => {
                        setSelectedProductId(prod.id);
                        setEditingRecipe(false);
                      }}
                      className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {prod.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                            {prod.category || 'General'} · {formatCurrency(prod.price)}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                            hasDetail
                              ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
                              : 'bg-[var(--bg-card)] text-[var(--text-muted)]'
                          }`}
                        >
                          {ings.length > 0 ? `${ings.length} ing.` : hasDetail ? 'Guía' : 'Sin receta'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right column: Editorial Recipe Card or Inline Editor */}
          <div className="lg:col-span-8">
            {!selectedProduct ? (
              <div className="bizu-card p-10 text-center space-y-2">
                <UtensilsCrossed className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
                <p className="text-sm font-bold text-[var(--text-primary)]">
                  Selecciona un platillo o bebida para ver su ficha técnica
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Podrás ver ingredientes, porciones, pasos de preparación e imprimir la receta para tu cocina.
                </p>
              </div>
            ) : editingRecipe ? (
              /* Inline Recipe Editor */
              <div className="bizu-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-secondary)]">
                      Editando Ficha de Receta
                    </div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      {selectedProduct.name}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingRecipe(false)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={recipeBusy}
                      onClick={() => void handleSaveRecipe()}
                      className="bizu-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-md cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{recipeBusy ? 'Guardando...' : 'Guardar Receta'}</span>
                    </button>
                  </div>
                </div>

                {/* Metadata grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                      Tiempo (min)
                    </span>
                    <input
                      type="number"
                      min="0"
                      max="600"
                      value={draftPrepMinutes}
                      onChange={(e) => setDraftPrepMinutes(e.target.value)}
                      className="bizu-input w-full px-2.5 py-1.5 text-xs font-mono-num rounded-md"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                      Rendimiento
                    </span>
                    <input
                      type="text"
                      value={draftServings}
                      maxLength={40}
                      onChange={(e) => setDraftServings(e.target.value)}
                      placeholder="1 porción / 16 oz"
                      className="bizu-input w-full px-2.5 py-1.5 text-xs rounded-md"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                      Estación
                    </span>
                    <select
                      value={draftStation}
                      onChange={(e) => setDraftStation(e.target.value)}
                      className="bizu-input w-full px-2.5 py-1.5 text-xs rounded-md"
                    >
                      {stations.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                      Dificultad
                    </span>
                    <select
                      value={draftDifficulty}
                      onChange={(e) =>
                        setDraftDifficulty(e.target.value as 'Fácil' | 'Media' | 'Avanzada')
                      }
                      className="bizu-input w-full px-2.5 py-1.5 text-xs rounded-md"
                    >
                      <option value="Fácil">Fácil</option>
                      <option value="Media">Media</option>
                      <option value="Avanzada">Avanzada</option>
                    </select>
                  </label>
                </div>

                {/* Ingredients builder */}
                <div className="p-3.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2.5">
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    Ingredientes (se descuentan del inventario al vender si están vinculados)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <select
                      value={newIngProductId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewIngProductId(val);
                        const found = productById.get(val);
                        if (found?.unitLabel) setNewIngUnit(found.unitLabel);
                      }}
                      className="bizu-input sm:col-span-4 px-2 py-1.5 text-xs rounded-md"
                    >
                      <option value="">-- Elegir insumo del inventario --</option>
                      {ingredientCatalog.map((ing) => (
                        <option key={ing.id} value={ing.id}>
                          {ing.name} {ing.isIngredient ? '(Insumo)' : ''}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={newIngCustomName}
                      disabled={Boolean(newIngProductId)}
                      onChange={(e) => setNewIngCustomName(e.target.value)}
                      placeholder="...o escribe ingrediente libre"
                      className="bizu-input sm:col-span-3 px-2 py-1.5 text-xs rounded-md disabled:opacity-50"
                    />
                    <input
                      type="number"
                      min="0.001"
                      step="any"
                      value={newIngQty}
                      onChange={(e) => setNewIngQty(e.target.value)}
                      placeholder="Cant."
                      className="bizu-input sm:col-span-2 px-2 py-1.5 text-xs font-mono-num rounded-md"
                    />
                    <input
                      type="text"
                      value={newIngUnit}
                      maxLength={20}
                      onChange={(e) => setNewIngUnit(e.target.value)}
                      placeholder="g, ml, pz"
                      className="bizu-input sm:col-span-1 px-2 py-1.5 text-xs rounded-md"
                    />
                    <button
                      type="button"
                      onClick={handleAddDraftIngredient}
                      className="bizu-btn-primary sm:col-span-2 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-md cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar</span>
                    </button>
                  </div>

                  {draftIngredients.length > 0 && (
                    <div className="space-y-1 pt-1">
                      {draftIngredients.map((ing, idx) => (
                        <div
                          key={`${ing.ingredientId}_${idx}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs"
                        >
                          <span className="font-semibold text-[var(--text-primary)]">
                            {ing.ingredientName}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num font-bold text-[var(--accent-secondary)]">
                              {ing.qty} {ing.unit}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftIngredients((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                              aria-label="Quitar ingrediente"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Steps & Notes */}
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    Pasos de Preparación (escribe un paso por renglón)
                  </span>
                  <textarea
                    rows={5}
                    value={draftStepsText}
                    onChange={(e) => setDraftStepsText(e.target.value)}
                    placeholder={`Ejemplo:\nExtraer 2 cargas de espresso (18g café).\nVaporizar 220ml de leche a 60°C.\nVerter con arte latte y servir de inmediato.`}
                    className="bizu-input w-full px-3 py-2 text-xs rounded-md leading-relaxed"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      Alérgenos (opcional)
                    </span>
                    <input
                      type="text"
                      value={draftAllergens}
                      maxLength={140}
                      onChange={(e) => setDraftAllergens(e.target.value)}
                      placeholder="Ej. Lácteos, gluten, nueces..."
                      className="bizu-input w-full px-3 py-2 text-xs rounded-md"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      Emplatado / Notas del Chef
                    </span>
                    <input
                      type="text"
                      value={draftChefNotes}
                      maxLength={400}
                      onChange={(e) => setDraftChefNotes(e.target.value)}
                      placeholder="Vaso frío, temperatura ideal, decoración..."
                      className="bizu-input w-full px-3 py-2 text-xs rounded-md"
                    />
                  </label>
                </div>
              </div>
            ) : (
              /* Beautiful Editorial Recipe Card */
              <article className="bizu-card overflow-hidden">
                {/* Recipe Hero Header */}
                <div className="p-5 sm:p-6 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/75">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] border border-[var(--accent-primary)]/30">
                          {selectedProduct.category || 'Receta de la Casa'}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                          Estación: {selectedMeta.station}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                          Dificultad: {selectedMeta.difficulty}
                        </span>
                      </div>
                      <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] tracking-tight">
                        {selectedProduct.name}
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={startEditingSelectedRecipe}
                        className="bizu-btn-primary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar Receta</span>
                      </button>
                      <button
                        type="button"
                        onClick={handlePrintRecipeCard}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md bg-[var(--bg-card)] border border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--accent-secondary)] cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                        <span>Imprimir Ficha</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Spec Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4">
                    <div className="p-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                        Tiempo Prep
                      </div>
                      <div className="font-mono-num text-sm font-bold text-[var(--text-primary)] mt-0.5 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                        <span>{selectedMeta.prepMinutes} min</span>
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                        Rendimiento
                      </div>
                      <div className="text-sm font-bold text-[var(--text-primary)] mt-0.5 truncate">
                        {selectedMeta.servings}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                        Precio Venta
                      </div>
                      <div className="font-mono-num text-sm font-bold text-[var(--status-ok)] mt-0.5">
                        {formatCurrency(selectedProduct.price)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                        Costo Est. / Margen
                      </div>
                      <div className="font-mono-num text-sm font-bold text-[var(--accent-secondary)] mt-0.5">
                        {estimatedRecipeCost > 0
                          ? `${formatCurrency(estimatedRecipeCost)} (${Math.round(
                              ((selectedProduct.price - estimatedRecipeCost) /
                                Math.max(selectedProduct.price, 1)) *
                                100
                            )}%)`
                          : 'Por definir'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Recipe Body: 2-Column Editorial Sheet */}
                <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
                  {/* Left: Ingredients Table */}
                  <div className="md:col-span-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--accent-secondary)] flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5" />
                        <span>Ingredientes ({selectedIngredients.length})</span>
                      </h3>
                    </div>

                    {selectedIngredients.length === 0 ? (
                      <div className="p-4 rounded-lg bg-[var(--bg-subtle)] border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-muted)] space-y-2">
                        <p>Esta receta aún no tiene ingredientes capturados.</p>
                        <button
                          type="button"
                          onClick={startEditingSelectedRecipe}
                          className="text-xs font-bold text-[var(--accent-primary)] underline cursor-pointer"
                        >
                          + Agregar ingredientes ahora
                        </button>
                      </div>
                    ) : (
                      <ul className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 overflow-hidden">
                        {selectedIngredients.map((ing, idx) => {
                          const linkedProd = productById.get(ing.ingredientId);
                          const hasStockTracking = Boolean(linkedProd?.trackStock);
                          const stockVal = linkedProd?.stock ?? 0;
                          const minStock = linkedProd?.minStock ?? 0;
                          const isOut = hasStockTracking && stockVal <= 0;
                          const isLow = hasStockTracking && stockVal > 0 && stockVal <= minStock;

                          return (
                            <li
                              key={`${ing.ingredientId}_${idx}`}
                              className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-[var(--text-primary)] truncate">
                                  {ing.ingredientName}
                                </div>
                                {hasStockTracking && (
                                  <div
                                    className={`text-[10px] font-semibold mt-0.5 ${
                                      isOut
                                        ? 'text-[var(--status-danger)]'
                                        : isLow
                                          ? 'text-[var(--status-warn)]'
                                          : 'text-[var(--status-ok)]'
                                    }`}
                                  >
                                    {isOut
                                      ? 'Agotado en almacén'
                                      : isLow
                                        ? `Stock bajo (${stockVal} ${linkedProd?.unitLabel || ing.unit})`
                                        : `En almacén: ${stockVal} ${linkedProd?.unitLabel || ing.unit}`}
                                  </div>
                                )}
                              </div>
                              <span className="font-mono-num text-xs font-extrabold px-2 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--accent-secondary)] shrink-0">
                                {ing.qty} {ing.unit}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {selectedMeta.allergens && (
                      <div className="p-3 rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-xs text-[var(--status-danger)] flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold">Alérgenos</div>
                          <div>{selectedMeta.allergens}</div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right: Step-by-Step Instructions */}
                  <div className="md:col-span-7 space-y-4">
                    <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--accent-secondary)] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Preparación Paso a Paso</span>
                    </h3>

                    {selectedMeta.steps.length === 0 ? (
                      <div className="p-5 rounded-lg bg-[var(--bg-subtle)] border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-muted)] space-y-2">
                        <p>
                          Aún no has escrito los pasos de preparación para{' '}
                          <strong className="text-[var(--text-primary)]">{selectedProduct.name}</strong>.
                        </p>
                        <button
                          type="button"
                          onClick={startEditingSelectedRecipe}
                          className="text-xs font-bold text-[var(--accent-primary)] underline cursor-pointer"
                        >
                          + Escribir pasos y notas del chef
                        </button>
                      </div>
                    ) : (
                      <ol className="space-y-3">
                        {selectedMeta.steps.map((step, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-3 p-3 rounded-lg bg-[var(--bg-subtle)]/70 border border-[var(--border-subtle)]"
                          >
                            <span className="w-6 h-6 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] font-mono-num text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                              {idx + 1}
                            </span>
                            <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                              {step}
                            </p>
                          </li>
                        ))}
                      </ol>
                    )}

                    {selectedMeta.chefNotes && (
                      <div className="p-3.5 rounded-lg bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)] text-xs space-y-1">
                        <div className="font-bold text-[var(--status-warn)] uppercase tracking-wider text-[11px]">
                          Emplatado y Notas del Chef
                        </div>
                        <p className="text-[var(--text-primary)] leading-relaxed">
                          {selectedMeta.chefNotes}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
