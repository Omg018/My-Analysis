"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const morgan_1 = __importDefault(require("morgan"));
const env_1 = require("./config/env");
const errorHandler_1 = require("./middleware/errorHandler");
const auth_1 = require("./middleware/auth");
const auth_routes_1 = __importDefault(require("./modules/auth/auth.routes"));
const settings_routes_1 = __importDefault(require("./modules/settings/settings.routes"));
const clients_routes_1 = __importDefault(require("./modules/clients/clients.routes"));
const products_routes_1 = __importDefault(require("./modules/products/products.routes"));
const quotations_routes_1 = __importDefault(require("./modules/quotations/quotations.routes"));
const purchaseOrders_routes_1 = __importDefault(require("./modules/purchase-orders/purchaseOrders.routes"));
const invoices_routes_1 = __importDefault(require("./modules/invoices/invoices.routes"));
const payments_routes_1 = __importDefault(require("./modules/payments/payments.routes"));
const commissions_routes_1 = __importDefault(require("./modules/commissions/commissions.routes"));
const finance_routes_1 = __importDefault(require("./modules/finance/finance.routes"));
const employees_routes_1 = __importDefault(require("./modules/employees/employees.routes"));
const projects_routes_1 = __importDefault(require("./modules/projects/projects.routes"));
const marketing_routes_1 = __importDefault(require("./modules/marketing/marketing.routes"));
const analytics_routes_1 = __importDefault(require("./modules/analytics/analytics.routes"));
const system_routes_1 = __importDefault(require("./modules/system/system.routes"));
const app = (0, express_1.default)();
// Render (and most hosts) terminate TLS in front of the app, so rate limiting
// and logs need the real client IP from the forwarded headers.
app.set('trust proxy', 1);
app.use((0, helmet_1.default)({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use((0, cors_1.default)({ origin: env_1.env.corsOrigin, credentials: true }));
app.use(express_1.default.json({ limit: '10mb' }));
app.use(express_1.default.urlencoded({ extended: true }));
if (env_1.env.nodeEnv !== 'test') {
    app.use((0, morgan_1.default)('dev'));
}
// Uploaded documents contain financial data, so the files require a valid session.
app.use('/uploads', auth_1.authenticateUpload, express_1.default.static(env_1.env.uploadDir));
app.get('/api/health', (_req, res) => {
    res.json({
        status: 'ok',
        service: 'Omniverse Logix – Business Manager API',
        timestamp: new Date().toISOString(),
    });
});
app.use('/api/auth', auth_routes_1.default);
app.use('/api/settings', settings_routes_1.default);
app.use('/api/clients', clients_routes_1.default);
app.use('/api/products', products_routes_1.default);
app.use('/api/quotations', quotations_routes_1.default);
app.use('/api/purchase-orders', purchaseOrders_routes_1.default);
app.use('/api/invoices', invoices_routes_1.default);
app.use('/api/payments', payments_routes_1.default);
app.use('/api/commissions', commissions_routes_1.default);
app.use('/api/finance', finance_routes_1.default);
app.use('/api/employees', employees_routes_1.default);
app.use('/api/projects', projects_routes_1.default);
app.use('/api/marketing', marketing_routes_1.default);
app.use('/api/analytics', analytics_routes_1.default);
app.use('/api/system', system_routes_1.default);
app.use(errorHandler_1.errorHandler);
exports.default = app;
