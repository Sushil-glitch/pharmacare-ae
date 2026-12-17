import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';

const app = createApp();
const agent = request.agent(app);

const suffix = Date.now().toString(36);
const testEmail = `test-admin-${suffix}@pharmacare.test`;
const testBarcode = `TEST-BC-${suffix}`;
const testMedName = `TestMed-${suffix}`;

let createdStaffId = '';
let createdCashierId = '';
let createdMedId = '';
let createdSupplierId = '';
let createdPurchaseId = '';
let createdBatchId = '';
let createdSaleId = '';

const futureDate = (days: number) => {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
};

afterAll(async () => {
  if (createdSaleId) {
    await prisma.sale.deleteMany({ where: { id: createdSaleId } });
  }
  if (createdBatchId) {
    await prisma.stockMovement.deleteMany({ where: { batchId: createdBatchId } });
    await prisma.batch.deleteMany({ where: { id: createdBatchId } });
  }
  if (createdPurchaseId) {
    await prisma.supplierPayment.deleteMany({ where: { purchaseId: createdPurchaseId } });
    await prisma.purchase.deleteMany({ where: { id: createdPurchaseId } });
  }
  if (createdSupplierId) {
    await prisma.supplier.deleteMany({ where: { id: createdSupplierId } });
  }
  if (createdMedId) {
    await prisma.medicine.deleteMany({ where: { id: createdMedId } });
  }
  if (createdStaffId) {
    await prisma.auditLog.deleteMany({ where: { entityId: createdStaffId } });
    await prisma.staff.deleteMany({ where: { id: createdStaffId } });
  }
  if (createdCashierId) {
    await prisma.staff.deleteMany({ where: { id: createdCashierId } });
  }
  await prisma.$disconnect();
});

