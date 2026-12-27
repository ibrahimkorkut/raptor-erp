'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs } from '@/components/ui/primitives';

interface Product { id: string; sku: string; barcode: string | null; name: string; unit: string; cost_price: string; sale_price: string; currency: string; min_stock: string; total_on_hand: string }
interface StockBal { warehouse_id: string; warehouse_code: string; warehouse_name: string; product_id: string; sku: string; product_name: string; qty_on_hand: string; avg_cost: string }
interface Movement { id: string; product_sku: string; product_name: string; from_warehouse: string | null; to_warehouse: string | null; movement_type: string; quantity: string; lot_number: string | null; created_at: string }
interface Warehouse { id: string; code: string; name: string }

export default function InventoryPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('products');
  const [prodModal, setProdModal] = useState(false);
  const [trModal, setTrModal] = useState(false);
  const [prodForm, setProdForm] = useState({ sku: '', barcode: '', name: '', unit: 'PCS', cost_price: '100', sale_price: '180', min_stock: '20' });
  const [trForm, setTrForm] = useState({ product_id: '', from_warehouse_id: '', to_warehouse_id: '', quantity: '10', lot_number: '' });

  const { data: products = [] } = useQuery({ queryKey: ['inv-products'], queryFn: () => apiFetch<Product[]>('/inventory/products') });
  const { data: stock = [] } = useQuery({ queryKey: ['inv-stock'], queryFn: () => apiFetch<StockBal[]>('/inventory/stock') });
  const { data: movements = [] } = useQuery({ queryKey: ['inv-movements'], queryFn: () => apiFetch<Movement[]>('/inventory/movements') });
  const { data: warehouses = [] } = useQuery({ queryKey: ['org-warehouses'], queryFn: () => apiFetch<Warehouse[]>('/org/warehouses') });

  const addProduct = useMutation({
    mutationFn: () => apiFetch('/inventory/products', {
      method: 'POST',
      body: JSON.stringify({
        ...prodForm,
        cost_price: Number(prodForm.cost_price),
        sale_price: Number(prodForm.sale_price),
        min_stock: Number(prodForm.min_stock),
        track_lot: true,
      }),
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['inv-products'] }); setProdModal(false); showToast('Ürün kataloğa eklendi.'); },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const transfer = useMutation({
    mutationFn: () => apiFetch('/inventory/transfers', {
      method: 'POST',
      body: JSON.stringify({ ...trForm, quantity: Number(trForm.quantity) }),
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inv-stock'] });
      qc.invalidateQueries({ queryKey: ['inv-movements'] });
      qc.invalidateQueries({ queryKey: ['inv-products'] });
      setTrModal(false);
      showToast('Atomik depo transferi tamamlandı.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Stok & Çoklu Depo (WMS)"
        subtitle="Barkod/SKU kataloğu, lot izlenebilirliği, atomik depolar arası transfer ve kritik stok uyarıları."
        actions={
          <>
            <Button variant="secondary" onClick={() => setTrModal(true)}><ArrowLeftRight className="w-3.5 h-3.5" /> Depo Transferi</Button>
            <Button onClick={() => setProdModal(true)}><Plus className="w-3.5 h-3.5" /> Yeni Ürün</Button>
          </>
        }
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'products', label: `Ürün Kataloğu (${products.length})` },
        { key: 'warehouses', label: `Depo Bakiyeleri (${stock.length})` },
        { key: 'movements', label: `Hareket Defteri (${movements.length})` },
      ]} />

      {tab === 'products' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">SKU</th>
                <th className="p-3.5">Barkod</th>
                <th className="p-3.5">Ürün Adı</th>
                <th className="p-3.5 text-right">Maliyet</th>
                <th className="p-3.5 text-right">Satış Fiyatı</th>
                <th className="p-3.5 text-right">Stok</th>
                <th className="p-3.5">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {products.map((p) => {
                const low = Number(p.total_on_hand) <= Number(p.min_stock);
                return (
                  <tr key={p.id}>
                    <td className="p-3.5 font-mono font-bold text-[#1b4327] dark:text-[#a3e635]">{p.sku}</td>
                    <td className="p-3.5 font-mono text-slate-500">{p.barcode || '—'}</td>
                    <td className="p-3.5 font-medium">{p.name}</td>
                    <td className="p-3.5 text-right font-mono">{formatMoney(p.cost_price, p.currency, locale)}</td>
                    <td className="p-3.5 text-right font-mono">{formatMoney(p.sale_price, p.currency, locale)}</td>
                    <td className="p-3.5 text-right font-mono font-bold">{formatNumber(p.total_on_hand, locale)} {p.unit}</td>
                    <td className="p-3.5">{low ? <Badge tone="red">KRİTİK</Badge> : <Badge tone="green">NORMAL</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'warehouses' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Depo</th>
                <th className="p-3.5">SKU</th>
                <th className="p-3.5">Ürün</th>
                <th className="p-3.5 text-right">Elde</th>
                <th className="p-3.5 text-right">Ort. Maliyet</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {stock.map((s) => (
                <tr key={`${s.warehouse_id}-${s.product_id}`}>
                  <td className="p-3.5 font-semibold">{s.warehouse_code} — {s.warehouse_name}</td>
                  <td className="p-3.5 font-mono">{s.sku}</td>
                  <td className="p-3.5">{s.product_name}</td>
                  <td className="p-3.5 text-right font-mono font-bold">{formatNumber(s.qty_on_hand, locale)}</td>
                  <td className="p-3.5 text-right font-mono">{formatMoney(s.avg_cost, 'TRY', locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'movements' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Tarih</th>
                <th className="p-3.5">Tip</th>
                <th className="p-3.5">Ürün</th>
                <th className="p-3.5">Kaynak → Hedef</th>
                <th className="p-3.5">Lot</th>
                <th className="p-3.5 text-right">Miktar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {movements.map((m) => (
                <tr key={m.id}>
                  <td className="p-3.5 text-slate-500">{formatDate(m.created_at, locale)}</td>
                  <td className="p-3.5"><Badge tone={m.movement_type === 'IN' ? 'green' : m.movement_type === 'OUT' ? 'red' : 'blue'}>{m.movement_type}</Badge></td>
                  <td className="p-3.5">{m.product_sku} — {m.product_name}</td>
                  <td className="p-3.5 font-mono">{m.from_warehouse || '—'} → {m.to_warehouse || '—'}</td>
                  <td className="p-3.5 font-mono text-slate-500">{m.lot_number || '—'}</td>
                  <td className="p-3.5 text-right font-mono font-bold">{formatNumber(m.quantity, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={prodModal} title="Yeni Ürün Kartı" onClose={() => setProdModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addProduct.mutate(); }} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input required placeholder="SKU" value={prodForm.sku} onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })} />
            <Input placeholder="Barkod (EAN-13)" value={prodForm.barcode} onChange={(e) => setProdForm({ ...prodForm, barcode: e.target.value })} />
          </div>
          <Input required placeholder="Ürün Adı" value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input type="number" required placeholder="Maliyet" value={prodForm.cost_price} onChange={(e) => setProdForm({ ...prodForm, cost_price: e.target.value })} />
            <Input type="number" required placeholder="Satış" value={prodForm.sale_price} onChange={(e) => setProdForm({ ...prodForm, sale_price: e.target.value })} />
            <Input type="number" placeholder="Min Stok" value={prodForm.min_stock} onChange={(e) => setProdForm({ ...prodForm, min_stock: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Ürün Ekle</Button>
        </form>
      </Modal>

      <Modal open={trModal} title="Atomik Depolar Arası Transfer" onClose={() => setTrModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); transfer.mutate(); }} className="space-y-3">
          <Select required value={trForm.product_id} onChange={(e) => setTrForm({ ...trForm, product_id: e.target.value })}>
            <option value="">Ürün Seçin</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Select required value={trForm.from_warehouse_id} onChange={(e) => setTrForm({ ...trForm, from_warehouse_id: e.target.value })}>
              <option value="">Kaynak Depo</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}
            </Select>
            <Select required value={trForm.to_warehouse_id} onChange={(e) => setTrForm({ ...trForm, to_warehouse_id: e.target.value })}>
              <option value="">Hedef Depo</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input type="number" required placeholder="Miktar" value={trForm.quantity} onChange={(e) => setTrForm({ ...trForm, quantity: e.target.value })} />
            <Input placeholder="Lot No" value={trForm.lot_number} onChange={(e) => setTrForm({ ...trForm, lot_number: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Transferi Gerçekleştir</Button>
        </form>
      </Modal>
    </div>
  );
}
