import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEmployeesDirectoryCsv,
  buildPayrollCashExpensePayload,
  buildPrePayrollCsv,
  computeEmployeePayrollSummary,
  estimateBasePayForPeriod,
} from '../src/utils/staffPayrollExport';
import {
  buildCustomerCrmCsv,
  buildCustomerCrmProfiles,
  mapCustomerToSatAutofill,
} from '../src/utils/customerCrmExport';
import { escapeHtml, serializeCsv } from '../src/utils/printHtmlFrame';
import { isPrivateLanIpv4 } from '../server/production-bridge.mjs';
import type {
  AttendanceRecord,
  Branch,
  CfdiInvoiceRecord,
  CustomerRecord,
  DeliveryOrderRecord,
  Employee,
  OrderRecord,
  QuoteRecord,
  ReceivableRecord,
  TipCommissionRecord,
} from '../src/types/bizu';

const mockBranches: Branch[] = [
  { id: 'br-1', ownerId: 'u1', name: 'Finca Alejandra', address: 'Centro', active: true },
];

test('estimateBasePayForPeriod calculates hourly and daily rates accurately', () => {
  const hourlyEmp: Employee = {
    id: 'emp-1',
    ownerId: 'u1',
    name: 'Ana Barista',
    role: 'Barista',
    salaryType: 'hora',
    baseSalary: 80,
    active: true,
  };
  assert.equal(estimateBasePayForPeriod(hourlyEmp, 600, 2, 7), 800);

  const dailyEmp: Employee = {
    id: 'emp-2',
    ownerId: 'u1',
    name: 'Luis Cajero',
    role: 'Cajero',
    salaryType: 'diario',
    baseSalary: 350,
    active: true,
  };
  assert.equal(estimateBasePayForPeriod(dailyEmp, 1440, 4, 7), 1400);
});

test('computeEmployeePayrollSummary aggregates worked minutes, tips, commissions, and CSV exports', () => {
  const employees: Employee[] = [
    {
      id: 'emp-1',
      ownerId: 'u1',
      name: 'Ana Barista',
      role: 'Barista',
      branchId: 'br-1',
      salaryType: 'hora',
      baseSalary: 100,
      rfc: 'ANAB900101XXX',
      active: true,
    },
  ];
  const attendance: AttendanceRecord[] = [
    {
      id: 'att-1',
      ownerId: 'u1',
      branchId: 'br-1',
      employeeId: 'emp-1',
      employeeName: 'Ana Barista',
      date: '2026-12-20',
      clockInTime: '08:00',
      clockOutTime: '14:00',
      workedMinutes: 360,
      status: 'completado',
      notes: '',
    },
  ];
  const tips: TipCommissionRecord[] = [
    {
      id: 'tip-1',
      ownerId: 'u1',
      branchId: 'br-1',
      cutId: 'cut-1',
      date: '2026-12-20',
      time: '14:00',
      employeeId: 'emp-1',
      employeeName: 'Ana Barista',
      type: 'propina',
      amount: 150,
      sourceFolio: 'POOL',
      notes: '',
    },
    {
      id: 'tip-2',
      ownerId: 'u1',
      branchId: 'br-1',
      cutId: 'cut-1',
      date: '2026-12-20',
      time: '14:05',
      employeeId: 'emp-1',
      employeeName: 'Ana Barista',
      type: 'comision',
      amount: 50,
      sourceFolio: 'POS-1',
      notes: '',
    },
  ];

  const rows = computeEmployeePayrollSummary({
    employees,
    branches: mockBranches,
    attendanceLogs: attendance,
    tipCommissions: tips,
    fromDate: '2026-12-19',
    toDate: '2026-12-25',
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].daysWorked, 1);
  assert.equal(rows[0].workedHours, 6);
  assert.equal(rows[0].estimatedBasePay, 600);
  assert.equal(rows[0].tipsTotal, 150);
  assert.equal(rows[0].commissionsTotal, 50);
  assert.equal(rows[0].grandTotal, 800);

  const dirCsv = buildEmployeesDirectoryCsv(employees, mockBranches);
  assert.ok(dirCsv.startsWith('\uFEFF'));
  assert.ok(dirCsv.includes('Ana Barista'));
  assert.ok(dirCsv.includes('ANAB900101XXX'));

  const payrollCsv = buildPrePayrollCsv(rows, '2026-12-19', '2026-12-25');
  assert.ok(payrollCsv.includes('800'));
});

