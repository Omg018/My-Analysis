import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import { ensureProductionBootstrap } from '../src/config/bootstrap';

let token = '';
let createdLeadId = '';
let createdQuoteId = '';
let createdInvoiceId = '';

describe('Omniverse Logix API Integration & Business Rules', () => {
  beforeAll(async () => {
    await ensureProductionBootstrap();
    const res = await request(app).post('/api/auth/login').send({
      email: 'owner@omniverselogix.com',
      password: 'admin123',
    });
    expect(res.status).toBe(200);
    token = res.body.token;
  });

  it('rejects unauthenticated requests', async () => {
    const res = await request(app).get('/api/clients');
    expect(res.status).toBe(401);
  });

  it('creates a lead without converting it automatically and converts only on confirmation', async () => {
    const createRes = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${token}`)
      .send({
        companyName: 'Test Precision Jewellers',
        primaryMobile: '+91 90000 12345',
        city: 'Bengaluru',
        state: 'Karnataka',
        businessCategory: 'JEWELLERY_SHOP',
        isLead: true,
        status: 'NEW_LEAD',
        leadSource: 'GOOGLE_MAPS',
        creditLimit: 25000,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.clientCode).toMatch(/^OL-C-/);
    expect(createRes.body.isLead).toBe(true);
    expect(createRes.body.conversionDate).toBeNull();
    createdLeadId = createRes.body.id;

    // Confirm conversion
    const convRes = await request(app)
      .post(`/api/clients/${createdLeadId}/convert`)
      .set('Authorization', `Bearer ${token}`)
      .send({ note: 'Signed annual contract' });

    expect(convRes.status).toBe(200);
    expect(convRes.body.isLead).toBe(false);
    expect(convRes.body.status).toBe('CONVERTED_CUSTOMER');
    expect(convRes.body.conversionDate).not.toBeNull();
  });

  it('creates a quotation and converts it into an invoice without re-entering details', async () => {
    const quoteRes = await request(app)
      .post('/api/quotations')
      .set('Authorization', `Bearer ${token}`)
      .send({
        clientId: createdLeadId,
        expiryDate: new Date(Date.now() + 15 * 86400000).toISOString(),
        status: 'ACCEPTED',
        items: [
          {
            itemName: 'Jewellery ERP Pro',
            quantity: 1,
            unitPrice: 20000,
            gstRate: 18,
          },
        ],
      });

    expect(quoteRes.status).toBe(201);
    expect(Number(quoteRes.body.totalAmount)).toBe(23600);
    createdQuoteId = quoteRes.body.id;

    const convInv = await request(app)
      .post(`/api/quotations/${createdQuoteId}/convert-to-invoice`)
      .set('Authorization', `Bearer ${token}`)
      .send({ invoiceType: 'TAX_INVOICE' });

    expect(convInv.status).toBe(201);
    expect(convInv.body.invoiceNumber).toMatch(/^OL-INV-/);
    expect(Number(convInv.body.totalAmount)).toBe(23600);
    expect(Number(convInv.body.balanceAmount)).toBe(23600);
    createdInvoiceId = convInv.body.id;
  });

  it('records partial payments, updates invoice balance, and generates customer ledger', async () => {
    const payRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        clientId: createdLeadId,
        invoiceId: createdInvoiceId,
        amount: 10000,
        paymentMode: 'UPI',
        referenceNumber: 'UPI-TEST-001',
      });

    expect(payRes.status).toBe(201);

    const invRes = await request(app)
      .get(`/api/invoices/${createdInvoiceId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(invRes.status).toBe(200);
    expect(invRes.body.status).toBe('PARTIALLY_PAID');
    expect(Number(invRes.body.paidAmount)).toBe(10000);
    expect(Number(invRes.body.balanceAmount)).toBe(13600);

    const ledgerRes = await request(app)
      .get(`/api/payments/ledger/${createdLeadId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(ledgerRes.status).toBe(200);
    expect(ledgerRes.body.summary.totalDebit).toBe(23600);
    expect(ledgerRes.body.summary.totalCredit).toBe(10000);
    expect(ledgerRes.body.summary.closingBalance).toBe(13600);
  });

  it('enforces credit limit warnings when projected balance exceeds credit limit', async () => {
    const overLimitRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${token}`)
      .send({
        clientId: createdLeadId,
        dueDate: new Date(Date.now() + 15 * 86400000).toISOString(),
        items: [{ itemName: 'Custom App', quantity: 1, unitPrice: 20000, gstRate: 18 }],
      });

    // Existing balance 13600 + 23600 = 37200 > creditLimit 25000
    expect(overLimitRes.status).toBe(422);
    expect(overLimitRes.body.code).toBe('CREDIT_LIMIT_EXCEEDED');
  });

  it('returns real dashboard KPIs and AI assistant grounded metrics', async () => {
    const dashRes = await request(app)
      .get('/api/analytics/dashboard')
      .set('Authorization', `Bearer ${token}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.kpis.totalClients).toBeGreaterThanOrEqual(1);

    const aiRes = await request(app)
      .post('/api/analytics/assistant')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'How much money is pending from customers?' });
    expect(aiRes.status).toBe(200);
    expect(aiRes.body.answer).toContain('₹');
  });
});
