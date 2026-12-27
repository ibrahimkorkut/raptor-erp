'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShoppingCart, Tag, Trash2, Store, FileText } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, PageHeader, Tabs, statusTone } from '@/components/ui/primitives';

interface CatalogItem { id: string; sku: string; name: string; unit: string; sale_price: string; currency: string; total_on_hand: string }
interface PortalData {
  orders: { id: string; order_no: string; status: string; order_date: string; grand_total: string; currency: string }[];
  invoices: { id: string; invoice_no: string; status: string; issue_date: string; grand_total: string; currency: string }[];
  tickets: { id: string; ticket_no: string; subject: string; stage: string; priority: string }[];
}
interface Loyalty { code: string; discount_pct: string; active: boolean }
interface CartLine { product_id: string; sku: string; name: string; quantity: number; unit_price: number }

export default function EcommercePage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('shop');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [promo, setPromo] = useState('BOSB10');
  const [customerName, setCustomerName] = useState('Marmara OEM Araç Montaj A.Ş.');

  const { data: catalog = [] } = useQuery({ queryKey: ['eco-cat'], queryFn: () => apiFetch<CatalogItem[]>('/ecommerce/catalog') });
  const { data: portal } = useQuery({ queryKey: ['eco-portal'], queryFn: () => apiFetch<PortalData>('/ecommerce/portal') });
  const { data: loyalty = [] } = useQuery({ queryKey: ['mkt-lp'], queryFn: () => apiFetch<Loyalty[]>('/marketing/loyalty') });

  const addToCart = (item: CatalogItem) => {
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.product_id === item.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { product_id: item.id, sku: item.sku, name: item.name, quantity: 1, unit_price: Number(item.sale_price) }];
    });
  };

  const matchedPromo = loyalty.find((l) => l.active && l.code.toUpperCase() === promo.trim().toUpperCase());
  const rawSub = cart.reduce((s, c) => s + c.quantity * c.unit_price, 0);
  const discPct = matchedPromo ? Number(matchedPromo.discount_pct) : 0;
  const sub = rawSub * (1 - discPct / 100);
  const tax = sub * 0.2;
  const total = sub + tax;

  const checkout = useMutation({
    mutationFn: () =>
      apiFetch<{ order_no: string; discount_pct: number }>('/ecommerce/checkout', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: customerName,
          promo_code: promo,
          items: cart.map((c) => ({ product_id: c.product_id, quantity: c.quantity, unit_price: c.unit_price })),
        }),
      }),
    onSuccess: (r) => {
      setCart([]);
      qc.invalidateQueries({ queryKey: ['eco-portal'] });
      qc.invalidateQueries({ queryKey: ['sales-orders'] });
      qc.invalidateQueries({ queryKey: ['mkt-lp'] });
      showToast(`B2B Sipariş oluşturuldu: ${r.order_no}`);
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="B2B e-Ticaret & Müşteri Portalı"
        subtitle="Odoo website_sale & portal: Online bayi kataloğu, sadakat kuponu uygulama ve self-servis sipariş/fatura portalı."
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'shop', label: `B2B Bayi Mağazası (${catalog.length})` },
        { key: 'portal', label: 'Müşteri Self-Servis Portalı' },
      ]} />

      {tab === 'shop' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {catalog.map((item) => (
              <Card key={item.id} className="p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#1b4327] dark:text-[#a3e635]">{item.sku}</span>
                    <Badge tone={Number(item.total_on_hand) > 20 ? 'green' : 'amber'}>{item.total_on_hand} {item.unit}</Badge>
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">{item.name}</div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#1f2b22]">
                  <span className="font-mono text-sm font-extrabold truncate">{formatMoney(item.sale_price, item.currency, locale)}</span>
                  <Button size="sm" onClick={() => addToCart(item)}><Store className="w-3 h-3" /> Ekle</Button>
                </div>
              </Card>
            ))}
          </div>

          <Card className="lg:col-span-4 p-4 sm:p-5 space-y-3 h-fit lg:sticky lg:top-20">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-2"><ShoppingCart className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Bayi Sepeti</h2>
              {cart.length > 0 && <button onClick={() => setCart([])} className="text-[11px] text-red-500 hover:underline">Temizle</button>}
            </div>
            <Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Bayi / Müşteri Ünvanı" />

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {cart.length === 0 ? (
                <div className="text-xs text-slate-400 text-center py-6">Katalogdan ürün ekleyin.</div>
              ) : (
                cart.map((c) => (
                  <div key={c.product_id} className="flex items-center justify-between text-xs p-2 rounded-xl bg-slate-50 dark:bg-[#0e140f]">
                    <div className="min-w-0 pr-2">
                      <div className="font-semibold truncate">{c.name}</div>
                      <div className="font-mono text-[10px] text-slate-500">{c.quantity} × {formatMoney(c.unit_price, 'TRY', locale)}</div>
                    </div>
                    <button onClick={() => setCart((p) => p.filter((x) => x.product_id !== c.product_id))} className="text-slate-400 hover:text-red-500 shrink-0">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-1.5 border-t border-slate-100 dark:border-[#1f2b22] pt-3">
              <label className="text-[11px] font-semibold flex items-center gap-1 text-slate-500"><Tag className="w-3 h-3" /> Sadakat Kuponu</label>
              <Input value={promo} onChange={(e) => setPromo(e.target.value)} placeholder="BOSB10" />
              {matchedPromo && <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">✓ %{matchedPromo.discount_pct} indirim aktif</div>}
            </div>

            <div className="space-y-1 text-xs pt-1">
              <div className="flex justify-between text-slate-500"><span>Ara Toplam</span><span className="font-mono">{formatMoney(sub, 'TRY', locale)}</span></div>
              <div className="flex justify-between text-slate-500"><span>KDV (%20)</span><span className="font-mono">{formatMoney(tax, 'TRY', locale)}</span></div>
              <div className="flex justify-between text-base font-extrabold text-[#1b4327] dark:text-[#a3e635]"><span>Toplam</span><span className="font-mono">{formatMoney(total, 'TRY', locale)}</span></div>
            </div>

            <Button variant="lime" className="w-full py-2.5" disabled={cart.length === 0 || checkout.isPending} onClick={() => checkout.mutate()}>
              Siparişi Onayla (B2B)
            </Button>
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-[#1f2b22] text-sm font-bold flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Siparişlerim ({portal?.orders.length ?? 0})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-xs">
                <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
                  {(portal?.orders ?? []).map((o) => (
                    <tr key={o.id}>
                      <td className="p-3.5 font-mono font-bold">{o.order_no}</td>
                      <td className="p-3.5 text-slate-500">{formatDate(o.order_date, locale)}</td>
                      <td className="p-3.5"><Badge tone={statusTone(o.status)}>{o.status}</Badge></td>
                      <td className="p-3.5 text-right font-mono font-bold">{formatMoney(o.grand_total, o.currency, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-[#1f2b22] text-sm font-bold">
              Faturalarım ({portal?.invoices.length ?? 0})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-xs">
                <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
                  {(portal?.invoices ?? []).map((i) => (
                    <tr key={i.id}>
                      <td className="p-3.5 font-mono font-bold">{i.invoice_no}</td>
                      <td className="p-3.5 text-slate-500">{formatDate(i.issue_date, locale)}</td>
                      <td className="p-3.5"><Badge tone={statusTone(i.status)}>{i.status}</Badge></td>
                      <td className="p-3.5 text-right font-mono font-bold">{formatMoney(i.grand_total, i.currency, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
