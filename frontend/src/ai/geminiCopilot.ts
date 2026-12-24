import { apiRequest } from '../api/client';

export interface AiPermissions {
  read: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  finance: boolean;
}

export const DEFAULT_AI_PERMISSIONS: AiPermissions = {
  read: true,
  create: true,
  edit: true,
  delete: false,
  finance: true,
};

export interface SavedChatBubble {
  id: string;
  isUser: boolean;
  text: string;
  actions?: string[];
  links?: string[];
  timestampMs: number;
}

export interface SavedChatSession {
  id: string;
  title: string;
  updatedAtMs: number;
  messages: SavedChatBubble[];
  memoryTurns: unknown[][];
}

export interface AiChatResponse {
  reply: string;
  actionsExecuted: string[];
  changedRoutes: string[];
  requiresRefresh: boolean;
  settingsChanged?: boolean;
}

const STORAGE_CHATS_KEY = 'omniverse_web_ai_chats_v1';
const STORAGE_ACTIVE_ID_KEY = 'omniverse_web_ai_active_id_v1';
const STORAGE_LOCAL_KEY = 'omniverse_web_gemini_api_key_v1';
const STORAGE_LOCAL_PERMS = 'omniverse_web_gemini_perms_v1';

export function getLocalGeminiKey(): string {
  return localStorage.getItem(STORAGE_LOCAL_KEY) || '';
}

export function setLocalGeminiKey(key: string): void {
  if (key.trim()) {
    localStorage.setItem(STORAGE_LOCAL_KEY, key.trim());
  } else {
    localStorage.removeItem(STORAGE_LOCAL_KEY);
  }
}

export function getLocalAiPermissions(): AiPermissions | null {
  try {
    const raw = localStorage.getItem(STORAGE_LOCAL_PERMS);
    return raw ? { ...DEFAULT_AI_PERMISSIONS, ...JSON.parse(raw) } : null;
  } catch {
    return null;
  }
}

export function setLocalAiPermissions(perms: AiPermissions): void {
  localStorage.setItem(STORAGE_LOCAL_PERMS, JSON.stringify(perms));
}

export function createNewChatSession(): SavedChatSession {
  return {
    id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: 'New Conversation',
    updatedAtMs: Date.now(),
    messages: [
      {
        id: 'welcome',
        isUser: false,
        text: 'Omniverse Gemini AI Copilot ready.\nAsk about analytics, upload an image/visiting card/bill, dictate by voice, or tell me to create, edit, or delete clients, quotes, POs, invoices, payments, expenses, employees, projects, campaigns, or settings.',
        timestampMs: Date.now(),
      },
    ],
    memoryTurns: [],
  };
}

export function loadSavedChats(): SavedChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_CHATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  } catch {
    return [];
  }
}

export function saveAllChats(sessions: SavedChatSession[]): void {
  const sorted = [...sessions].sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  localStorage.setItem(STORAGE_CHATS_KEY, JSON.stringify(sorted.slice(0, 40)));
}

export function getActiveChatId(): string | null {
  return localStorage.getItem(STORAGE_ACTIVE_ID_KEY);
}

export function setActiveChatId(id: string | null): void {
  if (id) localStorage.setItem(STORAGE_ACTIVE_ID_KEY, id);
  else localStorage.removeItem(STORAGE_ACTIVE_ID_KEY);
}

function compactPayload(data: unknown, maxChars = 3500): string {
  const raw = typeof data === 'string' ? data : JSON.stringify(data);
  if (!raw) return '{}';
  if (raw.length <= maxChars) return raw;
  try {
    const parsed = typeof data === 'string' ? JSON.parse(data) : data;
    if (Array.isArray(parsed)) {
      const kept: unknown[] = [];
      let approx = 60;
      for (const item of parsed) {
        const s = JSON.stringify(item);
        if (approx + s.length > maxChars - 120) break;
        kept.push(item);
        approx += s.length + 1;
      }
      return JSON.stringify({
        truncated: true,
        shownCount: kept.length,
        totalCount: parsed.length,
        items: kept,
      });
    }
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown[] }).items)) {
      const obj = parsed as { items: unknown[]; total?: number };
      const kept: unknown[] = [];
      let approx = 80;
      for (const item of obj.items) {
        const s = JSON.stringify(item);
        if (approx + s.length > maxChars - 140) break;
        kept.push(item);
        approx += s.length + 1;
      }
      return JSON.stringify({
        truncated: true,
        shownCount: kept.length,
        totalCount: obj.total ?? obj.items.length,
        items: kept,
      });
    }
  } catch {
    // fall through
  }
  return `${raw.slice(0, maxChars)}...(truncated)`;
}

function compactTurnStep(step: Record<string, unknown>): Record<string, unknown> {
  if (step.type === 'function_result' && Array.isArray(step.result)) {
    const first = step.result[0] as { type?: string; text?: string } | undefined;
    if (first?.text && first.text.length > 900) {
      return {
        ...step,
        result: [{ type: 'text', text: compactPayload(first.text, 900) }],
      };
    }
  }
  return step;
}

function tool(name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) {
  return {
    type: 'function',
    name,
    description,
    parameters: {
      type: 'object',
      properties,
      ...(required.length ? { required } : {}),
    },
  };
}

