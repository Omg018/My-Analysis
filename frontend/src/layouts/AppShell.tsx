import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Target,
  Package,
  FileText,
  ClipboardList,
  Receipt,
  CreditCard,
  Award,
  Landmark,
  BarChart3,
  UserCheck,
  Wallet,
  FolderKanban,
  Megaphone,
  FileSpreadsheet,
  Settings,
  Search,
  Bell,
  Plus,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  Calendar,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { useAiCopilot } from '../context/AiCopilotContext';
import { apiRequest } from '../api/client';
import { ForcePasswordChange } from '../components/security/ForcePasswordChange';
import { GeminiCopilotPanel } from '../components/ai/GeminiCopilotPanel';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard' },
  { to: '/ai', label: 'Gemini AI Copilot', icon: Sparkles, perm: '' },
  { to: '/clients', label: 'CRM / Clients', icon: Users, perm: 'clients' },
  { to: '/leads', label: 'Leads & Follow-ups', icon: Target, perm: 'leads' },
  { to: '/products', label: 'Products & Services', icon: Package, perm: 'products' },
  { to: '/quotations', label: 'Quotations', icon: FileText, perm: 'quotations' },
  { to: '/purchase-orders', label: 'Purchase Orders', icon: ClipboardList, perm: 'purchase_orders' },
  { to: '/invoices', label: 'Invoices & Credit', icon: Receipt, perm: 'invoices' },
  { to: '/payments', label: 'Payments & Ledger', icon: CreditCard, perm: 'payments' },
  { to: '/commissions', label: 'Commissions', icon: Award, perm: 'commissions' },
  { to: '/finance', label: 'Finance & P&L', icon: Landmark, perm: 'finance' },
  { to: '/analytics', label: 'BI & AI Assistant', icon: BarChart3, perm: 'analytics' },
  { to: '/employees', label: 'Employees', icon: UserCheck, perm: 'employees' },
  { to: '/payroll', label: 'Payroll', icon: Wallet, perm: 'payroll' },
  { to: '/projects', label: 'Projects & Tasks', icon: FolderKanban, perm: 'projects' },
  { to: '/marketing', label: 'Marketing & Growth', icon: Megaphone, perm: 'marketing' },
  { to: '/reports', label: 'Print & Reports', icon: FileSpreadsheet, perm: 'reports' },
  { to: '/settings', label: 'Settings & Backup', icon: Settings, perm: 'settings' },
];

interface SearchResults {
  clients: { id: string; clientCode: string; companyName: string; isLead: boolean; city?: string }[];
  quotations: { id: string; quotationNumber: string; status: string }[];
  invoices: { id: string; invoiceNumber: string; status: string }[];
  projects: { id: string; projectCode: string; name: string }[];
  employees: { id: string; employeeCode: string; fullName: string }[];
}

