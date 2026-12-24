import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Users,
  Target,
  UserCheck,
  TrendingUp,
  Percent,
  IndianRupee,
  Clock,
  Receipt,
  Wallet,
  Repeat,
  FileText,
  Hourglass,
  ClipboardList,
  FolderKanban,
  Briefcase,
  AlertTriangle,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { buildDateQueryParams, useApp } from '../context/AppContext';
import { StatusBadge } from '../components/ui/StatusBadge';

interface DashboardData {
  kpis: {
    totalClients: number;
    totalLeads: number;
    activeCustomers: number;
    convertedCustomers: number;
    conversionRate: number;
    totalRevenue: number;
    invoicedRevenue: number;
    totalOutstandingPayments: number;
    totalExpenses: number;
    remainingCash: number;
    netProfit: number;
    mrr: number;
    totalQuotations: number;
    pendingQuotations: number;
    totalPurchaseOrders: number;
    activeProjects: number;
    totalEmployees: number;
  };
  charts: {
    monthlySeries: { month: string; revenue: number; cashCollected: number; expenses: number; profit: number; newCustomers: number }[];
    leadsVsConverted: { month: string; leads: number; converted: number }[];
    acquisitionByCategory: { category: string; leads: number; customers: number }[];
    revenueByProduct: { name: string; value: number }[];
    revenueByCity: { city: string; value: number }[];
    cashVsCredit: { name: string; value: number }[];
    outstandingByClient: { client: string; amount: number }[];
    salesByEmployee: { name: string; leads: number; converted: number; revenue: number }[];
  };
  widgets: {
    recentClients: { id: string; clientCode: string; companyName: string; businessCategory: string; city?: string; status: string }[];
    recentTransactions: { id: string; receiptNumber: string; clientName: string; amount: number; paymentMode: string; paymentDate: string }[];
    pendingPayments: { id: string; invoiceNumber: string; clientName: string; dueDate: string; balanceAmount: number; isOverdue: boolean }[];
    upcomingDueDates: { id: string; invoiceNumber: string; clientName: string; dueDate: string; balanceAmount: number }[];
    followUpReminders: { id: string; title: string; dueDate: string; priority: string; client: { companyName: string } }[];
    recentQuotations: { id: string; quotationNumber: string; clientName: string; totalAmount: number; status: string }[];
    projectsInProgress: { id: string; projectCode: string; name: string; clientName: string; status: string; completionPercentage: number }[];
    recentPurchaseOrders: { id: string; poRecordId: string; customerPoNumber: string; clientName: string; totalAmount: number; status: string }[];
    employeePerformance: { id: string; name: string; converted: number; revenue: number }[];
    notifications: { severity: string; title: string; detail: string; link: string }[];
  };
}

const COLORS = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#64748B'];