test('buildCustomerCrmProfiles links receivables, quotes, CFDI invoices, and delivery orders', () => {
  const customers: CustomerRecord[] = [
    {
      id: 'cli-1',
      ownerId: 'u1',
      branchId: 'br-1',
      name: 'Carlos Mendoza',
      phone: '55-1234-5678',
      email: 'carlos@ejemplo.mx',
      rfc: 'MECC850101AB1',
      razonSocial: 'CARLOS MENDOZA',
      tags: 'VIP, Factura',
      reference: 'Mesa 4',
      notes: 'Sin azúcar',
      visitsCount: 12,
      totalSpent: 2450,
      loyaltyPoints: 180,
      storeCreditBalance: 50,
      active: true,
    },
  ];
  const receivables: ReceivableRecord[] = [
    {
      id: 'rec-1',
      ownerId: 'u1',
      branchId: 'br-1',
      folio: 'CXC-001',
      customerId: 'cli-1',
      customerName: 'Carlos Mendoza',
      customerPhone: '5512345678',
      concept: 'Evento café',
      totalAmount: 500,
      paidAmount: 200,
      balance: 300,
      dueDate: '2026-12-30',
      status: 'parcial',
      paymentsJson: '[]',
      notes: '',
    },
  ];
  const quotes: QuoteRecord[] = [
    {
      id: 'q-1',
      ownerId: 'u1',
      branchId: 'br-1',
      folio: 'COT-001',
      date: '2026-12-20',
      validUntil: '2026-12-30',
      status: 'enviada',
      customerId: 'cli-1',
      customerName: 'Carlos Mendoza',
      customerPhone: '5512345678',
      customerEmail: 'carlos@ejemplo.mx',
      customerReference: '',
      itemsJson: '[]',
      subtotal: 1000,
      discountType: 'none',
      discountValue: 0,
      discountAmount: 0,
      taxEnabled: false,
      taxRate: 16,
      taxIncluded: true,
      taxAmount: 0,
      total: 1000,
      notes: '',
    },
  ];
  const cfdi: CfdiInvoiceRecord[] = [
    {
      id: 'cfdi-1',
      ownerId: 'u1',
      branchId: 'br-1',
      folio: 'FAC-001',
      ticketFolio: 'T-001',
      date: '2026-12-20',
      rfcReceptor: 'MECC850101AB1',
      razonSocial: 'CARLOS MENDOZA',
      regimenFiscal: '612',
      codigoPostal: '06600',
      usoCfdi: 'G03',
      formaPago: '04',
      metodoPago: 'PUE',
      subtotal: 862.07,
      taxAmount: 137.93,
      total: 1000,
      status: 'timbrada',
      uuidFiscal: 'UUID-123',
      notes: '',
    },
  ];
  const delivery: DeliveryOrderRecord[] = [
    {
      id: 'del-1',
      ownerId: 'u1',
      branchId: 'br-1',
      platform: 'rappi',
      externalFolio: 'RP-99',
      customerName: 'Carlos Mendoza',
      customerPhone: '5512345678',
      deliveryAddress: 'Calle 1',
      itemsJson: '[]',
      subtotal: 320,
      commissionPercent: 25,
      commissionAmount: 80,
      netAmount: 240,
      status: 'enviado',
      linkedCutId: '',
      linkedOrderId: '',
      notes: '',
      date: '2026-12-21',
      time: '11:00',
    },
  ];

  const orders: OrderRecord[] = [
    {
      id: 'ord-1',
      ownerId: 'u1',
      cutId: 'cut-1',
      folio: 'POS-010',
      shift: '1',
      time: '10:30',
      description: '2x Latte, 1x Bagel · Carlos Mendoza',
      accountName: 'Carlos Mendoza',
      paymentMethod: 'tarjeta',
      amount: 285.5,
    },
  ];

  const profiles = buildCustomerCrmProfiles({
    customers,
    branches: mockBranches,
    receivables,
    quotes,
    cfdiInvoices: cfdi,
    deliveryOrders: delivery,
    orders,
  });

  assert.equal(profiles.length, 1);
  assert.equal(profiles[0].hasFiscalProfile, true);
  assert.equal(profiles[0].pendingReceivableBalance, 300);
  assert.equal(profiles[0].linkedQuotes.length, 1);
  assert.equal(profiles[0].linkedCfdi.length, 1);
  assert.equal(profiles[0].linkedDelivery.length, 1);
  assert.equal(profiles[0].linkedOrders.length, 1);
  assert.equal(profiles[0].linkedOrders[0].folio, 'POS-010');
  assert.deepEqual(profiles[0].tagsList, ['VIP', 'Factura']);

  const satData = mapCustomerToSatAutofill(customers[0]);
  assert.equal(satData.rfcReceptor, 'MECC850101AB1');
  assert.equal(satData.razonSocial, 'CARLOS MENDOZA');
  assert.equal(satData.usoCfdi, 'G03');

  const csv = buildCustomerCrmCsv(profiles);
  assert.ok(csv.includes('MECC850101AB1'));
  assert.ok(csv.includes('"VIP, Factura"'));
});

