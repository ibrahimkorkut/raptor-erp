'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Landmark,
  TrendingUp,
  ShoppingCart,
  Boxes,
  Users2,
  UserCheck,
  BarChart3,
  PlugZap,
  Settings,
  Factory,
  Store,
  FolderKanban,
  Headphones,
  Wrench,
  ShieldCheck,
  FileSignature,
  LayoutGrid,
  Search,
  Bell,
  Sun,
  Moon,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Building2,
  GitBranch,
  Globe,
} from 'lucide-react';
import { RaptorPixelHead } from '@/components/brand/RaptorPixelHead';
import { CommandPalette } from './CommandPalette';
import { useRaptor } from '@/lib/store';
import { useIsFetching } from '@tanstack/react-query';
import type { SupportedCurrency } from '@raptor/shared';

interface NavItem {
  key: string;
  href: string;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
  tcode: string;
  moduleFlag?: string;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'apps', href: '/apps', labelKey: 'nav.apps', icon: LayoutGrid, tcode: 'APP01' },
  { key: 'overview', href: '/overview', labelKey: 'nav.overview', icon: LayoutDashboard, tcode: 'OV01' },
  { key: 'pos', href: '/pos', labelKey: 'nav.pos', icon: Store, tcode: 'POS01', moduleFlag: 'pos' },
  { key: 'finance', href: '/finance', labelKey: 'nav.finance', icon: Landmark, tcode: 'FI01' },
  { key: 'sales', href: '/sales', labelKey: 'nav.sales', icon: TrendingUp, tcode: 'SD01' },
  { key: 'purchasing', href: '/purchasing', labelKey: 'nav.purchasing', icon: ShoppingCart, tcode: 'PO01' },
  { key: 'inventory', href: '/inventory', labelKey: 'nav.inventory', icon: Boxes, tcode: 'MM01' },
  { key: 'manufacturing', href: '/manufacturing', labelKey: 'nav.manufacturing', icon: Factory, tcode: 'PP01', moduleFlag: 'manufacturing' },
  { key: 'quality', href: '/quality', labelKey: 'nav.quality', icon: ShieldCheck, tcode: 'QLT01', moduleFlag: 'quality' },
  { key: 'maintenance', href: '/maintenance', labelKey: 'nav.maintenance', icon: Wrench, tcode: 'MNT01', moduleFlag: 'maintenance' },
  { key: 'projects', href: '/projects', labelKey: 'nav.projects', icon: FolderKanban, tcode: 'PRJ01', moduleFlag: 'projects' },
  { key: 'helpdesk', href: '/helpdesk', labelKey: 'nav.helpdesk', icon: Headphones, tcode: 'HLP01', moduleFlag: 'helpdesk' },
  { key: 'documents', href: '/documents', labelKey: 'nav.documents', icon: FileSignature, tcode: 'DOC01', moduleFlag: 'documents' },
  { key: 'crm', href: '/crm', labelKey: 'nav.crm', icon: Users2, tcode: 'CRM01' },
  { key: 'hr', href: '/hr', labelKey: 'nav.hr', icon: UserCheck, tcode: 'HR01' },
  { key: 'reports', href: '/reports', labelKey: 'nav.reports', icon: BarChart3, tcode: 'RPT01' },
  { key: 'integrations', href: '/integrations', labelKey: 'nav.integrations', icon: PlugZap, tcode: 'INT01' },
  { key: 'settings', href: '/settings', labelKey: 'nav.settings', icon: Settings, tcode: 'ADM01' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isFetching = useIsFetching();
  const {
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
    setLocale,
    setCurrency,
    toggleTheme,
    setSelectedCompanyId,
    setSelectedBranchId,
    logout,
    t,
  } = useRaptor();

  const [collapsed, setCollapsed] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#111612] text-white">
        <div className="flex flex-col items-center gap-3">
          <RaptorPixelHead className="w-12 h-10" chomping eatingDots />
          <p className="text-xs text-slate-400 font-mono">RAPTOR ERP initializing...</p>
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.moduleFlag && modules[item.moduleFlag] === false) return false;
    return true;
  });
  const activeItem = visibleNav.find((n) => pathname.startsWith(n.href)) || visibleNav[0];
  const companyBranches = branches.filter((b) => !selectedCompanyId || b.company_id === selectedCompanyId);

  return (
    <div className="min-h-screen flex bg-[#f8fafc] dark:bg-[#0b0f0c]">
      {/* Signature Raptor Dark Forest Sidebar */}
      <aside
        className={`${
          collapsed ? 'w-[72px]' : 'w-64'
        } bg-[#111612] text-slate-300 border-r border-[#1c261e] flex flex-col justify-between flex-shrink-0 transition-all duration-200 sticky top-0 h-screen select-none`}
      >
        <div className="flex flex-col min-h-0">
          {/* Brand Header */}
          <div className="h-16 px-4 flex items-center justify-between border-b border-[#1c261e]">
            <Link href="/overview" className="flex items-center gap-2.5 overflow-hidden group">
              <RaptorPixelHead
                className="w-8 h-7 flex-shrink-0 transition-transform group-hover:scale-105"
                chomping={isFetching > 0}
                eatingDots={isFetching > 0}
                speed="fast"
              />
              {!collapsed && (
                <div className="leading-tight truncate">
                  <div className="text-sm font-extrabold tracking-tight text-white">
                    RAPTOR <span className="text-[#a3e635]">ERP</span>
                  </div>
                  <div className="text-[10px] text-[#6b7c6e] font-medium truncate">Bursa Enterprise SaaS</div>
                </div>
              )}
            </Link>
            <button
              onClick={() => setCollapsed((c) => !c)}
              className="p-1 rounded-lg text-slate-500 hover:text-white hover:bg-[#1b2f1e] transition"
              title="Toggle sidebar"
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="p-3 space-y-1 overflow-y-auto flex-1">
            {!collapsed && (
              <div className="px-2.5 pb-1.5 text-[10px] font-bold text-[#617164] uppercase tracking-wider">
                {locale === 'tr-TR' ? 'Kurumsal Modüller' : 'Enterprise Modules'}
              </div>
            )}
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  title={`${t(item.labelKey)} (${item.tcode})`}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                    active
                      ? 'bg-[#1b2f1e] text-white font-semibold border border-[#2a472e]'
                      : 'text-[#9aa79c] hover:text-white hover:bg-[#162017] border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 flex-shrink-0 ${active ? 'text-[#a3e635]' : 'text-[#4ade80]/80'}`} />
                    {!collapsed && <span className="truncate">{t(item.labelKey)}</span>}
                  </div>
                  {!collapsed && active && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#a3e635] text-[#0f1710] font-bold">
                      {item.tcode}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Tenant Badge & Logout */}
        <div className="p-3 border-t border-[#1c261e] space-y-2">
          {!collapsed && (
            <div className="px-3 py-2.5 rounded-xl bg-[#162017] border border-[#223325]">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#4ade80] uppercase tracking-wider">
                <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] animate-pulse" />
                {user.industry_profile.replace('_', ' ')}
              </div>
              <div className="text-xs font-semibold text-white truncate mt-1">{user.tenant_name}</div>
              <div className="text-[10px] text-slate-400 truncate">{user.email}</div>
            </div>
          )}
          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-red-300 hover:bg-red-950/30 transition"
          >
            <LogOut className="w-4 h-4" />
            {!collapsed && <span>{t('auth.logout')}</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="h-16 bg-white/90 dark:bg-[#0e140f]/90 backdrop-blur border-b border-slate-200/80 dark:border-[#1f2b22] px-5 flex items-center justify-between gap-4 sticky top-0 z-30">
          {/* Left: Breadcrumb + Demo Pill */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <span className="font-semibold text-slate-900 dark:text-white">{t(activeItem.labelKey)}</span>
              <span className="text-slate-300 dark:text-slate-700">/</span>
              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#1a241d] text-[#1b4327] dark:text-[#a3e635]">
                {activeItem.tcode}
              </span>
            </div>
            {user.is_demo && (
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                {t('topbar.demoBadge')}
              </span>
            )}
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            {/* Company Selector */}
            {companies.length > 0 && (
              <div className="hidden xl:flex items-center gap-1.5 bg-slate-50 dark:bg-[#131a15] border border-slate-200 dark:border-[#243227] rounded-xl px-2.5 py-1">
                <Building2 className="w-3.5 h-3.5 text-[#1b4327] dark:text-[#4ade80]" />
                <select
                  value={selectedCompanyId}
                  onChange={(e) => setSelectedCompanyId(e.target.value)}
                  className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none max-w-[170px]"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id} className="dark:bg-[#131a15]">
                      {c.legal_name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Branch Selector */}
            {companyBranches.length > 0 && (
              <div className="hidden 2xl:flex items-center gap-1.5 bg-slate-50 dark:bg-[#131a15] border border-slate-200 dark:border-[#243227] rounded-xl px-2.5 py-1">
                <GitBranch className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="bg-transparent text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none max-w-[140px]"
                >
                  {companyBranches.map((b) => (
                    <option key={b.id} value={b.id} className="dark:bg-[#131a15]">
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* ⌘K T-Code Search Trigger */}
            <button
              onClick={() => setCmdOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 bg-slate-100/80 dark:bg-[#131a15] hover:bg-slate-200/70 dark:hover:bg-[#1b271e] border border-slate-200 dark:border-[#243227] rounded-xl text-xs text-slate-500 dark:text-slate-400 transition"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('topbar.search')}</span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-[#0b0f0c] border border-slate-200 dark:border-[#27362a] text-slate-500">
                ⌘K
              </kbd>
            </button>

            {/* Currency Switcher */}
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
              className="hidden sm:block bg-slate-50 dark:bg-[#131a15] border border-slate-200 dark:border-[#243227] rounded-xl px-2 py-1.5 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              <option value="TRY" className="dark:bg-[#131a15]">TRY ₺</option>
              <option value="EUR" className="dark:bg-[#131a15]">EUR €</option>
              <option value="USD" className="dark:bg-[#131a15]">USD $</option>
            </select>

            {/* Language Switcher */}
            <button
              onClick={() => setLocale(locale === 'tr-TR' ? 'en-US' : 'tr-TR')}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#243227] bg-slate-50 dark:bg-[#131a15] text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1b271e] transition"
              title="Toggle language (TR/EN)"
            >
              <Globe className="w-3.5 h-3.5 text-[#1b4327] dark:text-[#4ade80]" />
              {locale === 'tr-TR' ? 'TR' : 'EN'}
            </button>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl border border-slate-200 dark:border-[#243227] bg-slate-50 dark:bg-[#131a15] text-slate-700 dark:text-[#a3e635] hover:bg-slate-100 dark:hover:bg-[#1b271e] transition"
              title="Toggle light/dark mode"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>

            {/* Notifications Popover */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="p-2 rounded-xl border border-slate-200 dark:border-[#243227] bg-slate-50 dark:bg-[#131a15] text-slate-700 dark:text-slate-200 relative"
              >
                <Bell className="w-3.5 h-3.5" />
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#22c55e]" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white dark:bg-[#131a15] border border-slate-200 dark:border-[#243227] rounded-2xl shadow-xl p-3 z-40">
                  <div className="text-xs font-bold text-slate-900 dark:text-white mb-2">
                    {locale === 'tr-TR' ? 'Sistem Bildirimleri' : 'System Notifications'}
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="p-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900">
                      <div className="font-semibold text-emerald-800 dark:text-emerald-300">RLS Tenant Isolation Active</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">PostgreSQL FORCE RLS verified.</div>
                    </div>
                    <div className="p-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900">
                      <div className="font-semibold text-amber-800 dark:text-amber-300">Low Stock Watch</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Check Inventory alerts tab.</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}
