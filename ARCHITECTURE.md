# Omniverse Logix – Business Management & Intelligence Platform

## 1. System Architecture

Omniverse Logix – Business Manager is a modular full-stack enterprise web application split into a REST API backend and a React SPA frontend.

```
c:\Websites\My Analysis App\
├── backend/                     # Node.js + Express + TypeScript + Prisma REST API
│   ├── prisma/
│   │   ├── schema.prisma        # Relational schema (SQLite dev / PostgreSQL prod)
│   │   ├── seed.ts              # Optional demo/sample data & initial admin seeder
│   │   └── migrations/          # Versioned database migrations
│   ├── src/
│   │   ├── config/              # Env validation, Prisma client, upload config
│   │   ├── middleware/          # JWT auth, RBAC permissions, Zod validator, error handler, audit
│   │   ├── utils/               # Decimal-safe money math, GST engine, FY dates, CSV/PDF helpers
│   │   ├── modules/             # Domain-driven modular routes & services
│   │   │   ├── auth/            # Login, register/invite, profile, password change
│   │   │   ├── settings/        # Business settings, prefixes, GST, currencies, categories
│   │   │   ├── clients/         # Clients, Leads, Status History, Interactions, Follow-ups, Docs
│   │   │   ├── products/        # Software, Digital Services, Pricing Plans, Client Software
│   │   │   ├── quotations/      # Multi-item quotes, GST, PDF/print, Convert to Invoice/PO
│   │   │   ├── purchase-orders/ # Customer POs linked to quotes/projects, separate PO numbering
│   │   │   ├── invoices/        # Tax/Proforma/Advance/Final/Credit/Debit/Recurring, Credit Limits
│   │   │   ├── payments/        # Cash/UPI/Bank/Credit payments, Partial updates, Customer Ledger
│   │   │   ├── finance/         # Expenses, P&L, Cash Flow, Receivables/Payables, GST Summary
│   │   │   ├── commissions/     # Referral partners, employee/partner commissions, anti-dup rules
│   │   │   ├── employees/       # Team directory, roles, salary structures, payroll, salary slips
│   │   │   ├── projects/        # Projects, milestones, Kanban tasks, profitability tracking
│   │   │   ├── marketing/       # Campaigns, CAC, ROMI, Business Opportunity Tracker
│   │   │   ├── analytics/       # Dashboard KPIs, Conversion BI, CLV, Risk, Growth, AI Assistant
│   │   │   └── system/          # Global search, Notifications, Audit logs, Backup & Restore
│   │   ├── app.ts               # Express app wiring
│   │   └── server.ts            # HTTP server entrypoint
│   └── tests/                   # Unit & API integration tests (Vitest + Supertest)
├── frontend/                    # React + Vite + TypeScript + Tailwind CSS + Recharts
│   ├── src/
│   │   ├── api/                 # Typed API client with JWT refresh/headers
│   │   ├── context/             # Auth context, Theme (light/dark), Global date filter, Toast
│   │   ├── components/          # Reusable UI primitives, DataTable, Modals, Print Templates
│   │   ├── layouts/             # Enterprise Sidebar + Topbar shell
│   │   └── pages/               # Full-featured pages for every module & print views
└── ARCHITECTURE.md
```

## 2. Database Design Highlights

- **Decimal Precision**: All monetary fields (`subtotal`, `discountTotal`, `cgst`, `sgst`, `igst`, `totalAmount`, `paidAmount`, `balanceAmount`, `creditLimit`, `monthlySalary`, etc.) use Prisma `Decimal` backed by `decimal.js` arithmetic in `backend/src/utils/money.ts`.
- **GST Engine**: Automatically separates intra-state (`CGST + SGST`, each 50% of GST rate) vs inter-state (`IGST`, 100% of GST rate) based on `isInterState` or client state vs company state.
- **Accrual vs Cash Separation**: Invoiced revenue (`Invoice.totalAmount` excluding cancelled/proforma/drafts) is tracked separately from actual cash collected (`Payment.amount` excluding credit-only entries and accounting for refunds). Unpaid credit invoices increase `Accounts Receivable`, never `Cash Inflow`.
- **Audit & Soft-Delete**: Cancelled invoices remain in the database with `status = CANCELLED`, `cancelledAt`, and `cancelReason`. Key entities support soft deletion (`isDeleted`, `deletedAt`) and `AuditLog` tracks creates, updates, cancellations, payments, and deletes.
- **Indian Financial Year**: Supports April 1 – March 31 fiscal year calculations alongside Today, This Week, This Month, This Quarter, This Year, and Custom Date Ranges.

## 3. Development Roadmap

- **Phase 1 – Business Foundation**: Auth & RBAC, Business Settings, Dashboard Shell, Client & Lead CRM (with status history, location/distance, interactions, follow-ups), Custom Categories, Products & Services, Pricing Plans, Client Software Allocations.
- **Phase 2 – Sales Management**: Multi-item Quotations (with Convert to Invoice / PO), Purchase Orders (separate customer PO number), Billing & Invoicing (7 invoice types, credit limit tracking & warnings), Payments & Customer Ledger, Referral Partners & Commissions (with duplicate prevention).
- **Phase 3 – Financial Management**: Revenue Breakdown, Expense Management, Cash Flow Statement, Profit & Loss Statement, Receivables/Payables, GST Summary, Financial Reports.
- **Phase 4 – Team Management**: Employees & Freelancers (6 payment structures), Payroll & Salary Slips, Employee Performance, Project & Task Management (Kanban + List + Profitability).
- **Phase 5 – Business Intelligence**: Executive Command Center (all 15 KPIs + 10 charts + 10 widgets), Conversion Analytics & Category Insights, Marketing Campaigns (CAC & ROMI), CLV & Customer Risk Analysis, Business Growth & Opportunity Tracker, Owner's AI Business Intelligence Assistant (grounded 100% in live DB queries).
- **Phase 6 – Advanced Features**: A4 Print Templates (all 20 document types with repeating headers, page numbers, B&W compatibility, compact receipt option), PDF & CSV/Excel Export, WhatsApp & Email Share launchers, Notifications Center, Database Backup/Restore & Deleted Record Recovery, Audit Trail.

