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
  Menu,
  X,
  MessageCircle,
  CalendarDays,
  Megaphone,
  Hammer,
  GraduationCap,
  ShoppingBag,
  HelpCircle,
  CheckSquare,
  Sparkles,
  Wand2,
  Activity,
} from 'lucide-react';
import { RaptorPixelHead } from '@/components/brand/RaptorPixelHead';
import { CommandPalette } from './CommandPalette';
import { CopilotDrawer } from '@/components/copilot/CopilotDrawer';
import { ProductTour, hasCompletedTour } from '@/components/onboarding/ProductTour';
import { apiFetch } from '@/lib/api';
import { useRaptor } from '@/lib/store';
import { useIsFetching, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
  { key: 'approvals', href: '/approvals', labelKey: 'nav.approvals', icon: CheckSquare, tcode: 'APR01' },
  { key: 'flows', href: '/flows', labelKey: 'nav.flows', icon: GitBranch, tcode: 'FLW01' },
  { key: 'pos', href: '/pos', labelKey: 'nav.pos', icon: Store, tcode: 'POS01', moduleFlag: 'pos' },
  { key: 'finance', href: '/finance', labelKey: 'nav.finance', icon: Landmark, tcode: 'FI01' },
  { key: 'sales', href: '/sales', labelKey: 'nav.sales', icon: TrendingUp, tcode: 'SD01' },
  { key: 'purchasing', href: '/purchasing', labelKey: 'nav.purchasing', icon: ShoppingCart, tcode: 'PO01' },
  { key: 'inventory', href: '/inventory', labelKey: 'nav.inventory', icon: Boxes, tcode: 'MM01' },
  { key: 'manufacturing', href: '/manufacturing', labelKey: 'nav.manufacturing', icon: Factory, tcode: 'PP01', moduleFlag: 'manufacturing' },
  { key: 'industrial', href: '/industrial', labelKey: 'nav.industrial', icon: Activity, tcode: 'MES01', moduleFlag: 'manufacturing' },
  { key: 'quality', href: '/quality', labelKey: 'nav.quality', icon: ShieldCheck, tcode: 'QLT01', moduleFlag: 'quality' },
  { key: 'maintenance', href: '/maintenance', labelKey: 'nav.maintenance', icon: Wrench, tcode: 'MNT01', moduleFlag: 'maintenance' },
  { key: 'projects', href: '/projects', labelKey: 'nav.projects', icon: FolderKanban, tcode: 'PRJ01', moduleFlag: 'projects' },
  { key: 'helpdesk', href: '/helpdesk', labelKey: 'nav.helpdesk', icon: Headphones, tcode: 'HLP01', moduleFlag: 'helpdesk' },
  { key: 'documents', href: '/documents', labelKey: 'nav.documents', icon: FileSignature, tcode: 'DOC01', moduleFlag: 'documents' },
  { key: 'crm', href: '/crm', labelKey: 'nav.crm', icon: Users2, tcode: 'CRM01' },
  { key: 'discuss', href: '/discuss', labelKey: 'nav.discuss', icon: MessageCircle, tcode: 'DIS01', moduleFlag: 'discuss' },
  { key: 'calendar', href: '/calendar', labelKey: 'nav.calendar', icon: CalendarDays, tcode: 'CAL01', moduleFlag: 'calendar' },
  { key: 'marketing', href: '/marketing', labelKey: 'nav.marketing', icon: Megaphone, tcode: 'MKT01', moduleFlag: 'marketing' },
  { key: 'repairs', href: '/repairs', labelKey: 'nav.repairs', icon: Hammer, tcode: 'RPR01', moduleFlag: 'repairs' },
  { key: 'events', href: '/events', labelKey: 'nav.events', icon: GraduationCap, tcode: 'EVT01', moduleFlag: 'events' },
  { key: 'ecommerce', href: '/ecommerce', labelKey: 'nav.ecommerce', icon: ShoppingBag, tcode: 'ECO01', moduleFlag: 'ecommerce' },
  { key: 'hr', href: '/hr', labelKey: 'nav.hr', icon: UserCheck, tcode: 'HR01' },
  { key: 'reports', href: '/reports', labelKey: 'nav.reports', icon: BarChart3, tcode: 'RPT01' },
  { key: 'integrations', href: '/integrations', labelKey: 'nav.integrations', icon: PlugZap, tcode: 'INT01' },
  { key: 'connect', href: '/connect', labelKey: 'nav.connect', icon: PlugZap, tcode: 'CNT01' },
  { key: 'studio', href: '/studio', labelKey: 'nav.studio', icon: Wand2, tcode: 'STD02' },
  { key: 'settings', href: '/settings', labelKey: 'nav.settings', icon: Settings, tcode: 'ADM01' },
];

