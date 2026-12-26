import React, { memo, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  FileCheck2,
  MessageCircle,
  Printer,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  SAT_REGIMEN_CATALOG,
  SAT_USO_CFDI_CATALOG,
  type Branch,
  type CfdiInvoiceRecord,
  type CustomerRecord,
  type DeliveryOrderRecord,
  type OrderRecord,
  type QuoteRecord,
  type ReceivableRecord,
} from '../types/bizu';
import { formatCurrency, getTodayIsoDate, roundMoney } from '../utils/calculations';
import {
  buildCustomerCrmCsv,
  buildCustomerCrmDirectoryPrintHtml,
  buildCustomerCrmProfiles,
  buildCustomerDossierPrintHtml,
  type CustomerCrmProfile,
} from '../utils/customerCrmExport';
import { downloadCsvFile, printHtmlDocument } from '../utils/printHtmlFrame';
import { buildWhatsAppUrl } from '../utils/whatsappShare';
import * as bizuService from '../services/bizuService';

interface CustomerCrmPanelProps {
  uid: string;
  businessName: string;
  activeBranch: Branch;
  branches: Branch[];
  customers: CustomerRecord[];
  orders?: OrderRecord[];
  receivables: ReceivableRecord[];
  quotes: QuoteRecord[];
  cfdiInvoices: CfdiInvoiceRecord[];
  deliveryOrders: DeliveryOrderRecord[];
  onNotify: (title: string, message: string, amount?: number) => void;
  onJumpToInvoice?: (customer: CustomerRecord) => void;
  onJumpToQuotes?: () => void;
  onJumpToReceivables?: () => void;
}

interface CustomerFormState {
  name: string;
  phone: string;
  email: string;
  birthday: string;
  tags: string;
  branchId: string;
  reference: string;
  rfc: string;
  razonSocial: string;
  codigoPostal: string;
  regimenFiscal: string;
  usoCfdi: string;
  notes: string;
  active: boolean;
}

function emptyCustomerForm(branchId: string): CustomerFormState {
  return {
    name: '',
    phone: '',
    email: '',
    birthday: '',
    tags: '',
    branchId,
    reference: '',
    rfc: '',
    razonSocial: '',
    codigoPostal: '',
    regimenFiscal: '616',
    usoCfdi: 'S01',
    notes: '',
    active: true,
  };
}

function formFromCustomer(c: CustomerRecord): CustomerFormState {
  return {
    name: c.name || '',
    phone: c.phone || '',
    email: c.email ?? '',
    birthday: c.birthday ?? '',
    tags: c.tags ?? '',
    branchId: c.branchId || 'all',
    reference: c.reference || '',
    rfc: c.rfc ?? '',
    razonSocial: c.razonSocial ?? '',
    codigoPostal: c.codigoPostal ?? '',
    regimenFiscal: c.regimenFiscal ?? '616',
    usoCfdi: c.usoCfdi ?? 'S01',
    notes: c.notes || '',
    active: c.active,
  };
}

