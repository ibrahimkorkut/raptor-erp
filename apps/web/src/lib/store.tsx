'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthUser, BranchSummary, CompanySummary, SupportedCurrency, SupportedLocale, ThemeMode } from '@raptor/shared';
import { translate } from '@raptor/shared';
import { apiFetch, clearTokens, getAccessToken, saveTokens } from './api';

interface ModuleFlag {
  module_key: string;
  enabled: boolean;
}

interface RaptorContextValue {
  user: AuthUser | null;
  loading: boolean;
  locale: SupportedLocale;
  currency: SupportedCurrency;
  theme: ThemeMode;
  companies: CompanySummary[];
  branches: BranchSummary[];
  selectedCompanyId: string;
  selectedBranchId: string;
  modules: Record<string, boolean>;
  toast: { message: string; kind: 'ok' | 'err' } | null;
  setLocale: (l: SupportedLocale) => void;
  setCurrency: (c: SupportedCurrency) => void;
  toggleTheme: () => void;
  setSelectedCompanyId: (id: string) => void;
  setSelectedBranchId: (id: string) => void;
  showToast: (message: string, kind?: 'ok' | 'err') => void;
  setSession: (access: string, refresh: string, user: AuthUser) => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  logout: () => Promise<void>;
  t: (key: string) => string;
}

const RaptorContext = createContext<RaptorContextValue | null>(null);

export function RaptorProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [locale, setLocaleState] = useState<SupportedLocale>('tr-TR');
  const [currency, setCurrencyState] = useState<SupportedCurrency>('TRY');
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [branches, setBranches] = useState<BranchSummary[]>([]);
  const [selectedCompanyId, setSelectedCompanyIdState] = useState('');
  const [selectedBranchId, setSelectedBranchIdState] = useState('');
  const [modules, setModules] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<{ message: string; kind: 'ok' | 'err' } | null>(null);

  const showToast = useCallback((message: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ message, kind });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const applyTheme = useCallback((mode: ThemeMode) => {
    setTheme(mode);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', mode === 'dark');
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('raptor_theme', mode);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    applyTheme(theme === 'light' ? 'dark' : 'light');
  }, [theme, applyTheme]);

  const setLocale = useCallback((l: SupportedLocale) => {
    setLocaleState(l);
    localStorage.setItem('raptor_locale', l);
  }, []);

  const setCurrency = useCallback((c: SupportedCurrency) => {
    setCurrencyState(c);
    localStorage.setItem('raptor_currency', c);
  }, []);

  const setSelectedCompanyId = useCallback((id: string) => {
    setSelectedCompanyIdState(id);
    localStorage.setItem('raptor_company_id', id);
  }, []);

  const setSelectedBranchId = useCallback((id: string) => {
    setSelectedBranchIdState(id);
    localStorage.setItem('raptor_branch_id', id);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    const [comps, brs, mods] = await Promise.all([
      apiFetch<CompanySummary[]>('/org/companies').catch(() => []),
      apiFetch<BranchSummary[]>('/org/branches').catch(() => []),
      apiFetch<ModuleFlag[]>('/modules').catch(() => []),
    ]);
    setCompanies(comps);
    setBranches(brs);
    if (comps.length > 0) {
      const saved = localStorage.getItem('raptor_company_id');
      const cid = saved && comps.some((c) => c.id === saved) ? saved : comps[0].id;
      setSelectedCompanyIdState(cid);
      localStorage.setItem('raptor_company_id', cid);
    }
    if (brs.length > 0) {
      const saved = localStorage.getItem('raptor_branch_id');
      const bid = saved && brs.some((b) => b.id === saved) ? saved : brs[0].id;
      setSelectedBranchIdState(bid);
      localStorage.setItem('raptor_branch_id', bid);
    }
    const map: Record<string, boolean> = {};
    for (const m of mods) map[m.module_key] = m.enabled;
    setModules(map);
  }, []);

  const setSession = useCallback(async (access: string, refresh: string, nextUser: AuthUser) => {
    saveTokens(access, refresh);
    setUser(nextUser);
    await refreshWorkspace();
  }, [refreshWorkspace]);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' }, false);
    } catch {
      // proceed clearing client session
    }
    clearTokens();
    setUser(null);
    setCompanies([]);
    setBranches([]);
    if (typeof window !== 'undefined') {
      window.location.href = `${process.env.NEXT_PUBLIC_BASE_PATH || ''}/login`;
    }
  }, []);

  useEffect(() => {
    const savedTheme = (localStorage.getItem('raptor_theme') as ThemeMode | null) || 'light';
    applyTheme(savedTheme);
    const savedLocale = localStorage.getItem('raptor_locale') as SupportedLocale | null;
    if (savedLocale === 'tr-TR' || savedLocale === 'en-US') setLocaleState(savedLocale);
    const savedCur = localStorage.getItem('raptor_currency') as SupportedCurrency | null;
    if (savedCur === 'TRY' || savedCur === 'EUR' || savedCur === 'USD') setCurrencyState(savedCur);

    const token = getAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }

    apiFetch<AuthUser>('/auth/me')
      .then(async (u) => {
        setUser(u);
        await refreshWorkspace();
      })
      .catch(() => {
        clearTokens();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, [applyTheme, refreshWorkspace]);

  const t = useCallback((key: string) => translate(locale, key), [locale]);

  return (
    <RaptorContext.Provider
      value={{
        user,
        loading,
        locale,
        currency,
        theme,
        companies,
        branches,
        selectedCompanyId,
        selectedBranchId,
        modules,
        toast,
        setLocale,
        setCurrency,
        toggleTheme,
        setSelectedCompanyId,
        setSelectedBranchId,
        showToast,
        setSession,
        refreshWorkspace,
        logout,
        t,
      }}
    >
      {children}
      {toast && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 sm:max-w-md z-50">
          <div
            className={`px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg border flex items-center gap-2 ${
              toast.kind === 'ok'
                ? 'bg-[#111612] text-[#a3e635] border-[#1f3a25]'
                : 'bg-red-950 text-red-200 border-red-800'
            }`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${toast.kind === 'ok' ? 'bg-[#4ade80]' : 'bg-red-400'}`} />
            <span className="break-words min-w-0">{toast.message}</span>
          </div>
        </div>
      )}
    </RaptorContext.Provider>
  );
}

export function useRaptor() {
  const ctx = useContext(RaptorContext);
  if (!ctx) throw new Error('useRaptor must be used inside RaptorProvider');
  return ctx;
}
