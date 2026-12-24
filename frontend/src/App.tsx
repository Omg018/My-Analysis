import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider } from './context/AppContext';
import { AiCopilotProvider } from './context/AiCopilotContext';
import { AppShell } from './layouts/AppShell';
import { AiCopilotPage } from './pages/AiCopilotPage';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ClientsPage } from './pages/ClientsPage';
import { ClientDetailPage } from './pages/ClientDetailPage';
import { LeadsPage } from './pages/LeadsPage';
import { ProductsPage } from './pages/ProductsPage';
import { QuotationsPage } from './pages/QuotationsPage';
import { PurchaseOrdersPage } from './pages/PurchaseOrdersPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { CommissionsPage } from './pages/CommissionsPage';
import { FinancePage } from './pages/FinancePage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { PayrollPage } from './pages/PayrollPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { MarketingPage } from './pages/MarketingPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';

function ProtectedRoute({ perm, children }: { perm?: string; children: React.ReactNode }) {
  const { user, loading, hasPermission } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center text-sm">Loading session...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (perm && !hasPermission(perm)) {
    return (
      <AppShell>
        <div className="py-16 text-center text-sm text-red-600 font-semibold">
          Access Denied: Your role ({user.role}) does not have permission for this module.
        </div>
      </AppShell>
    );
  }
  return <AppShell>{children}</AppShell>;
}

export default function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <AiCopilotProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/ai" element={<ProtectedRoute><AiCopilotPage /></ProtectedRoute>} />
            <Route path="/" element={<ProtectedRoute perm="dashboard"><DashboardPage /></ProtectedRoute>} />
            <Route path="/clients" element={<ProtectedRoute perm="clients"><ClientsPage /></ProtectedRoute>} />
            <Route path="/clients/:id" element={<ProtectedRoute perm="clients"><ClientDetailPage /></ProtectedRoute>} />
            <Route path="/leads" element={<ProtectedRoute perm="leads"><LeadsPage /></ProtectedRoute>} />
            <Route path="/products" element={<ProtectedRoute perm="products"><ProductsPage /></ProtectedRoute>} />
            <Route path="/quotations" element={<ProtectedRoute perm="quotations"><QuotationsPage /></ProtectedRoute>} />
            <Route path="/purchase-orders" element={<ProtectedRoute perm="purchase_orders"><PurchaseOrdersPage /></ProtectedRoute>} />
            <Route path="/invoices" element={<ProtectedRoute perm="invoices"><InvoicesPage /></ProtectedRoute>} />
            <Route path="/payments" element={<ProtectedRoute perm="payments"><PaymentsPage /></ProtectedRoute>} />
            <Route path="/commissions" element={<ProtectedRoute perm="commissions"><CommissionsPage /></ProtectedRoute>} />
            <Route path="/finance" element={<ProtectedRoute perm="finance"><FinancePage /></ProtectedRoute>} />
            <Route path="/analytics" element={<ProtectedRoute perm="analytics"><AnalyticsPage /></ProtectedRoute>} />
            <Route path="/employees" element={<ProtectedRoute perm="employees"><EmployeesPage /></ProtectedRoute>} />
            <Route path="/payroll" element={<ProtectedRoute perm="payroll"><PayrollPage /></ProtectedRoute>} />
            <Route path="/projects" element={<ProtectedRoute perm="projects"><ProjectsPage /></ProtectedRoute>} />
            <Route path="/marketing" element={<ProtectedRoute perm="marketing"><MarketingPage /></ProtectedRoute>} />
            <Route path="/reports" element={<ProtectedRoute perm="reports"><ReportsPage /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute perm="settings"><SettingsPage /></ProtectedRoute>} />
            <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AiCopilotProvider>
      </AppProvider>
    </AuthProvider>
  );
}