test('buildPayrollCashExpensePayload formats valid cash-desk expense within Firestore limits', () => {
  const row = computeEmployeePayrollSummary({
    employees: [
      {
        id: 'emp-9',
        ownerId: 'u1',
        name: 'Sofía Ramírez',
        role: 'Barista Senior',
        branchId: 'br-1',
        salaryType: 'diario',
        baseSalary: 400,
        active: true,
      },
    ],
    branches: mockBranches,
    attendanceLogs: [
      {
        id: 'att-9',
        ownerId: 'u1',
        branchId: 'br-1',
        employeeId: 'emp-9',
        employeeName: 'Sofía Ramírez',
        date: '2026-12-24',
        clockInTime: '08:00',
        clockOutTime: '16:00',
        workedMinutes: 480,
        status: 'completado',
        notes: '',
      },
    ],
    tipCommissions: [
      {
        id: 'tip-9',
        ownerId: 'u1',
        branchId: 'br-1',
        cutId: 'cut-1',
        date: '2026-12-24',
        time: '16:05',
        employeeId: 'emp-9',
        employeeName: 'Sofía Ramírez',
        type: 'propina',
        amount: 125.5,
        sourceFolio: 'POOL',
        notes: '',
      },
    ],
    fromDate: '2026-12-20',
    toDate: '2026-12-25',
  })[0];

  const expense = buildPayrollCashExpensePayload(row, '2026-12-20', '2026-12-25');
  assert.equal(expense.category, 'Nómina');
  assert.equal(expense.amount, 525.5);
  assert.ok(expense.concept.includes('Sofía Ramírez'));
  assert.ok(expense.concept.length <= 140);
  assert.ok(expense.receiptNote.length <= 500);
});

test('escapeHtml and serializeCsv safely neutralize special characters', () => {
  assert.equal(escapeHtml('<script>"alert"</script>'), '&lt;script&gt;&quot;alert&quot;&lt;/script&gt;');
  const csv = serializeCsv(['Nombre', 'Nota'], [['Ana, "A"', 'Línea 1\nLínea 2']]);
  assert.ok(csv.includes('"Ana, ""A"""'));
  assert.ok(!csv.includes('Línea 1\nLínea 2'));
});

test('isPrivateLanIpv4 enforces LAN-only SSRF protection for thermal printers', () => {
  assert.equal(isPrivateLanIpv4('192.168.1.100'), true);
  assert.equal(isPrivateLanIpv4('10.0.0.25'), true);
  assert.equal(isPrivateLanIpv4('172.16.5.2'), true);
  assert.equal(isPrivateLanIpv4('172.31.255.1'), true);

  assert.equal(isPrivateLanIpv4('127.0.0.1'), false);
  assert.equal(isPrivateLanIpv4('8.8.8.8'), false);
  assert.equal(isPrivateLanIpv4('169.254.169.254'), false);
  assert.equal(isPrivateLanIpv4('172.32.0.1'), false);
  assert.equal(isPrivateLanIpv4('localhost'), false);
});
