'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, PackageCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs, statusTone } from '@/components/ui/primitives';

interface Supplier { id: string; code: string; name: string; city: string | null; currency: string; payment_terms_days: number }
interface PoOrder { id: string; order_no: string; supplier_name: string; doc_type: string; order_date: string; status: string; currency: string; grand_total: string }
interface Product { id: string; sku: string; name: string; cost_price: string }

export default function PurchasingPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('orders');
  const [supModal, setSupModal] = useState(false);
  const [poModal, setPoModal] = useState(false);
  const [supForm, setSupForm] = useState({ code: '', name: '', city: 'Bursa', currency: 'TRY' });
  const [poForm, setPoForm] = useState({ supplier_id: '', product_id: '', qty: '100', unit_cost: '40' });

  const { data: orders = [] } = useQuery({ queryKey: ['po-orders'], queryFn: () => apiFetch<PoOrder[]>('/purchasing/orders') });
  const { data: suppliers = [] } = useQuery({ queryKey: ['po-suppliers'], queryFn: () => apiFetch<Supplier[]>('/purchasing/suppliers') });
  const { data: products = [] } = useQuery({ queryKey: ['inv-products'], queryFn: () => apiFetch<Product[]>('/inventory/products') });

  const addSup = useMutation({
    mutationFn: () => apiFetch('/purchasing/suppliers', { method: 'POST', body: JSON.stringify(supForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['po-suppliers'] }); setSupModal(false); showToast('Tedarikçi eklendi.'); },
  });

  const addPo = useMutation({
    mutationFn: () => apiFetch('/purchasing/orders', {
      method: 'POST',
      body: JSON.stringify({
        supplier_id: poForm.supplier_id,
        lines: [{ product_id: poForm.product_id, quantity: Number(poForm.qty), unit_cost: Number(poForm.unit_cost), tax_rate: 20 }],
      }),
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['po-orders'] }); setPoModal(false); showToast('Satınalma siparişi oluşturuldu.'); },
  });

  const receivePo = useMutation({
    mutationFn: (id: string) => apiFetch(`/purchasing/orders/${id}/receive`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['po-orders'] });
      qc.invalidateQueries({ queryKey: ['inv-products'] });
      qc.invalidateQueries({ queryKey: ['inv-stock'] });
      qc.invalidateQueries({ queryKey: ['inv-movements'] });
      qc.invalidateQueries({ queryKey: ['dashboard-overview'] });
      showToast('Mal kabul tamamlandı, ağırlıklı ortalama maliyet güncellendi.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Satınalma (MM-PUR)"
        subtitle="Tedarikçi yönetimi, satınalma talepleri/siparişleri ve ağırlıklı ortalama maliyetli mal kabul."
        actions={
          <>
            <Button variant="secondary" onClick={() => setSupModal(true)}><Plus className="w-3.5 h-3.5" /> Tedarikçi</Button>
            <Button onClick={() => setPoModal(true)}><Plus className="w-3.5 h-3.5" /> Yeni PO</Button>
          </>
        }
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'orders', label: `Satınalma Siparişleri (${orders.length})` },
        { key: 'suppliers', label: `Tedarikçiler (${suppliers.length})` },
      ]} />

      {tab === 'orders' ? (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">PO No</th>
                <th className="p-3.5">Tedarikçi</th>
                <th className="p-3.5">Tarih</th>
                <th className="p-3.5">Durum</th>
                <th className="p-3.5 text-right">Toplam</th>
                <th className="p-3.5 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="p-3.5 font-mono font-bold">{o.order_no}</td>
                  <td className="p-3.5">{o.supplier_name}</td>
                  <td className="p-3.5 text-slate-500">{formatDate(o.order_date, locale)}</td>
                  <td className="p-3.5"><Badge tone={statusTone(o.status)}>{o.status}</Badge></td>
                  <td className="p-3.5 text-right font-mono font-bold">{formatMoney(o.grand_total, o.currency, locale)}</td>
                  <td className="p-3.5 text-right">
                    {(o.status === 'DRAFT' || o.status === 'APPROVED') && (
                      <Button size="sm" onClick={() => receivePo.mutate(o.id)}>
                        <PackageCheck className="w-3 h-3" /> Mal Kabul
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
          <table className="w-full min-w-[540px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Kod</th>
                <th className="p-3.5">Tedarikçi</th>
                <th className="p-3.5">Şehir</th>
                <th className="p-3.5">Vade</th>
                <th className="p-3.5">Döviz</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {suppliers.map((s) => (
                <tr key={s.id}>
                  <td className="p-3.5 font-mono font-bold">{s.code}</td>
                  <td className="p-3.5 font-medium">{s.name}</td>
                  <td className="p-3.5 text-slate-500">{s.city}</td>
                  <td className="p-3.5">{s.payment_terms_days} gün</td>
                  <td className="p-3.5 font-mono">{s.currency}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={supModal} title="Yeni Tedarikçi" onClose={() => setSupModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addSup.mutate(); }} className="space-y-3">
          <Input required placeholder="Tedarikçi Kodu" value={supForm.code} onChange={(e) => setSupForm({ ...supForm, code: e.target.value })} />
          <Input required placeholder="Firma Adı" value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} />
          <Input placeholder="Şehir" value={supForm.city} onChange={(e) => setSupForm({ ...supForm, city: e.target.value })} />
          <Button type="submit" className="w-full">Kaydet</Button>
        </form>
      </Modal>

      <Modal open={poModal} title="Yeni Satınalma Siparişi" onClose={() => setPoModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addPo.mutate(); }} className="space-y-3">
          <Select required value={poForm.supplier_id} onChange={(e) => setPoForm({ ...poForm, supplier_id: e.target.value })}>
            <option value="">Tedarikçi Seçin</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select required value={poForm.product_id} onChange={(e) => {
            const p = products.find((x) => x.id === e.target.value);
            setPoForm({ ...poForm, product_id: e.target.value, unit_cost: p ? p.cost_price : poForm.unit_cost });
          }}>
            <option value="">Ürün Seçin</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input type="number" required placeholder="Miktar" value={poForm.qty} onChange={(e) => setPoForm({ ...poForm, qty: e.target.value })} />
            <Input type="number" required placeholder="Birim Maliyet" value={poForm.unit_cost} onChange={(e) => setPoForm({ ...poForm, unit_cost: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">PO Oluştur</Button>
        </form>
      </Modal>
    </div>
  );
}