export const CustomerCrmPanel = memo(function CustomerCrmPanel({
  uid,
  businessName,
  activeBranch,
  branches,
  customers,
  orders = [],
  receivables,
  quotes,
  cfdiInvoices,
  deliveryOrders,
  onNotify,
  onJumpToInvoice,
  onJumpToQuotes,
  onJumpToReceivables,
}: CustomerCrmPanelProps) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'fiscal' | 'credit' | 'vip'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerRecord | null>(null);
  const [form, setForm] = useState<CustomerFormState>(() => emptyCustomerForm(activeBranch.id));
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const profiles = useMemo(
    () =>
      buildCustomerCrmProfiles({
        customers,
        branches,
        receivables,
        quotes,
        cfdiInvoices,
        deliveryOrders,
        orders,
      }),
    [customers, branches, receivables, quotes, cfdiInvoices, deliveryOrders, orders],
  );

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (filterMode === 'fiscal' && !p.hasFiscalProfile) return false;
      if (filterMode === 'credit' && p.pendingReceivableBalance <= 0) return false;
      if (filterMode === 'vip' && (p.customer.totalSpent || 0) <= 0 && !p.tagsList.some((t) => t.toLowerCase().includes('vip'))) {
        return false;
      }
      if (!q) return true;
      const c = p.customer;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.email ?? '').toLowerCase().includes(q) ||
        (c.rfc ?? '').toLowerCase().includes(q) ||
        (c.tags ?? '').toLowerCase().includes(q) ||
        c.reference.toLowerCase().includes(q)
      );
    });
  }, [profiles, search, filterMode]);

  const selectedProfile: CustomerCrmProfile | null = useMemo(
    () => profiles.find((p) => p.customer.id === selectedId) ?? filteredProfiles[0] ?? null,
    [profiles, filteredProfiles, selectedId],
  );

  const summary = useMemo(() => {
    return filteredProfiles.reduce(
      (acc, p) => ({
        totalSpent: roundMoney(acc.totalSpent + (p.customer.totalSpent || 0)),
        fiscalCount: acc.fiscalCount + (p.hasFiscalProfile ? 1 : 0),
        pendingCredit: roundMoney(acc.pendingCredit + p.pendingReceivableBalance),
      }),
      { totalSpent: 0, fiscalCount: 0, pendingCredit: 0 },
    );
  }, [filteredProfiles]);

  function openNew() {
    setEditingCustomer(null);
    setForm(emptyCustomerForm(activeBranch.id));
    setFormOpen(true);
    setErrorMsg(null);
    setOkMsg(null);
  }

  function openEdit(c: CustomerRecord) {
    setEditingCustomer(c);
    setForm(formFromCustomer(c));
    setFormOpen(true);
    setErrorMsg(null);
    setOkMsg(null);
  }

  async function handleSaveCustomer(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setOkMsg(null);
    if (!form.name.trim()) {
      setErrorMsg('El nombre del cliente es obligatorio.');
      return;
    }
    setBusy(true);
    try {
      if (editingCustomer) {
        await bizuService.updateCustomer(editingCustomer, {
          branchId: form.branchId,
          name: form.name,
          phone: form.phone,
          email: form.email,
          birthday: form.birthday,
          tags: form.tags,
          reference: form.reference,
          rfc: form.rfc,
          razonSocial: form.razonSocial,
          codigoPostal: form.codigoPostal,
          regimenFiscal: form.regimenFiscal,
          usoCfdi: form.usoCfdi,
          notes: form.notes,
          active: form.active,
        });
        setOkMsg(`Perfil CRM de ${form.name.trim()} actualizado.`);
        onNotify('Cliente actualizado', form.name.trim());
      } else {
        const newId = await bizuService.createCustomer(uid, {
          branchId: form.branchId,
          name: form.name,
          phone: form.phone,
          email: form.email,
          birthday: form.birthday,
          tags: form.tags,
          reference: form.reference,
          rfc: form.rfc,
          razonSocial: form.razonSocial,
          codigoPostal: form.codigoPostal,
          regimenFiscal: form.regimenFiscal,
          usoCfdi: form.usoCfdi,
          notes: form.notes,
        });
        setSelectedId(newId);
        setOkMsg(`Cliente ${form.name.trim()} agregado al directorio CRM.`);
        onNotify('Nuevo cliente CRM', form.name.trim());
      }
      setFormOpen(false);
      setEditingCustomer(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el cliente.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(c: CustomerRecord) {
    setErrorMsg(null);
    try {
      await bizuService.deleteCustomer(c.id);
      if (selectedId === c.id) setSelectedId(null);
      setConfirmDeleteId(null);
      setOkMsg(`Cliente ${c.name} eliminado del directorio.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo eliminar el cliente.');
    }
  }

  function handleExportCsv() {
    const csv = buildCustomerCrmCsv(filteredProfiles);
    downloadCsvFile(`POSData-Clientes-CRM-${getTodayIsoDate()}.csv`, csv);
    setOkMsg(`Directorio CRM exportado (${filteredProfiles.length} clientes en CSV).`);
  }

  function handlePrintDirectory() {
    printHtmlDocument(
      buildCustomerCrmDirectoryPrintHtml({
        businessName,
        branchName: activeBranch.name,
        profiles: filteredProfiles,
      }),
    );
  }

  function handlePrintProfile(profile: CustomerCrmProfile) {
    printHtmlDocument(
      buildCustomerDossierPrintHtml({
        businessName,
        branchName: activeBranch.name,
        profile,
      }),
    );
  }

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="p-3 rounded-lg border bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)] text-xs sm:text-sm font-medium">
          {errorMsg}
        </div>
      )}
      {okMsg && (
        <div className="p-3 rounded-lg border bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)] text-xs sm:text-sm font-medium flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{okMsg}</span>
        </div>
      )}

      {/* CRM KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bizu-card p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Clientes en CRM</div>
          <div className="font-mono-num text-xl font-bold text-[var(--text-primary)] mt-1">
            {filteredProfiles.length}
          </div>
        </div>
        <div className="bizu-card p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Consumo histórico</div>
          <div className="font-mono-num text-xl font-bold text-[var(--text-primary)] mt-1">
            {formatCurrency(summary.totalSpent)}
          </div>
        </div>
        <div className="bizu-card p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Con perfil fiscal SAT</div>
          <div className="font-mono-num text-xl font-bold text-[var(--text-primary)] mt-1">
            {summary.fiscalCount}
          </div>
        </div>
        <div className="bizu-card p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Crédito / fiado por cobrar</div>
          <div className="font-mono-num text-xl font-bold text-[var(--accent-primary)] mt-1">
            {formatCurrency(summary.pendingCredit)}
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bizu-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, teléfono, correo, RFC o etiqueta..."
              className="bizu-input w-full pl-8 pr-3 py-1.5 rounded-lg text-xs"
            />
          </div>
          <select
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value as 'all' | 'fiscal' | 'credit' | 'vip')}
            className="bizu-input px-2.5 py-1.5 rounded-lg text-xs"
          >
            <option value="all">Todos</option>
            <option value="fiscal">Con RFC / Factura</option>
            <option value="credit">Con saldo pendiente</option>
            <option value="vip">Con consumo / VIP</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CRM CSV</span>
          </button>
          <button
            type="button"
            onClick={handlePrintDirectory}
            className="bizu-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir directorio</span>
          </button>
          <button
            type="button"
            onClick={openNew}
            className="bizu-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Nuevo cliente</span>
          </button>
        </div>
      </div>

      {/* Create / Edit CRM Form */}
      {formOpen && (
        <form onSubmit={handleSaveCustomer} className="bizu-card p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <h3 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
              {editingCustomer ? `Editar cliente: ${editingCustomer.name}` : 'Nuevo cliente CRM'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingCustomer(null);
              }}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Nombre completo *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Ej. Carlos Mendoza"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Teléfono / WhatsApp
              </label>
              <input
                type="tel"
                maxLength={32}
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="10 dígitos"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Correo electrónico
              </label>
              <input
                type="email"
                maxLength={120}
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="cliente@correo.com"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Etiquetas (separadas por coma)
              </label>
              <input
                type="text"
                maxLength={120}
                value={form.tags}
                onChange={(e) => setForm((p) => ({ ...p, tags: e.target.value }))}
                placeholder="VIP, Factura, Empresa"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Cumpleaños
              </label>
              <input
                type="date"
                value={form.birthday}
                onChange={(e) => setForm((p) => ({ ...p, birthday: e.target.value }))}
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Sucursal
              </label>
              <select
                value={form.branchId}
                onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value }))}
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              >
                <option value="all">Todas las sucursales</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Referencia / Dirección
              </label>
              <input
                type="text"
                maxLength={80}
                value={form.reference}
                onChange={(e) => setForm((p) => ({ ...p, reference: e.target.value }))}
                placeholder="Oficina, mesa favorita, dirección"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                RFC (Facturación SAT)
              </label>
              <input
                type="text"
                maxLength={16}
                value={form.rfc}
                onChange={(e) => setForm((p) => ({ ...p, rfc: e.target.value.toUpperCase() }))}
                placeholder="XAXX010101000"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs font-mono-num uppercase"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Razón Social SAT
              </label>
              <input
                type="text"
                maxLength={120}
                value={form.razonSocial}
                onChange={(e) => setForm((p) => ({ ...p, razonSocial: e.target.value }))}
                placeholder="Sin régimen societario"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Código Postal Fiscal
              </label>
              <input
                type="text"
                maxLength={10}
                value={form.codigoPostal}
                onChange={(e) => setForm((p) => ({ ...p, codigoPostal: e.target.value }))}
                placeholder="Ej. 06600"
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Régimen Fiscal / Uso CFDI
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={form.regimenFiscal}
                  onChange={(e) => setForm((p) => ({ ...p, regimenFiscal: e.target.value }))}
                  className="bizu-input px-2 py-2 rounded-lg text-xs"
                >
                  {SAT_REGIMEN_CATALOG.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.code}
                    </option>
                  ))}
                </select>
                <select
                  value={form.usoCfdi}
                  onChange={(e) => setForm((p) => ({ ...p, usoCfdi: e.target.value }))}
                  className="bizu-input px-2 py-2 rounded-lg text-xs"
                >
                  {SAT_USO_CFDI_CATALOG.map((u) => (
                    <option key={u.code} value={u.code}>
                      {u.code}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Notas del cliente
              </label>
              <input
                type="text"
                maxLength={300}
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Preferencias de bebida, alergias, acuerdos de crédito..."
                className="bizu-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingCustomer(null);
              }}
              className="bizu-btn-secondary px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="bizu-btn-primary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Guardando...' : editingCustomer ? 'Guardar cambios' : 'Registrar cliente'}
            </button>
          </div>
        </form>
      )}

      {/* Split CRM List + 360° History Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="bizu-card lg:col-span-7 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[540px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-2.5 px-3 font-semibold">Cliente</th>
                  <th className="py-2.5 px-3 font-semibold">Contacto / RFC</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Consumo</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {filteredProfiles.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[var(--text-muted)]">
                      No hay clientes que coincidan con el filtro.
                    </td>
                  </tr>
                ) : (
                  filteredProfiles.map((p) => {
                    const isSelected = selectedProfile?.customer.id === p.customer.id;
                    return (
                      <tr
                        key={p.customer.id}
                        onClick={() => setSelectedId(p.customer.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[var(--bg-subtle)]' : 'hover:bg-[var(--bg-subtle)]/50'
                        }`}
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                            <span>{p.customer.name}</span>
                            {p.hasFiscalProfile && (
                              <FileCheck2
                                className="w-3.5 h-3.5 text-[var(--status-ok)] shrink-0"
                                aria-label="Perfil fiscal SAT completo"
                              />
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {p.tagsList.length > 0 ? p.tagsList.join(' · ') : p.branchName}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="text-[var(--text-primary)]">{p.customer.phone || '—'}</div>
                          <div className="text-[10px] font-mono-num text-[var(--text-muted)]">
                            {p.customer.rfc || p.customer.email || 'Sin RFC/correo'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {formatCurrency(p.customer.totalSpent || 0)}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {p.customer.visitsCount} visitas · {roundMoney(p.customer.loyaltyPoints ?? 0)} pts
                          </div>
                        </td>
                        <td
                          className="py-2.5 px-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(p.customer)}
                              title="Editar cliente"
                              className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrintProfile(p)}
                              title="Imprimir ficha"
                              className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {confirmDeleteId === p.customer.id ? (
                              <button
                                type="button"
                                onClick={() => handleDelete(p.customer)}
                                className="px-2 py-1 rounded bg-[var(--status-danger)] text-white text-[10px] font-semibold cursor-pointer"
                              >
                                Borrar
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(p.customer.id)}
                                title="Eliminar cliente"
                                className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 360° Customer Inspector */}
        <div className="bizu-card p-4 sm:p-5 lg:col-span-5 space-y-4">
          {selectedProfile ? (
            <>
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                <div>
                  <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                    {selectedProfile.customer.name}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    {selectedProfile.customer.phone || 'Sin teléfono'}
                    {selectedProfile.customer.email ? ` · ${selectedProfile.customer.email}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {selectedProfile.customer.phone && (
                    <a
                      href={buildWhatsAppUrl(
                        `Hola ${selectedProfile.customer.name}, te saludamos de ${businessName}.`,
                        selectedProfile.customer.phone,
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="bizu-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handlePrintProfile(selectedProfile)}
                    className="bizu-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Ficha</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)]">
                  <div className="text-[10px] text-[var(--text-muted)]">Total gastado / Visitas</div>
                  <div className="font-mono-num font-bold text-[var(--text-primary)] mt-0.5">
                    {formatCurrency(selectedProfile.customer.totalSpent || 0)} ({selectedProfile.customer.visitsCount})
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)]">
                  <div className="text-[10px] text-[var(--text-muted)]">Puntos / Saldo a favor</div>
                  <div className="font-mono-num font-bold text-[var(--text-primary)] mt-0.5">
                    {roundMoney(selectedProfile.customer.loyaltyPoints ?? 0)} pts ·{' '}
                    {formatCurrency(selectedProfile.customer.storeCreditBalance ?? 0)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)]">
                  <div className="text-[10px] text-[var(--text-muted)]">Crédito / Fiado pendiente</div>
                  <div className="font-mono-num font-bold text-[var(--accent-primary)] mt-0.5">
                    {formatCurrency(selectedProfile.pendingReceivableBalance)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)]">
                  <div className="text-[10px] text-[var(--text-muted)]">Perfil fiscal SAT</div>
                  <div className="font-mono-num font-semibold text-[var(--text-primary)] mt-0.5 truncate">
                    {selectedProfile.customer.rfc || 'Sin RFC'}
                  </div>
                </div>
              </div>

              {/* Quick Cross-Module Links */}
              {(onJumpToInvoice || onJumpToQuotes || onJumpToReceivables) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {onJumpToInvoice && (
                    <button
                      type="button"
                      onClick={() => onJumpToInvoice(selectedProfile.customer)}
                      className="bizu-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      <span>Facturar SAT</span>
                    </button>
                  )}
                  {onJumpToQuotes && (
                    <button
                      type="button"
                      onClick={onJumpToQuotes}
                      className="bizu-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Ir a Cotizaciones
                    </button>
                  )}
                  {onJumpToReceivables && (
                    <button
                      type="button"
                      onClick={onJumpToReceivables}
                      className="bizu-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Ir a Créditos
                    </button>
                  )}
                </div>
              )}

              {/* Cross-Module Activity Feed */}
              <div className="space-y-2.5 text-xs">
                <div className="font-semibold text-[var(--text-secondary)]">
                  Historial unificado (POS, Créditos, Cotizaciones, SAT y Delivery)
                </div>

                {selectedProfile.linkedOrders.length === 0 &&
                selectedProfile.linkedReceivables.length === 0 &&
                selectedProfile.linkedQuotes.length === 0 &&
                selectedProfile.linkedCfdi.length === 0 &&
                selectedProfile.linkedDelivery.length === 0 ? (
                  <p className="text-[var(--text-muted)] py-3">
                    Aún no hay ventas POS, créditos, cotizaciones, facturas SAT o pedidos delivery vinculados a este cliente.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                    {selectedProfile.linkedOrders.slice(0, 5).map((o) => (
                      <div
                        key={o.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-[var(--border-subtle)]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-primary)] truncate">
                            Venta POS {o.folio} · {o.accountName || o.description}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {o.time} · {o.paymentMethod}
                          </div>
                        </div>
                        <div className="font-mono-num font-semibold text-right shrink-0">
                          {formatCurrency(o.amount)}
                        </div>
                      </div>
                    ))}
                    {selectedProfile.linkedReceivables.slice(0, 5).map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-[var(--border-subtle)]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-primary)] truncate">
                            Crédito {r.folio} · {r.concept}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            Estado: {r.status}
                          </div>
                        </div>
                        <div className="font-mono-num font-semibold text-right shrink-0">
                          {formatCurrency(r.balance)}
                        </div>
                      </div>
                    ))}
                    {selectedProfile.linkedQuotes.slice(0, 5).map((q) => (
                      <div
                        key={q.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-[var(--border-subtle)]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-primary)] truncate">
                            Cotización {q.folio} ({q.status})
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)]">{q.date}</div>
                        </div>
                        <div className="font-mono-num font-semibold text-right shrink-0">
                          {formatCurrency(q.total)}
                        </div>
                      </div>
                    ))}
                    {selectedProfile.linkedCfdi.slice(0, 5).map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-[var(--border-subtle)]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-primary)] truncate">
                            CFDI {c.folio} ({c.status})
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {c.date} · {c.rfcReceptor}
                          </div>
                        </div>
                        <div className="font-mono-num font-semibold text-right shrink-0">
                          {formatCurrency(c.total)}
                        </div>
                      </div>
                    ))}
                    {selectedProfile.linkedDelivery.slice(0, 5).map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-[var(--border-subtle)]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-primary)] truncate">
                            Delivery {d.externalFolio} ({d.platform})
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)]">{d.date}</div>
                        </div>
                        <div className="font-mono-num font-semibold text-right shrink-0">
                          {formatCurrency(d.subtotal)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              Selecciona un cliente para consultar su perfil 360° y su historial de consumo.
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
