import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { useAuth } from './AuthContext';

export interface BusinessSettingsData {
  companyName: string;
  tagline: string;
  logoUrl?: string | null;
  signatureUrl?: string | null;
  address: string;
  city: string;
  state: string;
  country: string;
  latitude?: number | null;
  longitude?: number | null;
  phone: string;
  email: string;
  website: string;
  googleMapsUrl?: string | null;
  gstin: string;
  pan: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  bankBranch: string;
  upiId: string;
  defaultGstRate: number;
  defaultPaymentTerms: string;
  defaultTermsConditions: string;
  defaultCurrency: string;
  supportedCurrencies: string[];
  customClientCategories: string[];
  financialYearStartMonth: number;
  geminiApiKey?: string | null;
  aiPermissions?: {
    read: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
    finance: boolean;
  };
}

export interface DateFilterState {
  preset: 'all' | 'today' | 'week' | 'month' | 'quarter' | 'fy' | 'day' | 'specific_month' | 'specific_year' | 'custom';
  from: string;
  to: string;
  day: string;
  month: string;
  year: string;
}

export function buildDateQueryParams(dateFilter: DateFilterState): URLSearchParams {
  const params = new URLSearchParams();
  if (dateFilter.preset === 'day' && dateFilter.day) {
    params.set('day', dateFilter.day);
  } else if (dateFilter.preset === 'specific_month' && dateFilter.month) {
    params.set('month', dateFilter.month);
    params.set('year', dateFilter.year || String(new Date().getFullYear()));
  } else if (dateFilter.preset === 'specific_year' && dateFilter.year) {
    params.set('year', dateFilter.year);
  } else if (dateFilter.preset === 'custom' && dateFilter.from && dateFilter.to) {
    params.set('preset', 'custom');
    params.set('from', dateFilter.from);
    params.set('to', dateFilter.to);
  } else if (dateFilter.preset !== 'all') {
    params.set('preset', dateFilter.preset);
  }
  return params;
}

interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface AppContextValue {
  darkMode: boolean;
  toggleDarkMode: () => void;
  settings: BusinessSettingsData | null;
  refreshSettings: () => Promise<void>;
  dateFilter: DateFilterState;
  setDateFilter: React.Dispatch<React.SetStateAction<DateFilterState>>;
  formatMoney: (amount: number | string | null | undefined, currency?: string) => string;
  notify: (message: string, type?: 'success' | 'error' | 'info') => void;
  dataVersion: number;
  bumpDataVersion: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('ol_theme') === 'dark');
  const [settings, setSettings] = useState<BusinessSettingsData | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [dataVersion, setDataVersion] = useState(0);
  const bumpDataVersion = () => setDataVersion((v) => v + 1);
  const [dateFilter, setDateFilter] = useState<DateFilterState>({
    preset: 'all',
    from: '',
    to: '',
    day: new Date().toISOString().slice(0, 10),
    month: String(new Date().getMonth() + 1),
    year: String(new Date().getFullYear()),
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('ol_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const refreshSettings = async () => {
    if (!user) return;
    try {
      const data = await apiRequest<BusinessSettingsData>('/settings');
      setSettings(data);
    } catch {
      // ignore if unauthorized
    }
  };

  useEffect(() => {
    if (user) {
      refreshSettings();
    }
  }, [user]);

  const toggleDarkMode = () => setDarkMode((prev) => !prev);

  const notify = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const formatMoney = (amount: number | string | null | undefined, currency?: string) => {
    const cur = currency || settings?.defaultCurrency || 'INR';
    const num = Number(amount || 0);
    const sym = CURRENCY_SYMBOLS[cur] || `${cur} `;
    const locale = cur === 'INR' ? 'en-IN' : 'en-US';
    return `${sym}${num.toLocaleString(locale, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })}`;
  };

  return (
    <AppContext.Provider
      value={{
        darkMode,
        toggleDarkMode,
        settings,
        refreshSettings,
        dateFilter,
        setDateFilter,
        formatMoney,
        notify,
        dataVersion,
        bumpDataVersion,
      }}
    >
      {children}
      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 no-print">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-3 rounded-lg shadow-lg text-sm font-medium text-white flex items-center gap-2 transition-all ${
              t.type === 'error'
                ? 'bg-red-600'
                : t.type === 'info'
                ? 'bg-blue-600'
                : 'bg-emerald-600'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