interface NotificationItem {
  id: string;
  severity: string;
  title: string;
  message: string;
  link: string;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout, hasPermission } = useAuth();
  const { darkMode, toggleDarkMode, dateFilter, setDateFilter, settings, dataVersion } = useApp();
  const { drawerOpen, setDrawerOpen, busy: aiBusy } = useAiCopilot();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);

  useEffect(() => {
    apiRequest<NotificationItem[]>('/system/notifications')
      .then(setNotifications)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<SearchResults>(`/system/search?q=${encodeURIComponent(q)}`)
        .then(setSearchResults)
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const visibleNav = NAV_ITEMS.filter((item) => !item.perm || hasPermission(item.perm));

  return (
    <div className="h-screen overflow-hidden print:h-auto print:overflow-visible flex bg-slate-50 dark:bg-navy-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 shrink-0 h-full bg-navy-900 text-slate-200 flex flex-col border-r border-navy-800 transform transition-transform duration-200 no-print ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 shrink-0 flex items-center justify-between border-b border-navy-800">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-brand-600 flex items-center justify-center font-bold text-white shadow-md">
              OL
            </div>
            <div className="leading-tight">
              <p className="font-bold text-sm text-white tracking-tight">
                {settings?.companyName || 'Omniverse Logix'}
              </p>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider">
                Business Manager
              </p>
            </div>
          </Link>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-navy-800 hover:text-white'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 shrink-0 border-t border-navy-800 text-xs">
          <div className="flex items-center justify-between">
            <div className="truncate pr-2">
              <p className="font-semibold text-white truncate">{user?.fullName}</p>
              <p className="text-[10px] text-slate-400">{user?.role.replace(/_/g, ' ')}</p>
            </div>
            <button
              onClick={logout}
              title="Sign Out"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-navy-800"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden print:h-auto print:overflow-visible">
        {/* Topbar */}
        <header className="h-16 shrink-0 bg-white dark:bg-navy-900 border-b border-slate-200 dark:border-navy-800 px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-navy-800"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Global Search */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Global search: clients, invoices, quotes, projects..."
                className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              {searchResults && (
                <div className="absolute left-0 right-0 top-10 bg-white dark:bg-navy-800 border border-slate-200 dark:border-navy-600 rounded-xl shadow-2xl p-3 z-50 max-h-80 overflow-y-auto text-xs space-y-2">
                  <div className="flex justify-between items-center text-slate-400">
                    <span>Search Results</span>
                    <button onClick={() => setSearchQuery('')} className="hover:text-slate-700">
                      Clear
                    </button>
                  </div>
                  {searchResults.clients.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setSearchQuery('');
                        navigate(`/clients/${c.id}`);
                      }}
                      className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-700 flex justify-between"
                    >
                      <span className="font-medium">{c.companyName}</span>
                      <span className="text-slate-400">{c.clientCode}</span>
                    </button>
                  ))}
                  {searchResults.invoices.map((i) => (
                    <button
                      key={i.id}
                      onClick={() => {
                        setSearchQuery('');
                        navigate('/invoices');
                      }}
                      className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-700 flex justify-between"
                    >
                      <span>Invoice {i.invoiceNumber}</span>
                      <span className="text-slate-400">{i.status}</span>
                    </button>
                  ))}
                  {searchResults.quotations.map((q) => (
                    <button
                      key={q.id}
                      onClick={() => {
                        setSearchQuery('');
                        navigate('/quotations');
                      }}
                      className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-700 flex justify-between"
                    >
                      <span>Quote {q.quotationNumber}</span>
                      <span className="text-slate-400">{q.status}</span>
                    </button>
                  ))}
                  {searchResults.projects.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        setSearchQuery('');
                        navigate('/projects');
                      }}
                      className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-700 flex justify-between"
                    >
                      <span>{p.name}</span>
                      <span className="text-slate-400">{p.projectCode}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Day / Month / Year / Preset Date Filter */}
            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950 text-xs">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={dateFilter.preset}
                onChange={(e) =>
                  setDateFilter((prev) => ({
                    ...prev,
                    preset: e.target.value as typeof dateFilter.preset,
                  }))
                }
                className="bg-transparent focus:outline-none font-medium"
              >
                <option value="all">All Time</option>
                <option value="today">Today</option>
                <option value="week">This Week</option>
                <option value="month">This Month</option>
                <option value="quarter">This Quarter</option>
                <option value="fy">Indian FY (Apr–Mar)</option>
                <option value="day">Pick Day</option>
                <option value="specific_month">Pick Month</option>
                <option value="specific_year">Pick Year</option>
                <option value="custom">Custom Range</option>
              </select>
              {dateFilter.preset === 'day' && (
                <input
                  type="date"
                  value={dateFilter.day}
                  onChange={(e) => setDateFilter((p) => ({ ...p, day: e.target.value }))}
                  className="bg-transparent border-l border-slate-300 dark:border-navy-700 pl-1.5"
                />
              )}
              {dateFilter.preset === 'specific_month' && (
                <>
                  <select
                    value={dateFilter.month}
                    onChange={(e) => setDateFilter((p) => ({ ...p, month: e.target.value }))}
                    className="bg-transparent border-l border-slate-300 dark:border-navy-700 pl-1.5"
                  >
                    {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m, idx) => (
                      <option key={m} value={String(idx + 1)}>{m}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="2020"
                    max="2099"
                    value={dateFilter.year}
                    onChange={(e) => setDateFilter((p) => ({ ...p, year: e.target.value }))}
                    className="w-16 bg-transparent border-l border-slate-300 dark:border-navy-700 pl-1.5"
                  />
                </>
              )}
              {dateFilter.preset === 'specific_year' && (
                <input
                  type="number"
                  min="2020"
                  max="2099"
                  value={dateFilter.year}
                  onChange={(e) => setDateFilter((p) => ({ ...p, year: e.target.value }))}
                  className="w-16 bg-transparent border-l border-slate-300 dark:border-navy-700 pl-1.5"
                />
              )}
              {dateFilter.preset === 'custom' && (
                <>
                  <input
                    type="date"
                    value={dateFilter.from}
                    onChange={(e) => setDateFilter((p) => ({ ...p, from: e.target.value }))}
                    className="bg-transparent border-l border-slate-300 dark:border-navy-700 pl-1.5"
                  />
                  <span>–</span>
                  <input
                    type="date"
                    value={dateFilter.to}
                    onChange={(e) => setDateFilter((p) => ({ ...p, to: e.target.value }))}
                    className="bg-transparent"
                  />
                </>
              )}
            </div>

            {/* Global AI Copilot Drawer Toggle */}
            <button
              type="button"
              onClick={() => setDrawerOpen(!drawerOpen)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition-colors ${
                drawerOpen
                  ? 'bg-brand-700 text-white'
                  : 'bg-navy-900 dark:bg-navy-800 hover:bg-brand-600 text-white border border-navy-700'
              }`}
              title="Open Gemini AI Copilot"
            >
              <Sparkles className={`w-3.5 h-3.5 ${aiBusy ? 'animate-spin text-amber-300' : 'text-brand-400'}`} />
              <span className="hidden sm:inline">{aiBusy ? 'AI Working...' : 'AI Copilot'}</span>
            </button>

            {/* Quick Add */}
            <div className="relative">
              <button
                onClick={() => setShowQuickAdd((s) => !s)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" /> Quick Add
              </button>
              {showQuickAdd && (
                <div className="absolute right-0 top-10 w-48 bg-white dark:bg-navy-800 border border-slate-200 dark:border-navy-600 rounded-xl shadow-xl py-1.5 z-50 text-xs">
                  {[
                    { label: 'New Lead', to: '/leads' },
                    { label: 'New Client', to: '/clients' },
                    { label: 'New Quotation', to: '/quotations' },
                    { label: 'New Invoice', to: '/invoices' },
                    { label: 'Record Payment', to: '/payments' },
                    { label: 'Log Expense', to: '/finance' },
                  ].map((q) => (
                    <button
                      key={q.label}
                      onClick={() => {
                        setShowQuickAdd(false);
                        navigate(q.to);
                      }}
                      className="w-full text-left px-4 py-2 hover:bg-slate-100 dark:hover:bg-navy-700"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => setShowNotifs((s) => !s)}
                className="p-2 rounded-lg border border-slate-200 dark:border-navy-700 hover:bg-slate-100 dark:hover:bg-navy-800 relative"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] flex items-center justify-center font-bold">
                    {notifications.length}
                  </span>
                )}
              </button>
              {showNotifs && (
                <div className="absolute right-0 top-11 w-80 bg-white dark:bg-navy-800 border border-slate-200 dark:border-navy-600 rounded-xl shadow-2xl p-3 z-50">
                  <p className="text-xs font-semibold mb-2">Business Notifications</p>
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-slate-400 py-4 text-center">No urgent alerts</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            setShowNotifs(false);
                            navigate(n.link);
                          }}
                          className="w-full text-left p-2.5 rounded-lg bg-slate-50 dark:bg-navy-900 hover:bg-slate-100 dark:hover:bg-navy-700 border border-slate-100 dark:border-navy-700"
                        >
                          <p className="text-xs font-semibold">{n.title}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Theme Toggle */}
            <button
              onClick={toggleDarkMode}
              title="Toggle Dark / Light Mode"
              className="p-2 rounded-lg border border-slate-200 dark:border-navy-700 hover:bg-slate-100 dark:hover:bg-navy-800"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-6 overflow-y-auto print:overflow-visible">
          <div key={dataVersion}>{children}</div>
        </main>
      </div>

      {/* Persistent Slide-over Gemini AI Copilot Drawer */}
      {drawerOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/40 no-print"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="fixed inset-y-0 right-0 z-50 w-full sm:w-[440px] max-w-full shadow-2xl border-l border-navy-700 flex flex-col no-print">
            <GeminiCopilotPanel onCloseDrawer={() => setDrawerOpen(false)} />
          </aside>
        </>
      )}

      <ForcePasswordChange />
    </div>
  );
}

