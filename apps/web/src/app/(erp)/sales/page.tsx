'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Truck, FileText, Check } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { OdooChatterButton } from '@/components/odoo/OdooChatter';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs, statusTone } from '@/components/ui/primitives';

interface Customer { id: string; code: string; name: string; city: string | null; segment: string; currency: string; credit_limit: string }
interface SalesOrder { id: string; order_no: string; customer_name: string; doc_type: string; order_date: string; status: string; currency: string; grand_total: string }
interface Product { id: string; sku: string; name: string; sale_price: string }

export default function SalesPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('orders');
  const [custModal, setCustModal] = useState(false);
  const [ordModal, setOrdModal] = useState(false);
  const [custForm, setCustForm] = useState({ code: '', name: '', city: 'Bursa', segment: 'TIER1_OEM', currency: 'TRY' });
  const [ordForm, setOrdForm] = useState({ customer_id: '', product_id: '', qty: '10', unit_price: '310', doc_type: 'ORDER' });

  const { data: orders = [] } = useQuery({ queryKey: ['sales-orders'], queryFn: () => apiFetch<SalesOrder[]>('/sales/orders') });
  const { data: customers = [] } = useQuery({ queryKey: ['sales-customers'], queryFn: () => apiFetch<Customer[]>('/sales/customers') });
  const { data: products = [] } = useQuery({ queryKey: ['inv-products'], queryFn: () => apiFetch<Product[]>('/inventory/products') });

  const addCust = useMutation({
    mutationFn: () => apiFetch('/sales/customers', { method: 'POST', body: JSON.stringify(custForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['sales-customers'] }); setCustModal(false); showToast('Müşteri kartı eklendi.'); },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const addOrder = useMutation({
    mutationFn: () => apiFetch('/sales/orders', {
      method: 'POST',
      body: JSON.stringify({
        customer_id: ordForm.customer_id,
        doc_type: ordForm.doc_type,
        lines: [{ product_id: ordForm.product_id, quantity: Number(ordForm.qty), unit_price: Number(ordForm.unit_price), tax_rate: 20 }],
      }),
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['sales-orders'] }); setOrdModal(false); showToast('Satış siparişi oluşturuldu.'); },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const action = useMutation({
    mutationFn: ({ id, act }: { id: string; act: 'confirm' | 'deliver' | 'invoice' }) =>
      apiFetch(`/sales/orders/${id}/${act}`, { method: 'POST' }),
    onSuccess: (_, v) => {
      qc.invalidateQueries({ queryKey: ['sales-orders'] });
      qc.invalidateQueries({ queryKey: ['inv-products'] });
      qc.invalidateQueries({ queryKey: ['fin-invoices'] });
      showToast(`İşlem tamamlandı: ${v.act.toUpperCase()}`);
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Satış Yönetimi (SD)"
        subtitle="Teklif → Sipariş → Otomatik Stok Çıkışlı Sevkiyat → e-Fatura uçtan uca akışı."
        actions={
          <>
            <OdooChatterButton entityType="sales_order" />
            <Button variant="secondary" onClick={() => setCustModal(true)}><Plus className="w-3.5 h-3.5" /> Yeni Müşteri</Button>
            <Button onClick={() => setOrdModal(true)}><Plus className="w-3.5 h-3.5" /> Yeni Sipariş / Teklif</Button>
          </>
        }
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'orders', label: `Siparişler & Teklifler (${orders.length})` },
        { key: 'customers', label: `Müşteriler (${customers.length})` },
      ]} />

      {tab === 'orders' ? (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">No</th>
                <th className="p-3.5">Tür</th>
                <th className="p-3.5">Müşteri</th>
                <th className="p-3.5">Tarih</th>
                <th className="p-3.5">Durum</th>
                <th className="p-3.5 text-right">Toplam</th>
                <th className="p-3.5 text-right">Akış</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="p-3.5 font-mono font-bold">{o.order_no}</td>
                  <td className="p-3.5"><Badge tone="neutral">{o.doc_type}</Badge></td>
                  <td className="p-3.5">{o.customer_name}</td>
                  <td className="p-3.5 text-slate-500">{formatDate(o.order_date, locale)}</td>
                  <td className="p-3.5"><Badge tone={statusTone(o.status)}>{o.status}</Badge></td>
                  <td className="p-3.5 text-right font-mono font-bold">{formatMoney(o.grand_total, o.currency, locale)}</td>
                  <td className="p-3.5 text-right space-x-1 whitespace-nowrap">
                    {o.status === 'DRAFT' && (
                      <Button size="sm" variant="secondary" onClick={() => action.mutate({ id: o.id, act: 'confirm' })}>
                        <Check className="w-3 h-3" /> Onayla
                      </Button>
                    )}
                    {(o.status === 'DRAFT' || o.status === 'CONFIRMED') && (
                      <Button size="sm" variant="secondary" onClick={() => action.mutate({ id: o.id, act: 'deliver' })}>
                        <Truck className="w-3 h-3" /> Sevk Et
                      </Button>
                    )}
                    {o.status !== 'INVOICED' && (
                      <Button size="sm" onClick={() => action.mutate({ id: o.id, act: 'invoice' })}>
                        <FileText className="w-3 h-3" /> Faturala
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Kod</th>
                <th className="p-3.5">Ünvan</th>
                <th className="p-3.5">Şehir</th>
                <th className="p-3.5">Segment</th>
                <th className="p-3.5 text-right">Kredi Limiti</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {customers.map((c) => (
                <tr key={c.id}>
                  <td className="p-3.5 font-mono font-bold">{c.code}</td>
                  <td className="p-3.5 font-medium">{c.name}</td>
                  <td className="p-3.5 text-slate-500">{c.city}</td>
                  <td className="p-3.5"><Badge tone="blue">{c.segment}</Badge></td>
                  <td className="p-3.5 text-right font-mono">{formatMoney(c.credit_limit, c.currency, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={custModal} title="Yeni Müşteri Kartı" onClose={() => setCustModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addCust.mutate(); }} className="space-y-3">
          <Input required placeholder="Müşteri Kodu (örn. MUS-010)" value={custForm.code} onChange={(e) => setCustForm({ ...custForm, code: e.target.value })} />
          <Input required placeholder="Firma Ünvanı" value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input placeholder="Şehir" value={custForm.city} onChange={(e) => setCustForm({ ...custForm, city: e.target.value })} />
            <Select value={custForm.currency} onChange={(e) => setCustForm({ ...custForm, currency: e.target.value })}>
              <option value="TRY">TRY</option>
              <option value="EUR">EUR</option>
              <option value="USD">USD</option>
            </Select>
          </div>
          <Button type="submit" className="w-full">Kaydet</Button>
        </form>
      </Modal>

      <Modal open={ordModal} title="Yeni Satış Siparişi" onClose={() => setOrdModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addOrder.mutate(); }} className="space-y-3">
          <Select value={ordForm.doc_type} onChange={(e) => setOrdForm({ ...ordForm, doc_type: e.target.value })}>
            <option value="ORDER">Satış Siparişi</option>
            <option value="QUOTATION">Teklif</option>
          </Select>
          <Select required value={ordForm.customer_id} onChange={(e) => setOrdForm({ ...ordForm, customer_id: e.target.value })}>
            <option value="">Müşteri Seçin</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select required value={ordForm.product_id} onChange={(e) => {
            const p = products.find((x) => x.id === e.target.value);
            setOrdForm({ ...ordForm, product_id: e.target.value, unit_price: p ? p.sale_price : ordForm.unit_price });
          }}>
            <option value="">Ürün Seçin</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input type="number" required placeholder="Miktar" value={ordForm.qty} onChange={(e) => setOrdForm({ ...ordForm, qty: e.target.value })} />
            <Input type="number" required placeholder="Birim Fiyat" value={ordForm.unit_price} onChange={(e) => setOrdForm({ ...ordForm, unit_price: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Sipariş Oluştur</Button>
        </form>
      </Modal>
    </div>
  );
}
