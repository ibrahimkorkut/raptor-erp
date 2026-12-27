'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Play, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { OdooChatterButton } from '@/components/odoo/OdooChatter';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs, statusTone } from '@/components/ui/primitives';

interface Bom { id: string; code: string; product_name: string; version: string; industry_profile: string; component_count: number }
interface WorkOrder { id: string; wo_no: string; product_name: string; planned_qty: string; completed_qty: string; scrap_qty: string; lot_number: string | null; work_center: string | null; status: string; due_date: string | null }
interface Product { id: string; sku: string; name: string }

export default function ManufacturingPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('wo');
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ product_id: '', planned_qty: '100', work_center: 'BOSB-PRES-02' });

  const { data: boms = [] } = useQuery({ queryKey: ['mfg-boms'], queryFn: () => apiFetch<Bom[]>('/manufacturing/boms') });
  const { data: wos = [] } = useQuery({ queryKey: ['mfg-wos'], queryFn: () => apiFetch<WorkOrder[]>('/manufacturing/work-orders') });
  const { data: products = [] } = useQuery({ queryKey: ['inv-products'], queryFn: () => apiFetch<Product[]>('/inventory/products') });

  const createWo = useMutation({
    mutationFn: () => apiFetch('/manufacturing/work-orders', {
      method: 'POST',
      body: JSON.stringify({ product_id: form.product_id, planned_qty: Number(form.planned_qty), work_center: form.work_center }),
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['mfg-wos'] }); setModal(false); showToast('Üretim iş emri oluşturuldu.'); },
  });

  const advance = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/manufacturing/work-orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: (_, v) => {
      qc.invalidateQueries({ queryKey: ['mfg-wos'] });
      qc.invalidateQueries({ queryKey: ['inv-products'] });
      qc.invalidateQueries({ queryKey: ['inv-stock'] });
      qc.invalidateQueries({ queryKey: ['inv-movements'] });
      qc.invalidateQueries({ queryKey: ['dashboard-overview'] });
      showToast(`İş emri durumu: ${v.status}`);
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Üretim & MRP / BOM (Bursa OSB)"
        subtitle="BOSB / DOSAB / İnegöl uyumlu ürün ağaçları, iş emirleri, lot izlenebilirliği ve otomatik mamul girişi."
        actions={
          <>
            <OdooChatterButton entityType="work_order" />
            <Button onClick={() => setModal(true)}><Plus className="w-3.5 h-3.5" /> İş Emri Aç</Button>
          </>
        }
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'wo', label: `İş Emirleri (${wos.length})` },
        { key: 'bom', label: `Ürün Ağaçları / BOM (${boms.length})` },
      ]} />

      {tab === 'wo' ? (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">İş Emri</th>
                <th className="p-3.5">Ürün</th>
                <th className="p-3.5">Hat / İstasyon</th>
                <th className="p-3.5">Lot No</th>
                <th className="p-3.5 text-right">Plan / Üretilen</th>
                <th className="p-3.5">Termin</th>
                <th className="p-3.5">Durum</th>
                <th className="p-3.5 text-right">Aksiyon</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {wos.map((w) => (
                <tr key={w.id}>
                  <td className="p-3.5 font-mono font-bold text-[#1b4327] dark:text-[#a3e635]">{w.wo_no}</td>
                  <td className="p-3.5 font-medium">{w.product_name}</td>
                  <td className="p-3.5 font-mono text-slate-500">{w.work_center || '—'}</td>
                  <td className="p-3.5 font-mono">{w.lot_number || '—'}</td>
                  <td className="p-3.5 text-right font-mono">{formatNumber(w.completed_qty, locale)} / {formatNumber(w.planned_qty, locale)}</td>
                  <td className="p-3.5 text-slate-500">{formatDate(w.due_date, locale)}</td>
                  <td className="p-3.5"><Badge tone={statusTone(w.status)}>{w.status}</Badge></td>
                  <td className="p-3.5 text-right space-x-1 whitespace-nowrap">
                    {w.status === 'PLANNED' && (
                      <Button size="sm" variant="secondary" onClick={() => advance.mutate({ id: w.id, status: 'IN_PROGRESS' })}><Play className="w-3 h-3" /> Başlat</Button>
                    )}
                    {(w.status === 'IN_PROGRESS' || w.status === 'QC') && (
                      <Button size="sm" onClick={() => advance.mutate({ id: w.id, status: 'COMPLETED' })}><CheckCircle2 className="w-3 h-3" /> Tamamla</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {boms.map((b) => (
            <Card key={b.id} className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[#1b4327] dark:text-[#a3e635]">{b.code} ({b.version})</span>
                <Badge tone="lime">{b.industry_profile}</Badge>
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">{b.product_name}</div>
              <div className="text-xs text-slate-500">{b.component_count} bileşen kalemi tanımlı</div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modal} title="Yeni Üretim İş Emri" onClose={() => setModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); createWo.mutate(); }} className="space-y-3">
          <Select required value={form.product_id} onChange={(e) => setForm({ ...form, product_id: e.target.value })}>
            <option value="">Üretilecek Ürün</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
          </Select>
          <Input type="number" required placeholder="Planlanan Miktar" value={form.planned_qty} onChange={(e) => setForm({ ...form, planned_qty: e.target.value })} />
          <Input placeholder="İş Merkezi (örn. BOSB-PRES-02)" value={form.work_center} onChange={(e) => setForm({ ...form, work_center: e.target.value })} />
          <Button type="submit" className="w-full">İş Emri Oluştur</Button>
        </form>
      </Modal>
    </div>
  );
}