describe('PharmaCare API integration', () => {
  it('GET /api/health returns ok', async () => {
    const res = await agent.get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('rejects unauthenticated requests to /api/medicines', async () => {
    const res = await agent.get('/api/medicines');
    expect(res.status).toBe(401);
    expect(res.body.message).toBeTruthy();
  });

  it('sets up or logs in an admin and creates medicine, supplier, purchase, and sale', async () => {
    const statusRes = await agent.get('/api/auth/setup-status');
    expect(statusRes.status).toBe(200);

    if (statusRes.body.needsSetup) {
      const setupRes = await agent.post('/api/auth/setup').send({
        name: 'Test Admin',
        email: testEmail,
        phone: '9999999999',
        password: 'TestPassword@123',
        pharmacyName: 'PharmaCare Test',
      });
      expect(setupRes.status).toBe(201);
      createdStaffId = setupRes.body.id;
    } else {
      // Create a temporary test admin directly in DB and sign in via /api/auth/login
      const bcrypt = await import('bcrypt');
      const hash = await bcrypt.default.hash('TestPassword@123', 10);
      const staff = await prisma.staff.create({
        data: {
          name: 'Test Admin',
          email: testEmail,
          phone: '9999999999',
          role: 'admin',
          passwordHash: hash,
          active: true,
          joinedOn: '2026-01-01',
        },
      });
      createdStaffId = staff.id;

      const loginRes = await agent.post('/api/auth/login').send({
        email: testEmail,
        password: 'TestPassword@123',
      });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.email).toBe(testEmail);
      expect(loginRes.body.passwordHash).toBeUndefined();
    }

    // Create medicine
    const medRes = await agent.post('/api/medicines').send({
      name: testMedName,
      genericName: 'Paracetamol',
      manufacturer: 'Test Labs',
      category: 'Analgesic',
      form: 'Tablet',
      hsn: '3004',
      barcode: testBarcode,
      mrp: 50,
      gstRate: 12,
      unitsPerStrip: 10,
      stripsPerBox: 10,
      schedule: 'OTC',
      reorderLevel: 20,
      active: true,
    });
    expect(medRes.status).toBe(201);
    createdMedId = medRes.body.id;

    // Create supplier
    const supRes = await agent.post('/api/suppliers').send({
      name: `Test Supplier ${suffix}`,
      contactPerson: 'Jane Doe',
      phone: '9876543210',
      email: `sup-${suffix}@test.com`,
      gstin: '',
      drugLicence: 'DL-123',
      address: '123 Main St',
      paymentTermsDays: 30,
      active: true,
    });
    expect(supRes.status).toBe(201);
    createdSupplierId = supRes.body.id;

    // Create purchase (adds batch + stock movement)
    const purRes = await agent.post('/api/purchases').send({
      supplierId: createdSupplierId,
      invoiceNo: `INV-${suffix}`,
      invoiceDate: futureDate(0),
      items: [
        {
          medicineId: createdMedId,
          batchNo: `B-${suffix}`,
          mfgDate: '2026-01-01',
          expiryDate: futureDate(180),
          qty: 5,
          freeQty: 0,
          purchasePrice: 30,
          mrp: 50,
          sellingPrice: 50,
          gstRate: 12,
          discountPct: 0,
        },
      ],
      paid: 168,
      paymentMode: 'bank',
    });
    expect(purRes.status).toBe(201);
    createdPurchaseId = purRes.body.id;

    const batchesRes = await agent.get(`/api/inventory/batches?medicineId=${createdMedId}`);
    expect(batchesRes.status).toBe(200);
    expect(batchesRes.body.data.length).toBe(1);
    createdBatchId = batchesRes.body.data[0].id;
    expect(batchesRes.body.data[0].quantity).toBe(50);

    // Checkout sale (2 strips = 20 base units)
    const saleRes = await agent.post('/api/sales').send({
      cart: {
        id: `cart-${suffix}`,
        lines: [
          {
            key: 'line-1',
            medicineId: createdMedId,
            unit: 'strip',
            qty: 2,
            batchId: null,
            discountPct: 0,
          },
        ],
        customerName: 'Walk-in Customer',
        billDiscountType: 'pct',
        billDiscountValue: 0,
      },
      payments: [{ mode: 'cash', amount: 100 }],
    });
    expect(saleRes.status).toBe(201);
    createdSaleId = saleRes.body.id;
    expect(saleRes.body.total).toBe(100);

    const batchesAfter = await agent.get(`/api/inventory/batches?medicineId=${createdMedId}`);
    expect(batchesAfter.body.data[0].quantity).toBe(30);
  });

  it('enforces strict RBAC for cashier role across routes and bootstrap', async () => {
    const cashierAgent = request.agent(app);
    const bcrypt = await import('bcrypt');
    const hash = await bcrypt.default.hash('CashierTest@123', 10);
    const cashier = await prisma.staff.create({
      data: {
        name: 'Test Cashier',
        email: `test-cashier-${suffix}@pharmacare.test`,
        phone: '9999999998',
        role: 'cashier',
        passwordHash: hash,
        active: true,
        joinedOn: '2026-01-01',
      },
    });
    createdCashierId = cashier.id;

    const loginRes = await cashierAgent.post('/api/auth/login').send({
      email: cashier.email,
      password: 'CashierTest@123',
    });
    expect(loginRes.status).toBe(200);

    expect((await cashierAgent.get('/api/staff')).status).toBe(403);
    expect((await cashierAgent.get('/api/audit')).status).toBe(403);
    expect((await cashierAgent.get('/api/expenses')).status).toBe(403);
    expect((await cashierAgent.put('/api/settings').send({ section: 'Tax', patch: {} })).status).toBe(403);
    expect((await cashierAgent.post('/api/medicines').send({ name: 'X' })).status).toBe(403);
    expect((await cashierAgent.post('/api/inventory/adjustments').send({ batchId: 'b1', delta: 1, reason: 'x' })).status).toBe(403);

    const boot = await cashierAgent.get('/api/bootstrap');
    expect(boot.status).toBe(200);
    expect(boot.body.staff).toEqual([]);
    expect(boot.body.auditLogs).toEqual([]);
    expect(boot.body.expenses).toEqual([]);
    expect(boot.body.purchases).toEqual([]);
    expect(boot.body.suppliers).toEqual([]);
  });
});
