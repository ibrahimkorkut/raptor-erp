'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Banknote, Trash2, Printer, ShoppingBag } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Tabs } from '@/components/ui/primitives';

interface Product { id: string; sku: string; barcode: string | null; name: string; sale_price: string; total_on_hand: string }
interface PosOrder { id: string; order_no: string; customer_name: string; payment_method: string; grand_total: string; cash_received?: string; change_due: string; items?: CartItem[]; created_at: string }
interface CartItem { product_id: string; sku: string; name: string; qty: number; unit_price: number }

export default function PosPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('terminal');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discount, setDiscount] = useState('0');
  const [customer, setCustomer] = useState('Perakende Müşteri');
  const [payment, setPayment] = useState<'CARD' | 'CASH'>('CARD');
  const [cashIn, setCashIn] = useState('');
  const [cashError, setCashError] = useState('');
  const [receipt, setReceipt] = useState<PosOrder | null>(null);

  const { data: products = [] } = useQuery({ queryKey: ['inv-products'], queryFn: () => apiFetch<Product[]>('/inventory/products') });
  const { data: orders = [] } = useQuery({ queryKey: ['pos-orders'], queryFn: () => apiFetch<PosOrder[]>('/pos/orders') });

  const addToCart = (p: Product) => {
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.product_id === p.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, { product_id: p.id, sku: p.sku, name: p.name, qty: 1, unit_price: Number(p.sale_price) }];
    });
  };

  const rawSub = cart.reduce((s, i) => s + i.qty * i.unit_price, 0);
  const discPct = Math.min(90, Math.max(0, Number(discount) || 0));
  const sub = rawSub * (1 - discPct / 100);
  const tax = sub * 0.2;
  const total = sub + tax;

  const cashNum = cashIn.trim() === '' ? null : Number(cashIn);
  const cashInvalid = payment === 'CASH' && (cashNum === null || !Number.isFinite(cashNum) || cashNum < total);

  const checkout = useMutation({
    mutationFn: () =>
      apiFetch<PosOrder>('/pos/orders', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: customer,
          payment_method: payment,
          discount_pct: discPct,
          cash_received: payment === 'CASH' ? (cashNum ?? null) : total,
          items: cart,
        }),
      }),
    onSuccess: (order) => {
      setReceipt(order);
      setCart([]);
      setCashIn('');
      setCashError('');
      qc.invalidateQueries({ queryKey: ['pos-orders'] });
      qc.invalidateQueries({ queryKey: ['inv-products'] });
      qc.invalidateQueries({ queryKey: ['inv-stock'] });
      qc.invalidateQueries({ queryKey: ['inv-movements'] });
      showToast(`Satış tamamlandı: ${order.order_no}`);
    },
    onError: (e: Error) => {
      setCashError(e.message);
      showToast(e.message, 'err');
    },
  });

  const handleCheckout = () => {
    if (cashInvalid) {
      const msg = 'Nakit satış için genel toplam kadar veya daha fazla tutar giriniz.';
      setCashError(msg);
      showToast(msg, 'err');
      return;
    }
    setCashError('');
    checkout.mutate();
  };

  const filtered = products.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.sku.toLowerCase().includes(search.toLowerCase()) ||
      (p.barcode || '').includes(search)
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Satış Noktası (Odoo POS)"
        subtitle="Barkodlu dokunmatik terminal, anlık iskonto, nakit/kart tahsilat, otomatik stok düşümü ve fiş çıktısı."
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'terminal', label: 'POS Kasa Terminali' },
        { key: 'orders', label: `Geçmiş Fişler (${orders.length})` },
      ]} />

      {tab === 'terminal' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-3">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Barkod okutun veya ürün/SKU arayın..."
            />
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {filtered.map((p) => (
                <button
                  key={p.id}
                  onClick={() => addToCart(p)}
                  className="text-left p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#131a15] border border-slate-200 dark:border-[#1f2b22] hover:border-[#1b4327] dark:hover:border-[#a3e635] transition space-y-2 shadow-sm active:scale-[0.98]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[11px] font-bold text-[#1b4327] dark:text-[#a3e635] truncate">{p.sku}</span>
                    <Badge tone={Number(p.total_on_hand) > 20 ? 'green' : 'amber'}>{p.total_on_hand}</Badge>
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 min-h-[32px]">{p.name}</div>
                  <div className="text-xs sm:text-sm font-extrabold font-mono truncate">{formatMoney(p.sale_price, 'TRY', locale)}</div>
                </button>
              ))}
            </div>
          </div>

          <Card className="lg:col-span-4 p-4 sm:p-5 flex flex-col gap-3 h-fit lg:sticky lg:top-20">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-2"><ShoppingBag className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Sepet</h2>
              {cart.length > 0 && (
                <button onClick={() => setCart([])} className="text-[11px] text-red-500 hover:underline">Temizle</button>
              )}
            </div>
            <Input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Müşteri adı" />
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {cart.length === 0 ? (
                <div className="text-xs text-slate-400 text-center py-6">Ürün eklemek için karta dokunun.</div>
              ) : (
                cart.map((c) => (
                  <div key={c.product_id} className="flex items-center justify-between text-xs p-2 rounded-xl bg-slate-50 dark:bg-[#0e140f]">
                    <div className="min-w-0 pr-2">
                      <div className="font-semibold truncate">{c.name}</div>
                      <div className="font-mono text-[10px] text-slate-500">{c.qty} × {formatMoney(c.unit_price, 'TRY', locale)}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold">{formatMoney(c.qty * c.unit_price, 'TRY', locale)}</span>
                      <button onClick={() => setCart((p) => p.filter((x) => x.product_id !== c.product_id))} className="text-slate-400 hover:text-red-500">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-slate-100 dark:border-[#1f2b22] pt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-3">
                <span className="whitespace-nowrap">İskonto (%)</span>
                <Input type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} className="w-24 text-right shrink-0" />
              </div>
              <div className="flex justify-between text-slate-500"><span>Ara Toplam</span><span className="font-mono">{formatMoney(sub, 'TRY', locale)}</span></div>
              <div className="flex justify-between text-slate-500"><span>KDV (%20)</span><span className="font-mono">{formatMoney(tax, 'TRY', locale)}</span></div>
              <div className="flex justify-between text-base font-extrabold text-[#1b4327] dark:text-[#a3e635]">
                <span>Genel Toplam</span><span className="font-mono">{formatMoney(total, 'TRY', locale)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button variant={payment === 'CARD' ? 'primary' : 'secondary'} onClick={() => setPayment('CARD')}>
                <CreditCard className="w-3.5 h-3.5" /> Kart
              </Button>
              <Button variant={payment === 'CASH' ? 'primary' : 'secondary'} onClick={() => setPayment('CASH')}>
                <Banknote className="w-3.5 h-3.5" /> Nakit
              </Button>
            </div>
            {payment === 'CASH' && (
              <div className="space-y-1">
                <Input
                  type="number"
                  value={cashIn}
                  onChange={(e) => { setCashIn(e.target.value); setCashError(''); }}
                  placeholder={`Alınan tutar (min ${Math.ceil(total)})`}
                />
                {cashError && (
                  <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">{cashError}</p>
                )}
              </div>
            )}
            <Button disabled={cart.length === 0 || checkout.isPending} onClick={handleCheckout} variant="lime" className="w-full py-2.5">
              Tahsilatı Tamamla
            </Button>
          </Card>
        </div>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22]">
                <th className="p-3.5">Fiş No</th>
                <th className="p-3.5">Müşteri</th>
                <th className="p-3.5">Ödeme</th>
                <th className="p-3.5">Tarih</th>
                <th className="p-3.5 text-right">Toplam</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="p-3.5 font-mono font-bold">{o.order_no}</td>
                  <td className="p-3.5">{o.customer_name}</td>
                  <td className="p-3.5"><Badge tone="green">{o.payment_method}</Badge></td>
                  <td className="p-3.5 text-slate-500">{formatDate(o.created_at, locale)}</td>
                  <td className="p-3.5 text-right font-mono font-bold">{formatMoney(o.grand_total, 'TRY', locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={!!receipt} title={`POS Fişi — ${receipt?.order_no}`} onClose={() => setReceipt(null)}>
        {receipt && (
          <div className="space-y-3 text-xs font-mono">
            <div className="text-center border-b border-dashed pb-3">
              <div className="font-bold text-sm">RAPTOR ERP · BURSA POS</div>
              <div className="text-slate-500">{receipt.customer_name}</div>
            </div>
            <div className="flex justify-between"><span>Ödeme Tipi</span><span>{receipt.payment_method}</span></div>
            {receipt.items && receipt.items.length > 0 && (
              <div className="border-y border-dashed py-2 space-y-1">
                {receipt.items.map((it) => (
                  <div key={it.product_id} className="flex justify-between gap-2 text-[11px]">
                    <span className="truncate">{it.qty}× {it.name}</span>
                    <span className="shrink-0">{formatMoney(it.qty * it.unit_price, 'TRY', locale)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-between font-bold text-base"><span>TOPLAM</span><span>{formatMoney(receipt.grand_total, 'TRY', locale)}</span></div>
            {receipt.cash_received && (
              <div className="flex justify-between"><span>Alınan Tutar</span><span>{formatMoney(receipt.cash_received, 'TRY', locale)}</span></div>
            )}
            <div className="flex justify-between"><span>Para Üstü</span><span>{formatMoney(receipt.change_due, 'TRY', locale)}</span></div>
            <Button onClick={() => window.print()} className="w-full"><Printer className="w-3.5 h-3.5" /> Fiş Yazdır</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
