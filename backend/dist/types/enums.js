"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROLE_PERMISSIONS = exports.PROJECT_STATUSES = exports.PAYMENT_STRUCTURES = exports.EMPLOYEE_CATEGORIES = exports.REVENUE_CATEGORIES = exports.EXPENSE_CATEGORIES = exports.PAYMENT_MODES = exports.INVOICE_STATUSES = exports.INVOICE_TYPES = exports.PO_STATUSES = exports.QUOTATION_STATUSES = exports.PLAN_NAMES = exports.SERVICE_SUBCATEGORIES = exports.SOFTWARE_SUBCATEGORIES = exports.PRODUCT_CATEGORIES = exports.MARKET_SCOPES = exports.LOCATION_TYPES = exports.BUSINESS_CATEGORIES = exports.CLIENT_SIZES = exports.LEAD_SOURCES = exports.CLIENT_STATUSES = exports.USER_ROLES = void 0;
exports.USER_ROLES = [
    'SUPER_ADMIN',
    'ADMIN',
    'ACCOUNTANT',
    'SALES_MANAGER',
    'SALES_EXECUTIVE',
    'DEVELOPER',
    'MARKETER',
    'HR_MANAGER',
];
exports.CLIENT_STATUSES = [
    'NEW_LEAD',
    'CONTACTED',
    'INTERESTED',
    'MEETING_SCHEDULED',
    'DEMO_GIVEN',
    'QUOTATION_SENT',
    'NEGOTIATION',
    'CONVERTED_CUSTOMER',
    'NOT_INTERESTED',
    'LOST',
    'FOLLOW_UP_REQUIRED',
];
exports.LEAD_SOURCES = [
    'GOOGLE_MAPS',
    'DIRECT_VISIT',
    'WEBSITE',
    'REFERRAL',
    'WHATSAPP',
    'INSTAGRAM',
    'FACEBOOK',
    'LINKEDIN',
    'COLD_CALLING',
    'EXISTING_CUSTOMER',
    'ADVERTISEMENT',
    'OTHER',
];
exports.CLIENT_SIZES = ['SMALL', 'MEDIUM', 'LARGE', 'ENTERPRISE'];
exports.BUSINESS_CATEGORIES = [
    'RETAIL_SHOP',
    'MEDICAL_STORE',
    'JEWELLERY_SHOP',
    'HOTEL_RESTAURANT',
    'CONSTRUCTION_COMPANY',
    'ELECTRICAL_SHOP',
    'FOOTWEAR_SHOP',
    'GRAPHICS_PRINTING_SHOP',
    'SUPERMARKET_GROCERY',
    'MANUFACTURING',
    'WHOLESALER_DISTRIBUTOR',
    'EDUCATIONAL_INSTITUTION',
    'INDIVIDUAL_CUSTOMER',
    'OTHER',
];
exports.LOCATION_TYPES = [
    'SAME_CITY',
    'NEARBY_CITY',
    'OUT_OF_CITY',
    'OUT_OF_STATE',
    'OUT_OF_COUNTRY',
];
exports.MARKET_SCOPES = ['LOCAL', 'DOMESTIC', 'INTERNATIONAL'];
exports.PRODUCT_CATEGORIES = ['SOFTWARE', 'DIGITAL_SERVICE'];
exports.SOFTWARE_SUBCATEGORIES = [
    'JEWELLERY_ERP',
    'HOTEL_POS',
    'MEDICAL_BILLING',
    'GENERAL_SHOP_BILLING',
    'CONSTRUCTION_BILLING',
    'CUSTOM_ERP',
    'OTHER_SOFTWARE',
];
exports.SERVICE_SUBCATEGORIES = [
    'WEBSITE_DEVELOPMENT',
    'ECOMMERCE_WEBSITE',
    'ANDROID_APP',
    'IOS_APP',
    'WEB_APP',
    'DESKTOP_APP',
    'CUSTOM_SOFTWARE_DEV',
    'API_INTEGRATION',
    'DIGITAL_MARKETING',
    'SEO',
    'MAINTENANCE_SUPPORT',
    'HOSTING_DOMAIN',
];
exports.PLAN_NAMES = [
    'BASIC',
    'STANDARD',
    'PRO',
    'BUSINESS',
    'ENTERPRISE',
    'DEMO',
    'CUSTOM',
];
exports.QUOTATION_STATUSES = [
    'DRAFT',
    'SENT',
    'VIEWED',
    'ACCEPTED',
    'REJECTED',
    'EXPIRED',
    'CONVERTED',
];
exports.PO_STATUSES = [
    'RECEIVED',
    'UNDER_REVIEW',
    'APPROVED',
    'IN_PROGRESS',
    'PARTIALLY_COMPLETED',
    'COMPLETED',
    'CANCELLED',
];
exports.INVOICE_TYPES = [
    'TAX_INVOICE',
    'PROFORMA',
    'ADVANCE',
    'FINAL',
    'CREDIT_NOTE',
    'DEBIT_NOTE',
    'RECURRING',
];
exports.INVOICE_STATUSES = [
    'DRAFT',
    'ISSUED',
    'PARTIALLY_PAID',
    'PAID',
    'OVERDUE',
    'CANCELLED',
];
exports.PAYMENT_MODES = [
    'CASH',
    'UPI',
    'BANK_TRANSFER',
    'NEFT',
    'IMPS',
    'CHEQUE',
    'CREDIT',
    'OTHER',
];
exports.EXPENSE_CATEGORIES = [
    'EMPLOYEE_SALARIES',
    'DEVELOPER_PAYMENTS',
    'MARKETING',
    'ADVERTISING',
    'HOSTING',
    'DOMAIN',
    'SOFTWARE_SUBSCRIPTIONS',
    'TRAVEL',
    'TRANSPORTATION',
    'INTERNET',
    'OFFICE_EXPENSES',
    'HARDWARE',
    'COMMISSIONS',
    'FREELANCER_PAYMENTS',
    'MISCELLANEOUS',
];
exports.REVENUE_CATEGORIES = [
    'SOFTWARE_SALES',
    'WEBSITE_DEVELOPMENT',
    'APPLICATION_DEVELOPMENT',
    'CUSTOM_DEVELOPMENT',
    'HOSTING_REVENUE',
    'MAINTENANCE_REVENUE',
    'RENEWAL_REVENUE',
    'OTHER_REVENUE',
];
exports.EMPLOYEE_CATEGORIES = [
    'SOFTWARE_DEVELOPER',
    'FULL_STACK_DEVELOPER',
    'FRONTEND_DEVELOPER',
    'BACKEND_DEVELOPER',
    'AI_ML_DEVELOPER',
    'ANDROID_DEVELOPER',
    'IOS_DEVELOPER',
    'UI_UX_DESIGNER',
    'DIGITAL_MARKETER',
    'SEO_SPECIALIST',
    'SALES_EXECUTIVE',
    'BUSINESS_DEVELOPMENT_EXECUTIVE',
    'CUSTOMER_SUPPORT',
    'ACCOUNTANT',
    'PROJECT_MANAGER',
    'FREELANCER',
    'OTHER',
];
exports.PAYMENT_STRUCTURES = [
    'FIXED_SALARY',
    'FIXED_PROJECT',
    'COMMISSION_BASED',
    'SALARY_PLUS_COMMISSION',
    'HOURLY',
    'FREELANCE_CONTRACT',
];
exports.PROJECT_STATUSES = [
    'PLANNING',
    'DESIGN',
    'DEVELOPMENT',
    'TESTING',
    'CLIENT_REVIEW',
    'DEPLOYMENT',
    'COMPLETED',
    'ON_HOLD',
];
exports.ROLE_PERMISSIONS = {
    SUPER_ADMIN: [
        'dashboard', 'clients', 'leads', 'products', 'quotations', 'purchase_orders',
        'invoices', 'payments', 'commissions', 'finance', 'analytics', 'employees',
        'payroll', 'projects', 'marketing', 'reports', 'settings', 'system',
    ],
    ADMIN: [
        'dashboard', 'clients', 'leads', 'products', 'quotations', 'purchase_orders',
        'invoices', 'payments', 'commissions', 'finance', 'analytics', 'employees',
        'payroll', 'projects', 'marketing', 'reports', 'settings',
    ],
    ACCOUNTANT: [
        'dashboard', 'clients', 'quotations', 'purchase_orders', 'invoices',
        'payments', 'commissions', 'finance', 'reports',
    ],
    SALES_MANAGER: [
        'dashboard', 'clients', 'leads', 'products', 'quotations', 'purchase_orders',
        'invoices', 'payments', 'commissions', 'analytics', 'marketing', 'reports',
    ],
    SALES_EXECUTIVE: [
        'dashboard', 'clients', 'leads', 'products', 'quotations', 'purchase_orders',
    ],
    DEVELOPER: [
        'dashboard', 'clients', 'products', 'projects',
    ],
    MARKETER: [
        'dashboard', 'clients', 'leads', 'marketing', 'analytics',
    ],
    HR_MANAGER: [
        'dashboard', 'employees', 'payroll', 'projects', 'reports',
    ],
};