export function DashboardPage() {
  const { dateFilter, formatMoney } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const params = buildDateQueryParams(dateFilter);
    apiRequest<DashboardData>(`/analytics/dashboard?${params.toString()}`)
      .then(setData)
      .finally(() => setLoading(false));
  }, [dateFilter]);

  if (loading || !data) {
    return (
      <div className="py-20 text-center text-sm text-slate-500">
        Loading Executive Command Center...
      </div>
    );
  }

  const { kpis, charts, widgets } = data;

  const kpiCards = [
    { label: 'Total Clients & Leads', value: kpis.totalClients, icon: Users, color: 'text-blue-600', to: '/clients' },
    { label: 'Prospective Leads', value: kpis.totalLeads, icon: Target, color: 'text-sky-600', to: '/leads' },
    { label: 'Active Customers', value: kpis.activeCustomers, icon: UserCheck, color: 'text-emerald-600', to: '/clients' },
    { label: 'Converted Customers', value: kpis.convertedCustomers, icon: TrendingUp, color: 'text-emerald-600', to: '/analytics' },
    { label: 'Conversion Rate', value: `${kpis.conversionRate}%`, icon: Percent, color: 'text-indigo-600', to: '/analytics' },
    { label: 'Cash Collected', value: formatMoney(kpis.totalRevenue), icon: IndianRupee, color: 'text-emerald-600', to: '/payments' },
    { label: 'Remaining Cash (Cash − Exp)', value: formatMoney(kpis.remainingCash ?? (kpis.totalRevenue - kpis.totalExpenses)), icon: Wallet, color: (kpis.remainingCash ?? (kpis.totalRevenue - kpis.totalExpenses)) >= 0 ? 'text-emerald-600' : 'text-red-600', to: '/finance' },
    { label: 'Outstanding Payments', value: formatMoney(kpis.totalOutstandingPayments), icon: Clock, color: 'text-amber-600', to: '/invoices' },
    { label: 'Total Expenses', value: formatMoney(kpis.totalExpenses), icon: Receipt, color: 'text-rose-600', to: '/finance' },
    { label: 'Net Profit (Accrual)', value: formatMoney(kpis.netProfit), icon: Wallet, color: kpis.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600', to: '/finance' },
    { label: 'Monthly Recurring (MRR)', value: formatMoney(kpis.mrr), icon: Repeat, color: 'text-brand-600', to: '/products' },
    { label: 'Total Quotations', value: kpis.totalQuotations, icon: FileText, color: 'text-slate-600', to: '/quotations' },
    { label: 'Pending Quotations', value: kpis.pendingQuotations, icon: Hourglass, color: 'text-amber-600', to: '/quotations' },
    { label: 'Purchase Orders', value: kpis.totalPurchaseOrders, icon: ClipboardList, color: 'text-violet-600', to: '/purchase-orders' },
    { label: 'Active Projects', value: kpis.activeProjects, icon: FolderKanban, color: 'text-blue-600', to: '/projects' },
    { label: 'Active Employees', value: kpis.totalEmployees, icon: Briefcase, color: 'text-teal-600', to: '/employees' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Executive Command Center
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Real-time financial, CRM, project, and growth telemetry across Omniverse Logix. Tap any card to open its module.
          </p>
        </div>
        <Link
          to="/finance"
          className="text-xs px-3 py-1.5 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 hover:border-brand-500 transition-colors"
        >
          Invoiced Revenue: <span className="font-bold">{formatMoney(kpis.invoicedRevenue)}</span>
        </Link>
      </div>

      {/* 15 Clickable KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              to={card.to}
              className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 hover:border-brand-500 dark:hover:border-brand-500 rounded-xl p-4 shadow-sm transition-all hover:shadow-md block"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <Icon className={`w-4 h-4 ${card.color}`} />
              </div>
              <p className="text-lg font-bold text-slate-900 dark:text-white truncate">
                {card.value}
              </p>
            </Link>
          );
        })}
      </div>

      {/* 10 Executive Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Monthly Revenue vs Expenses */}
        <ChartCard title="Monthly Revenue vs Expenses">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={charts.monthlySeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="revenue" name="Invoiced Revenue" fill="#2563EB" radius={[4, 4, 0, 0]} />
              <Bar dataKey="cashCollected" name="Cash Collected" fill="#10B981" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses" fill="#F43F5E" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 2. Profit Growth */}
        <ChartCard title="Profit Growth Trend">
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={charts.monthlySeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="profit" name="Net Profit" stroke="#10B981" strokeWidth={2.5} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 3. Leads vs Converted Customers */}
        <ChartCard title="Leads vs Converted Customers">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={charts.leadsVsConverted}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="leads" name="Total Leads" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
              <Bar dataKey="converted" name="Converted" fill="#10B981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 4. Customer Acquisition by Category */}
        <ChartCard title="Customer Acquisition by Category">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={charts.acquisitionByCategory} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis dataKey="category" type="category" width={110} tick={{ fontSize: 10 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="leads" name="Leads" fill="#94A3B8" />
              <Bar dataKey="customers" name="Customers" fill="#2563EB" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 5. Revenue by Software Product */}
        <ChartCard title="Revenue by Software & Service">
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie
                data={charts.revenueByProduct}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                outerRadius={80}
                label
              >
                {charts.revenueByProduct.map((_, idx) => (
                  <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 6. Revenue by City & Location */}
        <ChartCard title="Revenue by City & Location">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={charts.revenueByCity}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis dataKey="city" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="value" name="Revenue" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 7. Cash vs Credit Transactions */}
        <ChartCard title="Cash Collected vs Credit / Outstanding">
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={charts.cashVsCredit} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={80} label>
                <Cell fill="#10B981" />
                <Cell fill="#F59E0B" />
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 8. Outstanding Payments */}
        <ChartCard title="Outstanding Payments by Client">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={charts.outstandingByClient}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis dataKey="client" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="amount" name="Balance Due" fill="#F59E0B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 9. Sales Performance by Employee */}
        <ChartCard title="Sales Performance by Employee">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={charts.salesByEmployee}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="revenue" name="Revenue" fill="#2563EB" />
              <Bar dataKey="converted" name="Converted" fill="#10B981" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 10. Monthly Customer Growth */}
        <ChartCard title="Monthly Customer Growth">
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={charts.monthlySeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Line type="monotone" dataKey="newCustomers" name="New Customers" stroke="#0EA5E9" strokeWidth={2.5} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* 10 Dashboard Operational Widgets */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {/* 1. Important Business Notifications */}
        <WidgetCard title="Important Business Notifications" link="/analytics" linkText="BI Center">
          {widgets.notifications.length === 0 ? (
            <EmptyWidget text="All operations healthy." />
          ) : (
            widgets.notifications.map((n, i) => (
              <Link
                key={i}
                to={n.link}
                className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-50 dark:bg-navy-950/60 hover:bg-slate-100 dark:hover:bg-navy-800"
              >
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    n.severity === 'danger' ? 'text-red-500' : 'text-amber-500'
                  }`}
                />
                <div className="text-xs">
                  <p className="font-semibold">{n.title}</p>
                  <p className="text-slate-500 dark:text-slate-400">{n.detail}</p>
                </div>
              </Link>
            ))
          )}
        </WidgetCard>

        {/* 2. Pending Payments */}
        <WidgetCard title="Pending Payments" link="/invoices" linkText="All Invoices">
          {widgets.pendingPayments.length === 0 ? (
            <EmptyWidget text="No pending invoice balances." />
          ) : (
            widgets.pendingPayments.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-navy-800 last:border-0">
                <div>
                  <p className="font-semibold">{p.clientName}</p>
                  <p className="text-slate-400">
                    {p.invoiceNumber} • Due {new Date(p.dueDate).toLocaleDateString('en-IN')}
                  </p>
                </div>
                <span className={`font-bold ${p.isOverdue ? 'text-red-600' : 'text-amber-600'}`}>
                  {formatMoney(p.balanceAmount)}
                </span>
              </div>
            ))
          )}
        </WidgetCard>

        {/* 3. Upcoming Payment Due Dates */}
        <WidgetCard title="Upcoming Payment Due Dates" link="/payments" linkText="Collect">
          {widgets.upcomingDueDates.length === 0 ? (
            <EmptyWidget text="No upcoming due dates." />
          ) : (
            widgets.upcomingDueDates.map((d) => (
              <div key={d.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-navy-800 last:border-0">
                <div>
                  <p className="font-medium">{d.clientName}</p>
                  <p className="text-slate-400">{new Date(d.dueDate).toLocaleDateString('en-IN')}</p>
                </div>
                <span className="font-semibold">{formatMoney(d.balanceAmount)}</span>
              </div>
            ))
          )}
        </WidgetCard>

        {/* 4. Follow-up Reminders */}
        <WidgetCard title="Follow-up Reminders" link="/leads" linkText="CRM Queue">
          {widgets.followUpReminders.length === 0 ? (
            <EmptyWidget text="No pending follow-ups." />
          ) : (
            widgets.followUpReminders.map((f) => (
              <div key={f.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-navy-800 last:border-0">
                <div className="truncate pr-2">
                  <p className="font-medium truncate">{f.title}</p>
                  <p className="text-slate-400">
                    {f.client.companyName} • {new Date(f.dueDate).toLocaleDateString('en-IN')}
                  </p>
                </div>
                <StatusBadge status={f.priority} />
              </div>
            ))
          )}
        </WidgetCard>

        {/* 5. Recent Clients */}
        <WidgetCard title="Recent Clients & Leads" link="/clients" linkText="View All">
          {widgets.recentClients.map((c) => (
            <Link
              key={c.id}
              to={`/clients/${c.id}`}
              className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-navy-800 last:border-0 hover:text-brand-600"
            >
              <div>
                <p className="font-semibold">{c.companyName}</p>
                <p className="text-slate-400">
                  {c.clientCode} • {c.city || 'India'}
                </p>
              </div>
              <StatusBadge status={c.status} />
            </Link>
          ))}
        </WidgetCard>

        {/* 6. Recent Transactions */}
        <WidgetCard title="Recent Transactions" link="/payments" linkText="Payments">
          {widgets.recentTransactions.length === 0 ? (
            <EmptyWidget text="No transactions recorded yet." />
          ) : (
            widgets.recentTransactions.map((t) => (
              <div key={t.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-navy-800 last:border-0">
                <div>
                  <p className="font-semibold">{t.clientName}</p>
                  <p className="text-slate-400">
                    {t.receiptNumber} • {t.paymentMode}
                  </p>
                </div>
                <span className="font-bold text-emerald-600">{formatMoney(t.amount)}</span>
              </div>
            ))
          )}
        </WidgetCard>

        {/* 7. Recent Quotations */}
        <WidgetCard title="Recent Quotations" link="/quotations" linkText="All Quotes">
          {widgets.recentQuotations.length === 0 ? (
            <EmptyWidget text="No quotations created." />
          ) : (
            widgets.recentQuotations.map((q) => (
              <div key={q.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-navy-800 last:border-0">
                <div>
                  <p className="font-semibold">{q.quotationNumber}</p>
                  <p className="text-slate-400">{q.clientName}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold">{formatMoney(q.totalAmount)}</p>
                  <StatusBadge status={q.status} />
                </div>
              </div>
            ))
          )}
        </WidgetCard>

        {/* 8. Projects in Progress */}
        <WidgetCard title="Projects in Progress" link="/projects" linkText="Kanban">
          {widgets.projectsInProgress.length === 0 ? (
            <EmptyWidget text="No active projects." />
          ) : (
            widgets.projectsInProgress.map((p) => (
              <div key={p.id} className="text-xs py-1.5 border-b border-slate-100 dark:border-navy-800 last:border-0">
                <div className="flex justify-between">
                  <span className="font-semibold truncate pr-2">{p.name}</span>
                  <span className="font-bold text-brand-600">{p.completionPercentage}%</span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 dark:bg-navy-800 rounded-full mt-1 overflow-hidden">
                  <div
                    className="h-full bg-brand-600 rounded-full"
                    style={{ width: `${p.completionPercentage}%` }}
                  />
                </div>
              </div>
            ))
          )}
        </WidgetCard>

        {/* 9 & 10. Recent Purchase Orders + Employee Performance */}
        <WidgetCard title="Recent Purchase Orders & Top Team" link="/purchase-orders" linkText="POs">
          {widgets.recentPurchaseOrders.map((po) => (
            <div key={po.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-navy-800">
              <div>
                <p className="font-semibold">{po.customerPoNumber}</p>
                <p className="text-slate-400">{po.clientName}</p>
              </div>
              <span className="font-semibold">{formatMoney(po.totalAmount)}</span>
            </div>
          ))}
          {widgets.employeePerformance.slice(0, 3).map((e) => (
            <div key={e.id} className="flex items-center justify-between text-xs py-1.5">
              <span className="text-slate-500">{e.name} ({e.converted} conv.)</span>
              <span className="font-semibold text-emerald-600">{formatMoney(e.revenue)}</span>
            </div>
          ))}
        </WidgetCard>
      </div>
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-slate-800 dark:text-white mb-4">{title}</h3>
      {children}
    </div>
  );
}

function WidgetCard({
  title,
  link,
  linkText,
  children,
}: {
  title: string;
  link: string;
  linkText: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 shadow-sm flex flex-col">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-white">{title}</h3>
        <Link to={link} className="text-xs font-medium text-brand-600 hover:underline">
          {linkText}
        </Link>
      </div>
      <div className="space-y-2 flex-1">{children}</div>
    </div>
  );
}

function EmptyWidget({ text }: { text: string }) {
  return <p className="text-xs text-slate-400 py-4 text-center">{text}</p>;
}