/** Maps a notification to the screen where the user can act on it. */
function resolveNotificationLink(title: string, body: string): string | null {
  const t = `${title} ${body}`.toLowerCase();
  if (/onay|approval|apr-|po-\d|talep/.test(t)) return '/approvals';
  if (/kestirimci|bakım|sensör|sensor|arıza|oee|mes\b/.test(t)) return '/industrial';
  if (/stok|stock|düşük|low-stock/.test(t)) return '/inventory';
  if (/akış|flow|workflow/.test(t)) return '/flows';
  if (/fatura|invoice|ödeme|payment/.test(t)) return '/finance';
  if (/satış|sipariş|so-\d/.test(t)) return '/sales';
  if (/satın alma|purchase/.test(t)) return '/purchasing';
  if (/güvenlik|audit|oturum|giriş|login|security/.test(t)) return '/settings';
  return null;
}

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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!loading && user && !hasCompletedTour()) {
      const timer = window.setTimeout(() => setTourOpen(true), 250);
      return () => window.clearTimeout(timer);
    }
  }, [loading, user]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setCopilotOpen((v) => !v);
      }
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
        setNotifOpen(false);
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

  const qc = useQueryClient();
  const { data: notifFeed } = useQuery({
    queryKey: ['notifications-feed'],
    queryFn: () =>
      apiFetch<{ items: { id: string; title: string; body: string; severity: string; link?: string | null; read_at: string | null }[]; unread_count: number }>('/notifications'),
    enabled: !!user,
    refetchInterval: 30000,
  });
  const markNotifRead = useMutation({
    mutationFn: (id: string) => apiFetch(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications-feed'] }),
  });
  const markAllRead = useMutation({
    mutationFn: () => apiFetch('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications-feed'] }),
  });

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
      {/* Signature Raptor Dark Forest Sidebar (Desktop) */}
      <aside
        data-tour="sidebar"
        className={`${
          collapsed ? 'w-[72px]' : 'w-64'
        } hidden lg:flex bg-[#111612] text-slate-300 border-r border-[#1c261e] flex-col justify-between flex-shrink-0 transition-all duration-200 sticky top-0 h-screen select-none`}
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
                  data-tour={item.key === 'discuss' ? 'nav-odoo' : item.key === 'manufacturing' ? 'nav-osb' : undefined}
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

      {/* Mobile / Tablet Off-Canvas Drawer */}
      {mobileNavOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-[#111612] text-slate-300 border-r border-[#1c261e] flex flex-col justify-between lg:hidden select-none shadow-2xl">
            <div className="flex flex-col min-h-0 flex-1">
              <div className="h-14 px-4 flex items-center justify-between border-b border-[#1c261e] shrink-0">
                <Link href="/overview" onClick={() => setMobileNavOpen(false)} className="flex items-center gap-2.5 overflow-hidden">
                  <RaptorPixelHead
                    className="w-8 h-7 flex-shrink-0"
                    chomping={isFetching > 0}
                    eatingDots={isFetching > 0}
                    speed="fast"
                  />
                  <div className="leading-tight truncate">
                    <div className="text-sm font-extrabold tracking-tight text-white">
                      RAPTOR <span className="text-[#a3e635]">ERP</span>
                    </div>
                    <div className="text-[10px] text-[#6b7c6e] font-medium truncate">Bursa Enterprise SaaS</div>
                  </div>
                </Link>
                <button
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close menu"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1b2f1e] transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Mobile Workspace Controls */}
              <div className="px-3 py-2.5 border-b border-[#1c261e] space-y-2 shrink-0">
                {companies.length > 0 && (
                  <div className="flex items-center gap-1.5 bg-[#162017] border border-[#223325] rounded-xl px-2.5 py-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#4ade80] shrink-0" />
                    <select
                      value={selectedCompanyId}
                      onChange={(e) => setSelectedCompanyId(e.target.value)}
                      className="bg-transparent text-xs font-medium text-slate-100 focus:outline-none w-full min-w-0"
                    >
                      {companies.map((c) => (
                        <option key={c.id} value={c.id} className="bg-[#131a15]">
                          {c.legal_name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  {companyBranches.length > 0 && (
                    <div className="flex items-center gap-1.5 bg-[#162017] border border-[#223325] rounded-xl px-2.5 py-1.5 flex-1 min-w-0">
                      <GitBranch className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <select
                        value={selectedBranchId}
                        onChange={(e) => setSelectedBranchId(e.target.value)}
                        className="bg-transparent text-xs font-medium text-slate-200 focus:outline-none w-full min-w-0"
                      >
                        {companyBranches.map((b) => (
                          <option key={b.id} value={b.id} className="bg-[#131a15]">
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
                    className="bg-[#162017] border border-[#223325] rounded-xl px-2 py-1.5 text-[11px] font-mono font-bold text-[#a3e635] focus:outline-none shrink-0"
                  >
                    <option value="TRY" className="bg-[#131a15]">TRY ₺</option>
                    <option value="EUR" className="bg-[#131a15]">EUR €</option>
                    <option value="USD" className="bg-[#131a15]">USD $</option>
                  </select>
                </div>
              </div>

              <nav className="p-3 space-y-1 overflow-y-auto flex-1">
                <div className="px-2.5 pb-1.5 text-[10px] font-bold text-[#617164] uppercase tracking-wider">
                  {locale === 'tr-TR' ? 'Kurumsal Modüller' : 'Enterprise Modules'}
                </div>
                {visibleNav.map((item) => {
                  const Icon = item.icon;
                  const active = pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      onClick={() => setMobileNavOpen(false)}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                        active
                          ? 'bg-[#1b2f1e] text-white font-semibold border border-[#2a472e]'
                          : 'text-[#9aa79c] hover:text-white hover:bg-[#162017] border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className={`w-4 h-4 flex-shrink-0 ${active ? 'text-[#a3e635]' : 'text-[#4ade80]/80'}`} />
                        <span className="truncate">{t(item.labelKey)}</span>
                      </div>
                      {active && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#a3e635] text-[#0f1710] font-bold shrink-0">
                          {item.tcode}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="p-3 border-t border-[#1c261e] space-y-2 shrink-0">
              <div className="px-3 py-2.5 rounded-xl bg-[#162017] border border-[#223325]">
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#4ade80] uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] animate-pulse" />
                  {user.industry_profile.replace('_', ' ')}
                </div>
                <div className="text-xs font-semibold text-white truncate mt-1">{user.tenant_name}</div>
                <div className="text-[10px] text-slate-400 truncate">{user.email}</div>
              </div>
              <button
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-red-300 hover:bg-red-950/30 transition"
              >
                <LogOut className="w-4 h-4" />
                <span>{t('auth.logout')}</span>
              </button>
            </div>
          </aside>
        </>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="h-14 sm:h-16 bg-white/90 dark:bg-[#0e140f]/90 backdrop-blur border-b border-slate-200/80 dark:border-[#1f2b22] px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-3 sticky top-0 z-30">
          {/* Left: Hamburger + Breadcrumb + Demo Pill */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
            <button
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-1 rounded-xl border border-slate-200 dark:border-[#243227] bg-slate-50 dark:bg-[#131a15] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1b271e] transition shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0">
              <span className="font-semibold text-slate-900 dark:text-white truncate">{t(activeItem.labelKey)}</span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#1a241d] text-[#1b4327] dark:text-[#a3e635] shrink-0 whitespace-nowrap">
                {activeItem.tcode}
              </span>
            </div>
            {user.is_demo && (
              <>
                <span className="hidden md:inline-flex 2xl:hidden items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 whitespace-nowrap shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  DEMO
                </span>
                <span className="hidden 2xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 whitespace-nowrap shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  {t('topbar.demoBadge')}
                </span>
              </>
            )}
          </div>

          {/* Right Controls */}
          <div data-tour="controls" className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Company Selector */}
            {companies.length > 0 && (
              <div className="hidden xl:flex items-center gap-1.5 bg-slate-50 dark:bg-[#131a15] border border-slate-200 dark:border-[#243227] rounded-xl px-2.5 py-1 shrink-0">
                <Building2 className="w-3.5 h-3.5 text-[#1b4327] dark:text-[#4ade80] shrink-0" />
                <select
                  value={selectedCompanyId}
                  onChange={(e) => setSelectedCompanyId(e.target.value)}
                  className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none max-w-[140px] 2xl:max-w-[170px]"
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
              <div className="hidden 2xl:flex items-center gap-1.5 bg-slate-50 dark:bg-[#131a15] border border-slate-200 dark:border-[#243227] rounded-xl px-2.5 py-1 shrink-0">
                <GitBranch className="w-3.5 h-3.5 text-slate-400 shrink-0" />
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
              data-tour="search"
              onClick={() => setCmdOpen(true)}
              aria-label="Search T-Code"
              className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 bg-slate-100/80 dark:bg-[#131a15] hover:bg-slate-200/70 dark:hover:bg-[#1b271e] border border-slate-200 dark:border-[#243227] rounded-xl text-xs text-slate-500 dark:text-slate-400 transition whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline max-w-[120px] 2xl:max-w-none truncate">{t('topbar.search')}</span>
              <kbd className="hidden sm:inline font-mono text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-[#0b0f0c] border border-slate-200 dark:border-[#27362a] text-slate-500">
                ⌘K
              </kbd>
            </button>

            {/* Currency Switcher */}
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
              className="hidden sm:block bg-slate-50 dark:bg-[#131a15] border border-slate-200 dark:border-[#243227] rounded-xl px-2 py-1.5 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 focus:outline-none shrink-0"
            >
              <option value="TRY" className="dark:bg-[#131a15]">TRY ₺</option>
              <option value="EUR" className="dark:bg-[#131a15]">EUR €</option>
              <option value="USD" className="dark:bg-[#131a15]">USD $</option>
            </select>

            {/* Language Switcher */}
            <button
              onClick={() => setLocale(locale === 'tr-TR' ? 'en-US' : 'tr-TR')}
              className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-[#243227] bg-slate-50 dark:bg-[#131a15] text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1b271e] transition whitespace-nowrap shrink-0"
              title="Toggle language (TR/EN)"
            >
              <Globe className="w-3.5 h-3.5 text-[#1b4327] dark:text-[#4ade80] shrink-0" />
              {locale === 'tr-TR' ? 'TR' : 'EN'}
            </button>

            {/* RAPTOR Copilot AI Trigger */}
            <button
              onClick={() => setCopilotOpen(true)}
              aria-label="RAPTOR Copilot"
              title="RAPTOR Copilot (⌘J)"
              className="flex items-center gap-1 px-2 py-1.5 rounded-xl border border-[#2c4d31] bg-[#111612] text-[#a3e635] hover:bg-[#1b2f1e] transition text-[11px] font-bold shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">AI</span>
            </button>

            {/* Product Tour Replay */}
            <button
              onClick={() => setTourOpen(true)}
              aria-label="Product Tour"
              title={t('topbar.tour')}
              className="p-2 rounded-xl border border-slate-200 dark:border-[#243227] bg-slate-50 dark:bg-[#131a15] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1b271e] transition shrink-0"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl border border-slate-200 dark:border-[#243227] bg-slate-50 dark:bg-[#131a15] text-slate-700 dark:text-[#a3e635] hover:bg-slate-100 dark:hover:bg-[#1b271e] transition shrink-0"
              title="Toggle light/dark mode"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>

            {/* Notifications Popover */}
            <div className="relative shrink-0">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className="p-2 rounded-xl border border-slate-200 dark:border-[#243227] bg-slate-50 dark:bg-[#131a15] text-slate-700 dark:text-slate-200 relative"
              >
                <Bell className="w-3.5 h-3.5" />
                {(notifFeed?.unread_count ?? 0) > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#22c55e] text-[#0f1710] text-[9px] font-bold flex items-center justify-center">
                    {notifFeed?.unread_count}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] bg-white dark:bg-[#131a15] border border-slate-200 dark:border-[#243227] rounded-2xl shadow-xl p-3 z-40">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {locale === 'tr-TR' ? 'Bildirim Merkezi' : 'Notification Center'}
                    </div>
                    {(notifFeed?.unread_count ?? 0) > 0 && (
                      <button
                        onClick={() => markAllRead.mutate()}
                        className="text-[10px] font-semibold text-[#1b4327] dark:text-[#a3e635] hover:underline"
                      >
                        {locale === 'tr-TR' ? 'Tümünü okundu yap' : 'Mark all read'}
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5 max-h-72 overflow-y-auto text-xs">
                    {(notifFeed?.items ?? []).length === 0 ? (
                      <div className="text-[11px] text-slate-500 py-4 text-center">Bildirim yok.</div>
                    ) : (
                      (notifFeed?.items ?? []).map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            if (!n.read_at) markNotifRead.mutate(n.id);
                            const href = n.link || resolveNotificationLink(n.title, n.body);
                            if (href) {
                              setNotifOpen(false);
                              router.push(href);
                            }
                          }}
                          title={n.link || resolveNotificationLink(n.title, n.body) ? 'İlgili sayfaya git' : undefined}
                          className={`w-full text-left p-2 rounded-xl border transition ${
                            n.read_at
                              ? 'bg-slate-50/50 dark:bg-[#0e140f] border-slate-100 dark:border-[#1f2b22] opacity-70'
                              : n.severity === 'WARNING'
                              ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-900'
                              : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-900'
                          }`}
                        >
                          <div className="font-semibold text-slate-900 dark:text-white">{n.title}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{n.body}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-3.5 sm:p-5 lg:p-6 max-w-[1600px] w-full mx-auto min-w-0">{children}</main>
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
      <CopilotDrawer open={copilotOpen} onClose={() => setCopilotOpen(false)} />
      <ProductTour
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        onComplete={() => setTourOpen(false)}
      />
    </div>
  );
}
