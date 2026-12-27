'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  Boxes,
  AlertTriangle,
  SlidersHorizontal,
  ArrowUpRight,
  Factory,
  Clock,
  Activity,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Modal, PageHeader, statusTone } from '@/components/ui/primitives';

interface DashboardData {
  is_demo: boolean;
  currency: string;
  revenue: string;
  expenses: string;
  net_profit: string;
  inventory_value: string;
  pending_sales_orders: number;
  pending_purchase_orders: number;
  open_work_orders: number;
  pending_leaves: number;
  low_stock_count: number;
  monthly_trend: { month: string; revenue: string; expenses: string }[];
  low_stock_items: { id: string; sku: string; name: string; min_stock: string; on_hand: string }[];
  recent_orders: { id: string; order_no: string; party_name: string; status: string; currency: string; grand_total: string; order_date: string }[];
  recent_activity: { id: string; action: string; entity_type: string; created_at: string }[];
  exchange_rates: { base_currency: string; quote_currency: string; rate: string; source: string }[];
}

export default function OverviewPage() {
  const { t, locale, currency } = useRaptor();
  const [widgetModal, setWidgetModal] = useState(false);
  const [widgets, setWidgets] = useState({
    trend: true,
    alerts: true,
    orders: true,
    activity: true,
    fx: true,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-overview'],
    queryFn: () => apiFetch<DashboardData>('/dashboard/overview'),
  });

  const chartData = (data?.monthly_trend ?? []).map((p) => ({
    month: p.month,
    revenue: Number(p.revenue),
    expenses: Number(p.expenses),
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('nav.overview')}
        subtitle={
          locale === 'tr-TR'
            ? 'Gerçek zamanlı verilerle finans, stok, sipariş ve Bursa OSB üretim özeti.'
            : 'Real-time finance, inventory, orders, and Bursa OSB manufacturing summary.'
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => setWidgetModal(true)}>
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {t('dashboard.customize')}
            </Button>
            <Link href="/sales">
              <Button>
                <ArrowUpRight className="w-3.5 h-3.5" />
                {locale === 'tr-TR' ? 'Yeni Sipariş' : 'New Order'}
              </Button>
            </Link>
          </>
        }
      />

      {data?.is_demo && (
        <div className="px-3.5 sm:px-4 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>
              <strong>{t('topbar.demoBadge')}:</strong>{' '}
              {locale === 'tr-TR'
                ? 'Gösterilen rakamlar Bursa OSB örnek demo verileridir; gerçek üretim ortamında otomatik canlı verilere geçer.'
                : 'Displayed metrics are clearly labeled Bursa OSB demonstration data.'}
            </span>
          </div>
          <Link href="/settings" className="font-bold text-amber-900 dark:text-amber-300 underline whitespace-nowrap">
            OSB Modülleri →
          </Link>
        </div>
      )}

      {/* Top KPI Cards */}
      <div data-tour="overview-kpis" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('dashboard.revenue')}</span>
            <span className="p-2 rounded-xl bg-emerald-50 dark:bg-[#1b2f1e] text-[#1b4327] dark:text-[#4ade80]">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-mono truncate">
            {isLoading ? '—' : formatMoney(data?.revenue, currency, locale)}
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-[#4ade80] font-medium mt-1">
            {locale === 'tr-TR' ? 'Kesilen satış faturaları' : 'Issued sales invoices'}
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('dashboard.expenses')}</span>
            <span className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
              <TrendingDown className="w-4 h-4" />
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-mono truncate">
            {isLoading ? '—' : formatMoney(data?.expenses, currency, locale)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {locale === 'tr-TR' ? 'Tedarikçi alış faturaları' : 'Supplier purchase invoices'}
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('dashboard.netProfit')}</span>
            <span className="p-2 rounded-xl bg-[#111612] text-[#a3e635]">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-mono truncate">
            {isLoading ? '—' : formatMoney(data?.net_profit, currency, locale)}
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-[#a3e635] font-medium mt-1">
            {locale === 'tr-TR' ? 'Brüt nakit farkı (Gelir − Gider)' : 'Revenue minus expenses'}
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('dashboard.inventoryValue')}</span>
            <span className="p-2 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300">
              <Boxes className="w-4 h-4" />
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-mono truncate">
            {isLoading ? '—' : formatMoney(data?.inventory_value, currency, locale)}
          </div>
          <div className="text-[11px] text-amber-600 dark:text-amber-300 font-medium mt-1">
            {data?.low_stock_count ?? 0} {locale === 'tr-TR' ? 'kritik stok uyarısı' : 'low-stock alerts'}
          </div>
        </Card>
      </div>

      {/* Operational Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: locale === 'tr-TR' ? 'Bekleyen Satış Sip.' : 'Pending Sales Orders', val: data?.pending_sales_orders ?? 0, href: '/sales', icon: Clock },
          { label: locale === 'tr-TR' ? 'Açık Satınalma' : 'Open Purchase Orders', val: data?.pending_purchase_orders ?? 0, href: '/purchasing', icon: Boxes },
          { label: locale === 'tr-TR' ? 'Aktif İş Emirleri (OSB)' : 'Active Work Orders', val: data?.open_work_orders ?? 0, href: '/manufacturing', icon: Factory },
          { label: locale === 'tr-TR' ? 'Bekleyen İzin Talebi' : 'Pending Leave Approvals', val: data?.pending_leaves ?? 0, href: '/hr', icon: Activity },
        ].map((c) => (
          <Link key={c.label} href={c.href}>
            <Card className="p-4 hover:border-[#1b4327] dark:hover:border-[#a3e635] transition flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-slate-500">{c.label}</div>
                <div className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-0.5">{c.val}</div>
              </div>
              <c.icon className="w-5 h-5 text-[#1b4327] dark:text-[#4ade80]" />
            </Card>
          </Link>
        ))}
      </div>

      {/* Main Chart + FX / Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {widgets.trend && (
          <Card className="lg:col-span-8 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {locale === 'tr-TR' ? 'Gelir vs. Gider Trendi (6 Ay)' : 'Revenue vs. Expenses Trend (6M)'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {locale === 'tr-TR' ? 'Fatura toplamlarına dayalı dönem dağılımı' : 'Derived from posted invoice totals'}
                </p>
              </div>
              <Badge tone="lime">{locale === 'tr-TR' ? 'CANLI VERİ' : 'LIVE DATA'}</Badge>
            </div>
            <div className="h-[270px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1b4327" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#4ade80" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.18} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    width={54}
                    tickFormatter={(v: number) =>
                      v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${Math.round(v / 1_000)}K` : String(v)
                    }
                  />
                  <Tooltip />
                  <Area type="monotone" dataKey="revenue" name="Gelir" stroke="#1b4327" strokeWidth={2.5} fill="url(#revGrad)" />
                  <Area type="monotone" dataKey="expenses" name="Gider" stroke="#f59e0b" strokeWidth={2} fill="url(#expGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}

        <div className={`${widgets.trend ? 'lg:col-span-4' : 'lg:col-span-12'} space-y-5`}>
          {widgets.fx && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">TCMB Döviz Kurları</h2>
                <Link href="/integrations" className="text-[11px] font-bold text-[#1b4327] dark:text-[#a3e635] hover:underline">
                  Senkronize Et →
                </Link>
              </div>
              <div className="space-y-2">
                {(data?.exchange_rates ?? []).map((r) => (
                  <div key={r.base_currency} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-[#0e140f] border border-slate-100 dark:border-[#1f2b22]">
                    <div>
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                        {r.base_currency}/{r.quote_currency}
                      </span>
                      <span className="block text-[10px] text-slate-500">{r.source}</span>
                    </div>
                    <span className="font-mono text-sm font-bold text-[#1b4327] dark:text-[#a3e635]">
                      {Number(r.rate).toFixed(4)}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {widgets.alerts && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t('dashboard.lowStock')}</h2>
                <Badge tone="amber">{data?.low_stock_count ?? 0}</Badge>
              </div>
              <div className="space-y-2">
                {(data?.low_stock_items ?? []).length === 0 ? (
                  <div className="text-xs text-slate-400 py-3">Tüm stoklar minimum seviyenin üzerinde.</div>
                ) : (
                  (data?.low_stock_items ?? []).map((item) => (
                    <div key={item.id} className="flex items-center justify-between p-2.5 rounded-xl bg-red-50/60 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/40">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{item.name}</div>
                        <div className="text-[10px] font-mono text-slate-500">{item.sku}</div>
                      </div>
                      <div className="text-right font-mono flex-shrink-0 pl-2">
                        <div className="text-xs font-bold text-red-600 dark:text-red-400">{formatNumber(item.on_hand, locale)}</div>
                        <div className="text-[10px] text-slate-400">min {formatNumber(item.min_stock, locale)}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Bottom Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {widgets.orders && (
          <Card className="lg:col-span-7 p-5 overflow-x-auto">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t('dashboard.pendingOrders')}</h2>
              <Link href="/sales" className="text-[11px] font-bold text-[#1b4327] dark:text-[#a3e635] hover:underline">
                Tümü →
              </Link>
            </div>
            <table className="w-full min-w-[520px] text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22]">
                  <th className="py-2 pr-3">Sipariş No</th>
                  <th className="py-2 pr-3">Müşteri</th>
                  <th className="py-2 pr-3">Durum</th>
                  <th className="py-2 text-right">Tutar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
                {(data?.recent_orders ?? []).map((o) => (
                  <tr key={o.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 dark:text-white">{o.order_no}</td>
                    <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300">{o.party_name}</td>
                    <td className="py-2.5 pr-3"><Badge tone={statusTone(o.status)}>{o.status}</Badge></td>
                    <td className="py-2.5 text-right font-mono font-semibold">{formatMoney(o.grand_total, o.currency, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        {widgets.activity && (
          <Card className="lg:col-span-5 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t('dashboard.recentActivity')}</h2>
              <Link href="/settings" className="text-[11px] font-bold text-[#1b4327] dark:text-[#a3e635] hover:underline">
                Audit Log →
              </Link>
            </div>
            <div className="space-y-2.5">
              {(data?.recent_activity ?? []).map((a) => (
                <div key={a.id} className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-[#1a241d] pb-2 last:border-0">
                  <div>
                    <span className="font-mono font-semibold text-[#1b4327] dark:text-[#a3e635]">{a.action}</span>
                    <span className="text-slate-500 ml-1.5">({a.entity_type})</span>
                  </div>
                  <span className="text-[11px] text-slate-400">{formatDate(a.created_at, locale)}</span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>

      <Modal open={widgetModal} title={t('dashboard.customize')} onClose={() => setWidgetModal(false)}>
        <div className="space-y-2.5">
          {([
            ['trend', 'Gelir vs. Gider Grafiği'],
            ['fx', 'TCMB Döviz Kurları'],
            ['alerts', 'Kritik Stok Uyarıları'],
            ['orders', 'Bekleyen Siparişler'],
            ['activity', 'Son Denetim İzi (Audit)'],
          ] as const).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-[#243227] cursor-pointer">
              <span className="text-xs font-medium">{label}</span>
              <input
                type="checkbox"
                checked={widgets[key]}
                onChange={() => setWidgets((w) => ({ ...w, [key]: !w[key] }))}
                className="accent-[#1b4327] w-4 h-4"
              />
            </label>
          ))}
        </div>
      </Modal>
    </div>
  );
}