function buildTools() {
  return [
    tool('get_business_summary', 'Fetch live dashboard KPIs, revenue, remaining cash, pending receivables, leads, and projects.'),
    tool('get_intelligence_report', 'Fetch conversion rates by category/city/source, CLV, risk analysis, and BI insights.'),
    tool('get_financial_summary', 'Fetch Profit & Loss, Cash Flow, Remaining Cash, GST Summary, Receivables, and Payables.'),
    tool('list_notifications', 'Fetch overdue invoices, upcoming follow-ups, and expiring software alerts.'),

    tool('list_clients', 'Search clients and leads by company name, city, or mobile.', {
      search: { type: 'string', description: 'Optional search keyword' },
    }),
    tool('create_client_or_lead', 'Register a new client or prospective lead in CRM.', {
      companyName: { type: 'string', description: 'Company, shop, or customer name' },
      primaryMobile: { type: 'string', description: 'Primary mobile phone number' },
      city: { type: 'string', description: 'City name' },
      state: { type: 'string', description: 'State name' },
      businessCategory: { type: 'string', description: 'RETAIL_SHOP, MEDICAL_STORE, JEWELLERY_SHOP, HOTEL_RESTAURANT, CONSTRUCTION_COMPANY, OTHER' },
      isLead: { type: 'boolean', description: 'true if lead, false if customer' },
      leadSource: { type: 'string', description: 'GOOGLE_MAPS, DIRECT_VISIT, WEBSITE, REFERRAL, WHATSAPP, OTHER' },
      creditLimit: { type: 'number', description: 'Credit limit in INR' },
      googleMapsUrl: { type: 'string', description: 'Optional Google Maps link or lat,lng' },
    }, ['companyName', 'primaryMobile']),
    tool('update_client', 'Edit an existing client or lead.', {
      clientId: { type: 'string', description: 'Client ID' },
      companyName: { type: 'string' },
      primaryMobile: { type: 'string' },
      city: { type: 'string' },
      state: { type: 'string' },
      fullAddress: { type: 'string' },
      googleMapsUrl: { type: 'string' },
      distanceKm: { type: 'number' },
      creditLimit: { type: 'number' },
      notes: { type: 'string' },
    }, ['clientId']),
    tool('delete_client', 'Soft-delete a client or lead (moves to trash).', {
      clientId: { type: 'string', description: 'Client ID' },
    }, ['clientId']),
    tool('update_client_status', 'Update client/lead status (NEW_LEAD, CONTACTED, INTERESTED, MEETING_SCHEDULED, DEMO_GIVEN, QUOTATION_SENT, NEGOTIATION, CONVERTED_CUSTOMER, LOST).', {
      clientId: { type: 'string' },
      status: { type: 'string' },
      note: { type: 'string' },
    }, ['clientId', 'status']),

    tool('list_follow_ups', 'List all CRM follow-ups.'),
    tool('schedule_follow_up', 'Schedule a follow-up reminder for a client.', {
      clientId: { type: 'string' },
      title: { type: 'string' },
      dueDate: { type: 'string', description: 'YYYY-MM-DD' },
      priority: { type: 'string', description: 'LOW, MEDIUM, HIGH, URGENT' },
      description: { type: 'string' },
    }, ['clientId', 'title', 'dueDate']),
    tool('update_follow_up', 'Edit or mark completed a follow-up.', {
      followUpId: { type: 'string' },
      status: { type: 'string', description: 'PENDING, COMPLETED, CANCELLED' },
      title: { type: 'string' },
      dueDate: { type: 'string' },
      priority: { type: 'string' },
    }, ['followUpId']),
    tool('delete_follow_up', 'Delete a follow-up.', {
      followUpId: { type: 'string' },
    }, ['followUpId']),

    tool('list_products', 'List software products, digital services, and pricing plans.'),
    tool('create_product', 'Create a new software product or service.', {
      name: { type: 'string' },
      category: { type: 'string', description: 'SOFTWARE or DIGITAL_SERVICE' },
      subCategory: { type: 'string', description: 'JEWELLERY_ERP, HOTEL_POS, MEDICAL_BILLING, WEBSITE_DEVELOPMENT, ANDROID_APP, etc.' },
      basePrice: { type: 'number' },
      gstRate: { type: 'number' },
    }, ['name', 'category', 'subCategory', 'basePrice']),
    tool('update_product', 'Update a product or service.', {
      productId: { type: 'string' },
      name: { type: 'string' },
      basePrice: { type: 'number' },
      gstRate: { type: 'number' },
      description: { type: 'string' },
    }, ['productId']),
    tool('delete_product', 'Delete a product or service.', {
      productId: { type: 'string' },
    }, ['productId']),

    tool('list_quotations', 'List all quotations.'),
    tool('create_quotation', 'Create a quotation for a client with a line item.', {
      clientId: { type: 'string' },
      expiryDate: { type: 'string', description: 'YYYY-MM-DD' },
      itemName: { type: 'string' },
      quantity: { type: 'number' },
      unitPrice: { type: 'number' },
      gstRate: { type: 'number' },
    }, ['clientId', 'expiryDate', 'itemName', 'unitPrice']),
    tool('update_quotation', 'Edit quotation status, expiry date, or notes.', {
      quotationId: { type: 'string' },
      status: { type: 'string', description: 'DRAFT, SENT, ACCEPTED, REJECTED, EXPIRED' },
      expiryDate: { type: 'string' },
      notes: { type: 'string' },
    }, ['quotationId']),
    tool('convert_quotation_to_invoice', 'Convert an existing quotation directly into a Tax Invoice.', {
      quotationId: { type: 'string' },
    }, ['quotationId']),
    tool('delete_quotation', 'Move a quotation to trash.', {
      quotationId: { type: 'string' },
    }, ['quotationId']),

    tool('list_purchase_orders', 'List customer purchase orders (POs).'),
    tool('create_purchase_order', 'Record a customer purchase order.', {
      customerPoNumber: { type: 'string' },
      clientId: { type: 'string' },
      poAmount: { type: 'number' },
      gstRate: { type: 'number' },
      status: { type: 'string', description: 'RECEIVED, APPROVED, IN_PROGRESS, COMPLETED' },
    }, ['customerPoNumber', 'clientId', 'poAmount']),
    tool('update_purchase_order', 'Edit a purchase order.', {
      poId: { type: 'string' },
      status: { type: 'string' },
      poAmount: { type: 'number' },
      notes: { type: 'string' },
    }, ['poId']),
    tool('delete_purchase_order', 'Move a purchase order to trash.', {
      poId: { type: 'string' },
    }, ['poId']),

    tool('list_invoices', 'List invoices, totals, and outstanding balances.'),
    tool('create_invoice', 'Issue a new invoice for a client.', {
      clientId: { type: 'string' },
      dueDate: { type: 'string', description: 'YYYY-MM-DD' },
      invoiceType: { type: 'string', description: 'TAX_INVOICE, PROFORMA, ADVANCE' },
      itemName: { type: 'string' },
      quantity: { type: 'number' },
      unitPrice: { type: 'number' },
      gstRate: { type: 'number' },
    }, ['clientId', 'dueDate', 'itemName', 'unitPrice']),
    tool('update_invoice', 'Edit invoice dueDate, notes, or type.', {
      invoiceId: { type: 'string' },
      dueDate: { type: 'string' },
      notes: { type: 'string' },
      invoiceType: { type: 'string' },
    }, ['invoiceId']),
    tool('cancel_invoice', 'Cancel an invoice (retained in audit trail).', {
      invoiceId: { type: 'string' },
      reason: { type: 'string' },
    }, ['invoiceId', 'reason']),
    tool('delete_invoice', 'Move an invoice to trash.', {
      invoiceId: { type: 'string' },
    }, ['invoiceId']),

    tool('list_payments', 'List customer payments.'),
    tool('record_payment', 'Record a payment receipt for a client (and optional invoice).', {
      clientId: { type: 'string' },
      invoiceId: { type: 'string' },
      amount: { type: 'number' },
      paymentMode: { type: 'string', description: 'UPI, CASH, BANK_TRANSFER, NEFT, IMPS, CHEQUE' },
      referenceNumber: { type: 'string' },
    }, ['clientId', 'amount', 'paymentMode']),
    tool('update_payment', 'Edit an existing payment receipt (auto-recalculates invoice balance).', {
      paymentId: { type: 'string' },
      amount: { type: 'number' },
      paymentMode: { type: 'string' },
      referenceNumber: { type: 'string' },
      notes: { type: 'string' },
    }, ['paymentId']),
    tool('delete_payment', 'Delete a payment receipt.', {
      paymentId: { type: 'string' },
    }, ['paymentId']),

    tool('list_expenses', 'List recorded business expenses.'),
    tool('create_expense', 'Log a business expense (Salaries, Marketing, Hosting, Travel, Office, etc.).', {
      title: { type: 'string' },
      category: { type: 'string', description: 'MARKETING, HOSTING, TRAVEL, OFFICE_EXPENSES, EMPLOYEE_SALARIES, HARDWARE, MISCELLANEOUS' },
      amount: { type: 'number' },
      paymentMode: { type: 'string', description: 'UPI, CASH, BANK_TRANSFER' },
      vendorName: { type: 'string' },
    }, ['title', 'category', 'amount']),
    tool('delete_expense', 'Move an expense to trash.', {
      expenseId: { type: 'string' },
    }, ['expenseId']),

    tool('list_commissions', 'List referral/partner commissions.'),
    tool('update_commission', 'Edit commission eligible invoice price basis, rate, or status.', {
      commissionId: { type: 'string' },
      eligibleAmount: { type: 'number' },
      rate: { type: 'number' },
      status: { type: 'string', description: 'PENDING, ELIGIBLE, APPROVED, PAID, CANCELLED' },
      notes: { type: 'string' },
    }, ['commissionId']),

    tool('list_employees', 'List employees, developers, marketers, and performance metrics.'),
    tool('create_employee', 'Add an employee, developer, freelancer, or sales executive.', {
      fullName: { type: 'string' },
      phone: { type: 'string' },
      email: { type: 'string' },
      roleTitle: { type: 'string' },
      monthlySalary: { type: 'number' },
    }, ['fullName', 'phone', 'email', 'roleTitle']),

    tool('list_projects', 'List projects, completion percentages, tasks, and profitability.'),
    tool('create_project', 'Create a new project for a client.', {
      name: { type: 'string' },
      clientId: { type: 'string' },
      projectValue: { type: 'number' },
      status: { type: 'string', description: 'PLANNING, DESIGN, DEVELOPMENT, TESTING, CLIENT_REVIEW, DEPLOYMENT, COMPLETED' },
    }, ['name', 'clientId', 'projectValue']),
    tool('update_project', 'Edit a project (name, value, deadline, status).', {
      projectId: { type: 'string' },
      name: { type: 'string' },
      projectValue: { type: 'number' },
      status: { type: 'string' },
      deadline: { type: 'string' },
    }, ['projectId']),
    tool('update_project_status', 'Update project stage or completion percentage.', {
      projectId: { type: 'string' },
      status: { type: 'string' },
      completionPercentage: { type: 'number' },
    }, ['projectId']),
    tool('create_project_task', 'Add a task to an existing project.', {
      projectId: { type: 'string' },
      title: { type: 'string' },
      priority: { type: 'string', description: 'LOW, MEDIUM, HIGH, URGENT' },
    }, ['projectId', 'title']),
    tool('delete_project', 'Move a project to trash.', {
      projectId: { type: 'string' },
    }, ['projectId']),

    tool('list_campaigns', 'List marketing campaigns.'),
    tool('create_campaign', 'Create a new marketing campaign.', {
      name: { type: 'string' },
      leadSource: { type: 'string', description: 'GOOGLE_MAPS, INSTAGRAM, FACEBOOK, LINKEDIN, ADVERTISEMENT' },
      budget: { type: 'number' },
      targetCity: { type: 'string' },
    }, ['name', 'leadSource']),

    tool('get_business_settings', 'Read company business settings and configuration.'),
    tool('update_business_settings', 'Update company business settings (companyName, phone, email, address, upiId, defaultGstRate, googleMapsUrl, latitude, longitude).', {
      companyName: { type: 'string' },
      phone: { type: 'string' },
      email: { type: 'string' },
      address: { type: 'string' },
      upiId: { type: 'string' },
      defaultGstRate: { type: 'number' },
      googleMapsUrl: { type: 'string' },
      latitude: { type: 'number' },
      longitude: { type: 'number' },
    }),
  ];
}

