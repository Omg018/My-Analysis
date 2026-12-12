import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { authenticateUpload } from './middleware/auth';

import authRoutes from './modules/auth/auth.routes';
import settingsRoutes from './modules/settings/settings.routes';
import clientsRoutes from './modules/clients/clients.routes';
import productsRoutes from './modules/products/products.routes';
import quotationsRoutes from './modules/quotations/quotations.routes';
import purchaseOrdersRoutes from './modules/purchase-orders/purchaseOrders.routes';
import invoicesRoutes from './modules/invoices/invoices.routes';
import paymentsRoutes from './modules/payments/payments.routes';
import commissionsRoutes from './modules/commissions/commissions.routes';
import financeRoutes from './modules/finance/finance.routes';
import employeesRoutes from './modules/employees/employees.routes';
import projectsRoutes from './modules/projects/projects.routes';
import marketingRoutes from './modules/marketing/marketing.routes';
import analyticsRoutes from './modules/analytics/analytics.routes';
import systemRoutes from './modules/system/system.routes';

const app = express();

// Render (and most hosts) terminate TLS in front of the app, so rate limiting
// and logs need the real client IP from the forwarded headers.
app.set('trust proxy', 1);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: env.corsOrigin, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
if (env.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

// Uploaded documents contain financial data, so the files require a valid session.
app.use('/uploads', authenticateUpload, express.static(env.uploadDir));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'Omniverse Logix – Business Manager API',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/clients', clientsRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/quotations', quotationsRoutes);
app.use('/api/purchase-orders', purchaseOrdersRoutes);
app.use('/api/invoices', invoicesRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/commissions', commissionsRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/employees', employeesRoutes);
app.use('/api/projects', projectsRoutes);
app.use('/api/marketing', marketingRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/system', systemRoutes);

app.use(errorHandler);

export default app;