interface ToolOutcome {
  resultText: string;
  mutated: boolean;
  summary: string;
  route?: string;
  settingsChanged?: boolean;
}

function permDenied(label: string): ToolOutcome {
  return {
    resultText: JSON.stringify({ error: `Permission '${label}' is disabled in Settings -> AI Copilot.` }),
    mutated: false,
    summary: `Blocked: ${label} permission off`,
  };
}

async function executeTool(
  name: string,
  args: Record<string, any>,
  perms: AiPermissions
): Promise<ToolOutcome> {
  const safeReq = async (path: string, init?: RequestInit) => {
    try {
      const data = await apiRequest<any>(path, init);
      return { ok: true as const, data };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : 'Request failed' };
    }
  };

  switch (name) {
    case 'get_business_summary': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/analytics/dashboard');
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: false,
        summary: 'Fetched Dashboard KPIs',
        route: '/',
      };
    }
    case 'get_intelligence_report': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/analytics/intelligence');
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: false,
        summary: 'Fetched BI & Conversion Report',
        route: '/analytics',
      };
    }
    case 'get_financial_summary': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/finance/summary');
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: false,
        summary: 'Fetched Finance P&L & Remaining Cash',
        route: '/finance',
      };
    }
    case 'list_notifications': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/system/notifications');
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: false,
        summary: 'Checked Business Alerts',
        route: '/',
      };
    }
    case 'list_clients': {
      if (!perms.read) return permDenied('Read Analytics');
      const q = args.search ? `?search=${encodeURIComponent(String(args.search))}` : '';
      const r = await safeReq(`/clients${q}`);
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: false,
        summary: 'Searched Clients & Leads',
        route: '/clients',
      };
    }
    case 'create_client_or_lead': {
      if (!perms.create) return permDenied('Create Records');
      const r = await safeReq('/clients', { method: 'POST', body: JSON.stringify(args) });
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: r.ok,
        summary: r.ok ? `Created ${args.companyName}` : `Create failed: ${r.error}`,
        route: r.ok && r.data?.id ? `/clients/${r.data.id}` : '/clients',
      };
    }
    case 'update_client': {
      if (!perms.edit) return permDenied('Edit Records');
      const { clientId, ...rest } = args;
      const r = await safeReq(`/clients/${clientId}`, { method: 'PUT', body: JSON.stringify(rest) });
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: r.ok,
        summary: r.ok ? 'Updated Client' : `Update failed: ${r.error}`,
        route: r.ok ? `/clients/${clientId}` : undefined,
      };
    }
    case 'delete_client': {
      if (!perms.delete) return permDenied('Delete Records');
      const r = await safeReq(`/clients/${args.clientId}`, { method: 'DELETE' });
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: r.ok,
        summary: r.ok ? 'Deleted Client' : `Delete failed: ${r.error}`,
        route: r.ok ? '/clients' : undefined,
      };
    }
    case 'update_client_status': {
      if (!perms.edit) return permDenied('Edit Records');
      const { clientId, status, note } = args;
      const r =
        status === 'CONVERTED_CUSTOMER'
          ? await safeReq(`/clients/${clientId}/convert`, {
              method: 'POST',
              body: JSON.stringify({ note: note || 'Converted via AI' }),
            })
          : await safeReq(`/clients/${clientId}/status`, {
              method: 'POST',
              body: JSON.stringify({ status, note: note || 'Updated via AI' }),
            });
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: r.ok,
        summary: r.ok ? `Status -> ${status}` : `Failed: ${r.error}`,
        route: r.ok ? `/clients/${clientId}` : undefined,
      };
    }
    case 'list_follow_ups': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/clients/follow-ups/all');
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: false,
        summary: 'Listed Follow-ups',
        route: '/leads',
      };
    }
    case 'schedule_follow_up': {
      if (!perms.create) return permDenied('Create Records');
      const { clientId, ...rest } = args;
      const r = await safeReq(`/clients/${clientId}/follow-ups`, { method: 'POST', body: JSON.stringify(rest) });
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: r.ok,
        summary: r.ok ? 'Scheduled Follow-up' : `Failed: ${r.error}`,
        route: r.ok ? '/leads' : undefined,
      };
    }
    case 'update_follow_up': {
      if (!perms.edit) return permDenied('Edit Records');
      const { followUpId, ...rest } = args;
      const r = await safeReq(`/clients/follow-ups/${followUpId}`, { method: 'PATCH', body: JSON.stringify(rest) });
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: r.ok,
        summary: r.ok ? 'Updated Follow-up' : `Failed: ${r.error}`,
        route: r.ok ? '/leads' : undefined,
      };
    }
    case 'delete_follow_up': {
      if (!perms.delete) return permDenied('Delete Records');
      const r = await safeReq(`/clients/follow-ups/${args.followUpId}`, { method: 'DELETE' });
      return {
        resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }),
        mutated: r.ok,
        summary: r.ok ? 'Deleted Follow-up' : `Failed: ${r.error}`,
        route: r.ok ? '/leads' : undefined,
      };
    }
    case 'list_products': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/products');
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: false, summary: 'Listed Products', route: '/products' };
    }
    case 'create_product': {
      if (!perms.create) return permDenied('Create Records');
      const r = await safeReq('/products', { method: 'POST', body: JSON.stringify(args) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? `Created Product ${args.name}` : `Failed: ${r.error}`, route: r.ok ? '/products' : undefined };
    }
    case 'update_product': {
      if (!perms.edit) return permDenied('Edit Records');
      const { productId, ...rest } = args;
      const r = await safeReq(`/products/${productId}`, { method: 'PUT', body: JSON.stringify(rest) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Updated Product' : `Failed: ${r.error}`, route: r.ok ? '/products' : undefined };
    }
    case 'delete_product': {
      if (!perms.delete) return permDenied('Delete Records');
      const r = await safeReq(`/products/${args.productId}`, { method: 'DELETE' });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Deleted Product' : `Failed: ${r.error}`, route: r.ok ? '/products' : undefined };
    }
    case 'list_quotations': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/quotations');
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: false, summary: 'Listed Quotations', route: '/quotations' };
    }
    case 'create_quotation': {
      if (!perms.create) return permDenied('Create Records');
      const payload = {
        clientId: args.clientId,
        expiryDate: args.expiryDate,
        items: [{ itemName: args.itemName, quantity: Number(args.quantity ?? 1), unitPrice: Number(args.unitPrice), gstRate: Number(args.gstRate ?? 18) }],
      };
      const r = await safeReq('/quotations', { method: 'POST', body: JSON.stringify(payload) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Created Quotation' : `Failed: ${r.error}`, route: r.ok ? '/quotations' : undefined };
    }
    case 'update_quotation': {
      if (!perms.edit) return permDenied('Edit Records');
      const { quotationId, ...rest } = args;
      const r = await safeReq(`/quotations/${quotationId}`, { method: 'PUT', body: JSON.stringify(rest) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Updated Quotation' : `Failed: ${r.error}`, route: r.ok ? '/quotations' : undefined };
    }
    case 'convert_quotation_to_invoice': {
      if (!perms.finance) return permDenied('Financial & Billing Edits');
      const r = await safeReq(`/quotations/${args.quotationId}/convert-to-invoice`, { method: 'POST', body: JSON.stringify({ invoiceType: 'TAX_INVOICE' }) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Converted Quote to Invoice' : `Failed: ${r.error}`, route: r.ok ? '/invoices' : undefined };
    }
    case 'delete_quotation': {
      if (!perms.delete) return permDenied('Delete Records');
      const r = await safeReq(`/quotations/${args.quotationId}`, { method: 'DELETE' });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Deleted Quotation' : `Failed: ${r.error}`, route: r.ok ? '/quotations' : undefined };
    }
    case 'list_purchase_orders': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/purchase-orders');
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: false, summary: 'Listed Purchase Orders', route: '/purchase-orders' };
    }
    case 'create_purchase_order': {
      if (!perms.create) return permDenied('Create Records');
      const r = await safeReq('/purchase-orders', { method: 'POST', body: JSON.stringify(args) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Created Purchase Order' : `Failed: ${r.error}`, route: r.ok ? '/purchase-orders' : undefined };
    }
    case 'update_purchase_order': {
      if (!perms.edit) return permDenied('Edit Records');
      const { poId, ...rest } = args;
      const r = await safeReq(`/purchase-orders/${poId}`, { method: 'PUT', body: JSON.stringify(rest) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Updated Purchase Order' : `Failed: ${r.error}`, route: r.ok ? '/purchase-orders' : undefined };
    }
    case 'delete_purchase_order': {
      if (!perms.delete) return permDenied('Delete Records');
      const r = await safeReq(`/purchase-orders/${args.poId}`, { method: 'DELETE' });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Deleted Purchase Order' : `Failed: ${r.error}`, route: r.ok ? '/purchase-orders' : undefined };
    }
    case 'list_invoices': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/invoices');
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: false, summary: 'Listed Invoices', route: '/invoices' };
    }
    case 'create_invoice': {
      if (!perms.finance) return permDenied('Financial & Billing Edits');
      const payload = {
        clientId: args.clientId,
        dueDate: args.dueDate,
        invoiceType: args.invoiceType || 'TAX_INVOICE',
        allowCreditLimitOverride: true,
        items: [{ itemName: args.itemName, quantity: Number(args.quantity ?? 1), unitPrice: Number(args.unitPrice), gstRate: Number(args.gstRate ?? 18) }],
      };
      const r = await safeReq('/invoices', { method: 'POST', body: JSON.stringify(payload) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Issued Invoice' : `Failed: ${r.error}`, route: r.ok ? '/invoices' : undefined };
    }
    case 'update_invoice': {
      if (!perms.finance) return permDenied('Financial & Billing Edits');
      const { invoiceId, ...rest } = args;
      const r = await safeReq(`/invoices/${invoiceId}`, { method: 'PUT', body: JSON.stringify(rest) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Updated Invoice' : `Failed: ${r.error}`, route: r.ok ? '/invoices' : undefined };
    }
    case 'cancel_invoice': {
      if (!perms.finance) return permDenied('Financial & Billing Edits');
      const r = await safeReq(`/invoices/${args.invoiceId}/cancel`, { method: 'POST', body: JSON.stringify({ reason: args.reason || 'Cancelled via AI' }) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Cancelled Invoice' : `Failed: ${r.error}`, route: r.ok ? '/invoices' : undefined };
    }
    case 'delete_invoice': {
      if (!perms.delete) return permDenied('Delete Records');
      const r = await safeReq(`/invoices/${args.invoiceId}`, { method: 'DELETE' });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Deleted Invoice' : `Failed: ${r.error}`, route: r.ok ? '/invoices' : undefined };
    }
    case 'list_payments': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/payments');
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: false, summary: 'Listed Payments', route: '/payments' };
    }
    case 'record_payment': {
      if (!perms.finance) return permDenied('Financial & Billing Edits');
      const r = await safeReq('/payments', { method: 'POST', body: JSON.stringify(args) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? `Recorded Payment ₹${args.amount}` : `Failed: ${r.error}`, route: r.ok ? '/payments' : undefined };
    }
    case 'update_payment': {
      if (!perms.finance) return permDenied('Financial & Billing Edits');
      const { paymentId, ...rest } = args;
      const r = await safeReq(`/payments/${paymentId}`, { method: 'PUT', body: JSON.stringify(rest) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Updated Payment' : `Failed: ${r.error}`, route: r.ok ? '/payments' : undefined };
    }
    case 'delete_payment': {
      if (!perms.delete) return permDenied('Delete Records');
      const r = await safeReq(`/payments/${args.paymentId}`, { method: 'DELETE' });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Deleted Payment' : `Failed: ${r.error}`, route: r.ok ? '/payments' : undefined };
    }
    case 'list_expenses': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/finance/expenses');
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: false, summary: 'Listed Expenses', route: '/finance' };
    }
    case 'create_expense': {
      if (!perms.finance) return permDenied('Financial & Billing Edits');
      const r = await safeReq('/finance/expenses', { method: 'POST', body: JSON.stringify(args) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? `Logged Expense ₹${args.amount}` : `Failed: ${r.error}`, route: r.ok ? '/finance' : undefined };
    }
    case 'delete_expense': {
      if (!perms.delete) return permDenied('Delete Records');
      const r = await safeReq(`/finance/expenses/${args.expenseId}`, { method: 'DELETE' });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Deleted Expense' : `Failed: ${r.error}`, route: r.ok ? '/finance' : undefined };
    }
    case 'list_commissions': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/commissions');
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: false, summary: 'Listed Commissions', route: '/commissions' };
    }
    case 'update_commission': {
      if (!perms.finance) return permDenied('Financial & Billing Edits');
      const { commissionId, ...rest } = args;
      const r = await safeReq(`/commissions/${commissionId}`, { method: 'PUT', body: JSON.stringify(rest) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Updated Commission' : `Failed: ${r.error}`, route: r.ok ? '/commissions' : undefined };
    }
    case 'list_employees': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/employees');
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: false, summary: 'Listed Employees', route: '/employees' };
    }
    case 'create_employee': {
      if (!perms.create) return permDenied('Create Records');
      const r = await safeReq('/employees', { method: 'POST', body: JSON.stringify(args) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? `Added Employee ${args.fullName}` : `Failed: ${r.error}`, route: r.ok ? '/employees' : undefined };
    }
    case 'list_projects': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/projects');
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: false, summary: 'Listed Projects', route: '/projects' };
    }
    case 'create_project': {
      if (!perms.create) return permDenied('Create Records');
      const r = await safeReq('/projects', { method: 'POST', body: JSON.stringify(args) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? `Created Project ${args.name}` : `Failed: ${r.error}`, route: r.ok ? '/projects' : undefined };
    }
    case 'update_project': {
      if (!perms.edit) return permDenied('Edit Records');
      const { projectId, ...rest } = args;
      const r = await safeReq(`/projects/${projectId}`, { method: 'PUT', body: JSON.stringify(rest) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Updated Project' : `Failed: ${r.error}`, route: r.ok ? '/projects' : undefined };
    }
    case 'update_project_status': {
      if (!perms.edit) return permDenied('Edit Records');
      const { projectId, ...rest } = args;
      const r = await safeReq(`/projects/${projectId}`, { method: 'PATCH', body: JSON.stringify(rest) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Updated Project Status' : `Failed: ${r.error}`, route: r.ok ? '/projects' : undefined };
    }
    case 'create_project_task': {
      if (!perms.create) return permDenied('Create Records');
      const { projectId, ...rest } = args;
      const r = await safeReq(`/projects/${projectId}/tasks`, { method: 'POST', body: JSON.stringify(rest) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? `Added Task: ${args.title}` : `Failed: ${r.error}`, route: r.ok ? '/projects' : undefined };
    }
    case 'delete_project': {
      if (!perms.delete) return permDenied('Delete Records');
      const r = await safeReq(`/projects/${args.projectId}`, { method: 'DELETE' });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? 'Deleted Project' : `Failed: ${r.error}`, route: r.ok ? '/projects' : undefined };
    }
    case 'list_campaigns': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/marketing/campaigns');
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: false, summary: 'Listed Campaigns', route: '/marketing' };
    }
    case 'create_campaign': {
      if (!perms.create) return permDenied('Create Records');
      const r = await safeReq('/marketing/campaigns', { method: 'POST', body: JSON.stringify(args) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, summary: r.ok ? `Created Campaign ${args.name}` : `Failed: ${r.error}`, route: r.ok ? '/marketing' : undefined };
    }
    case 'get_business_settings': {
      if (!perms.read) return permDenied('Read Analytics');
      const r = await safeReq('/settings');
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: false, summary: 'Read Business Settings', route: '/settings' };
    }
    case 'update_business_settings': {
      if (!perms.edit) return permDenied('Edit Records');
      const r = await safeReq('/settings', { method: 'PUT', body: JSON.stringify(args) });
      return { resultText: r.ok ? compactPayload(r.data) : JSON.stringify({ error: r.error }), mutated: r.ok, settingsChanged: r.ok, summary: r.ok ? 'Updated Business Settings' : `Failed: ${r.error}`, route: r.ok ? '/settings' : undefined };
    }
    default:
      return { resultText: '{"error":"Unknown tool"}', mutated: false, summary: '' };
  }
}

async function callGeminiInteractions(
  apiKey: string,
  systemInstruction: string,
  inputHistory: unknown[],
  signal: AbortSignal
): Promise<{ data?: any; error?: string }> {
  const candidates = [
    { url: 'https://generativelanguage.googleapis.com/v1/interactions', model: 'gemini-4-hydrogen' },
    { url: 'https://generativelanguage.googleapis.com/v1/interactions', model: 'gemini-3.5-flash-lite' },
    { url: 'https://generativelanguage.googleapis.com/v1beta/interactions', model: 'gemini-3.5-flash-lite' },
  ];
  const tools = buildTools();
  let lastError = 'Unable to connect to Gemini API.';

  for (const c of candidates) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const timeoutController = new AbortController();
    const timer = window.setTimeout(() => timeoutController.abort(), 30000);
    const onParentAbort = () => timeoutController.abort();
    signal.addEventListener('abort', onParentAbort, { once: true });

    try {
      const resp = await fetch(c.url, {
        method: 'POST',
        headers: {
          'x-goog-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: c.model,
          store: false,
          system_instruction: systemInstruction,
          tools,
          input: inputHistory,
        }),
        signal: timeoutController.signal,
      });

      const raw = await resp.text();
      if (resp.ok) {
        return { data: JSON.parse(raw) };
      }

      let msg = raw;
      try {
        msg = JSON.parse(raw)?.error?.message || raw;
      } catch {
        // ignore
      }
      lastError = `Gemini error (HTTP ${resp.status}, ${c.model}): ${msg}`;
      if (![429, 404, 500, 503].includes(resp.status)) {
        return { error: lastError };
      }
    } catch (err) {
      if (signal.aborted) throw err;
      lastError = err instanceof Error ? `Network/timeout error (${c.model}): ${err.message}` : lastError;
    } finally {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', onParentAbort);
    }
  }

  return { error: lastError };
}

export async function runGeminiCopilotTurn(params: {
  prompt: string;
  imageBase64?: string | null;
  imageMimeType?: string;
  apiKey: string;
  permissions: AiPermissions;
  previousTurns: unknown[][];
  signal: AbortSignal;
  onProgress: (status: string) => void;
}): Promise<{ response: AiChatResponse; updatedTurns: unknown[][] }> {
  const { prompt, imageBase64, imageMimeType = 'image/jpeg', apiKey, permissions, previousTurns, signal, onProgress } = params;
  const trimmedKey = apiKey.trim();

  if (!trimmedKey) {
    try {
      const res = await apiRequest<{ answer: string }>('/analytics/assistant', {
        method: 'POST',
        body: JSON.stringify({ question: prompt }),
      });
      return {
        response: {
          reply: `${res.answer}\n\n*(Tip: Add your Gemini API key in **Settings -> AI Copilot** or the ⚙️ gear above to unlock full editing, image scanning, and multi-turn control.)*`,
          actionsExecuted: [],
          changedRoutes: [],
          requiresRefresh: false,
        },
        updatedTurns: previousTurns,
      };
    } catch (err) {
      return {
        response: {
          reply: err instanceof Error ? err.message : 'Please add your Gemini API key in Settings to use AI Copilot.',
          actionsExecuted: [],
          changedRoutes: [],
          requiresRefresh: false,
        },
        updatedTurns: previousTurns,
      };
    }
  }

  const contentArr: unknown[] = [{ type: 'text', text: prompt }];
  if (imageBase64) {
    contentArr.push({ type: 'image', data: imageBase64, mime_type: imageMimeType });
  }

  const userStep: Record<string, unknown> = { type: 'user_input', content: contentArr };
  const currentTurnSteps: Record<string, unknown>[] = [userStep];
  const workingHistory: unknown[] = [];
  previousTurns.slice(-3).forEach((t) => t.forEach((s) => workingHistory.push(s)));
  workingHistory.push(userStep);

  const actionsExecuted: string[] = [];
  const changedRoutes = new Set<string>();
  let requiresRefresh = false;
  let settingsChanged = false;

  const systemInstruction =
    'You are Omniverse Logix AI Operations Copilot with full access to read, analyze, create, edit, and manage the entire platform (CRM, Leads, Follow-ups, Products, Quotations, Purchase Orders, Invoices, Payments, Expenses, Commissions, Employees, Projects, Marketing, Settings). Always respect permissions enforced by tools. Search IDs first before editing or deleting. When you change anything, mention the exact change clearly and concisely in INR (₹).';

  for (let round = 0; round < 4; round++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    onProgress(round === 0 ? 'Thinking with Gemini...' : `Processing step ${round + 1}...`);

    const { data, error } = await callGeminiInteractions(trimmedKey, systemInstruction, workingHistory, signal);
    if (!data) {
      return {
        response: {
          reply: error || 'Gemini request failed.',
          actionsExecuted,
          changedRoutes: Array.from(changedRoutes),
          requiresRefresh,
          settingsChanged,
        },
        updatedTurns: previousTurns,
      };
    }

    const steps: Record<string, unknown>[] = Array.isArray(data.steps) ? data.steps : [];
    const pendingCalls: Record<string, any>[] = [];
    const textOutputs: string[] = [];

    for (const step of steps) {
      workingHistory.push(step);
      currentTurnSteps.push(step);
      if (step.type === 'function_call') {
        pendingCalls.push(step);
      } else if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content as { type?: string; text?: string }[]) {
          if (part.type === 'text' && part.text) {
            textOutputs.push(part.text);
          }
        }
      }
    }

    if (pendingCalls.length === 0) {
      const memoryTurn = currentTurnSteps.map((s, idx) => {
        if (idx === 0 && imageBase64) {
          return {
            type: 'user_input',
            content: [{ type: 'text', text: `[Image attached] ${prompt}` }],
          };
        }
        return compactTurnStep(s);
      });
      const updatedTurns = [...previousTurns, memoryTurn].slice(-6);
      return {
        response: {
          reply: textOutputs.join('\n').trim() || 'Done.',
          actionsExecuted,
          changedRoutes: Array.from(changedRoutes),
          requiresRefresh,
          settingsChanged,
        },
        updatedTurns,
      };
    }

    for (const call of pendingCalls) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const fnName = String(call.name || '');
      const callId = String(call.id || '');
      const fnArgs = (call.arguments && typeof call.arguments === 'object' ? call.arguments : {}) as Record<string, any>;
      onProgress(`Executing: ${fnName.replace(/_/g, ' ')}...`);

      const outcome = await executeTool(fnName, fnArgs, permissions);
      if (outcome.mutated) requiresRefresh = true;
      if (outcome.settingsChanged) settingsChanged = true;
      if (outcome.summary) actionsExecuted.push(outcome.summary);
      if (outcome.route) changedRoutes.add(outcome.route);

      const resultStep: Record<string, unknown> = {
        type: 'function_result',
        name: fnName,
        call_id: callId,
        result: [{ type: 'text', text: compactPayload(outcome.resultText, 3500) }],
      };
      workingHistory.push(resultStep);
      currentTurnSteps.push(resultStep);
    }
  }

  return {
    response: {
      reply: 'Completed requested operations.',
      actionsExecuted,
      changedRoutes: Array.from(changedRoutes),
      requiresRefresh,
      settingsChanged,
    },
    updatedTurns: previousTurns,
  };
}

