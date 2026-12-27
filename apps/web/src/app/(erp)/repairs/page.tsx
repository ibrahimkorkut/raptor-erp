'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PackageCheck, Plus, Wrench } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Tabs, statusTone } from '@/components/ui/primitives';

interface Repair { id: string; rma_no: string; customer_name: string; product_name: string; issue_desc: string; warranty: boolean; parts_cost: string; labor_cost: string; status: string }
interface Subcon { id: string; order_no: string; subcontractor_name: string; product_name: string; process_type: string; qty_sent: string; qty_received: string; unit_fee: string; status: string; due_date: string | null }

const NEXT_STAGE: Record<string, string> = {
  DRAFT: 'CONFIRMED',
  CONFIRMED: 'UNDER_REPAIR',
  UNDER_REPAIR: 'REPAIRED',
};

export default function RepairsPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('rma');
  const [rmaModal, setRmaModal] = useState(false);
  const [subModal, setSubModal] = useState(false);
  const [rmaForm, setRmaForm] = useState({ customer_name: '', product_name: '', issue_desc: '', warranty: true, parts_cost: '0', labor_cost: '0' });
  const [subForm, setSubForm] = useState({ subcontractor_name: '', product_name: '', process_type: 'Kataforez Kaplama', qty_sent: '200', unit_fee: '18.5' });

  const { data: repairs = [] } = useQuery({ queryKey: ['rpr-list'], queryFn: () => apiFetch<Repair[]>('/repairs/orders') });
  const { data: subcons = [] } = useQuery({ queryKey: ['rpr-sub'], queryFn: () => apiFetch<Subcon[]>('/repairs/subcontracting') });

  const addRma = useMutation({
    mutationFn: () => apiFetch('/repairs/orders', { method: 'POST', body: JSON.stringify({ ...rmaForm, parts_cost: Number(rmaForm.parts_cost), labor_cost: Number(rmaForm.labor_cost) }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rpr-list'] }); setRmaModal(false); showToast('RMA kaydı açıldı.'); },
  });
  const advanceRma = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => apiFetch(`/repairs/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rpr-list'] }); showToast('RMA durumu güncellendi.'); },
  });
  const addSub = useMutation({
    mutationFn: () => apiFetch('/repairs/subcontracting', { method: 'POST', body: JSON.stringify({ ...subForm, qty_sent: Number(subForm.qty_sent), unit_fee: Number(subForm.unit_fee) }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rpr-sub'] }); setSubModal(false); showToast('Fason emri oluşturuldu.'); },
  });
  const receiveSub = useMutation({
    mutationFn: (id: string) => apiFetch(`/repairs/subcontracting/${id}/receive`, { method: 'PATCH' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rpr-sub'] }); showToast('Fason ürün teslim alındı.'); },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Servis / Onarım (RMA) & Fason Üretim"
        subtitle="Odoo repair & mrp_subcontracting: Garanti/onarım takibi, yedek parça maliyeti ve OSB fason kaplama/ısıl işlem emirleri."
        actions={
          <Button onClick={() => (tab === 'rma' ? setRmaModal(true) : setSubModal(true))}>
            <Plus className="w-3.5 h-3.5" /> {tab === 'rma' ? 'Yeni RMA' : 'Yeni Fason Emri'}
          </Button>
        }
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'rma', label: `Servis & Onarım (${repairs.length})` },
        { key: 'subcon', label: `Fason Üretim (${subcons.length})` },
      ]} />

      {tab === 'rma' ? (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">RMA No</th>
                <th className="p-3.5">Müşteri / Ürün</th>
                <th className="p-3.5">Arıza</th>
                <th className="p-3.5">Garanti</th>
                <th className="p-3.5 text-right">Maliyet</th>
                <th className="p-3.5">Durum</th>
                <th className="p-3.5 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {repairs.map((r) => {
                const next = NEXT_STAGE[r.status];
                return (
                  <tr key={r.id}>
                    <td className="p-3.5 font-mono font-bold text-[#1b4327] dark:text-[#a3e635]">{r.rma_no}</td>
                    <td className="p-3.5"><div className="font-semibold">{r.product_name}</div><div className="text-[11px] text-slate-500">{r.customer_name}</div></td>
                    <td className="p-3.5 text-slate-600 dark:text-slate-300">{r.issue_desc}</td>
                    <td className="p-3.5"><Badge tone={r.warranty ? 'green' : 'amber'}>{r.warranty ? 'GARANTİLİ' : 'ÜCRETLİ'}</Badge></td>
                    <td className="p-3.5 text-right font-mono">{formatMoney(Number(r.parts_cost) + Number(r.labor_cost), 'TRY', locale)}</td>
                    <td className="p-3.5"><Badge tone={statusTone(r.status === 'REPAIRED' ? 'COMPLETED' : r.status)}>{r.status}</Badge></td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      {next && (
                        <Button size="sm" onClick={() => advanceRma.mutate({ id: r.id, status: next })}>
                          <Wrench className="w-3 h-3" /> {next}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Emir No</th>
                <th className="p-3.5">Fasoncu</th>
                <th className="p-3.5">Ürün & İşlem</th>
                <th className="p-3.5 text-right">Gönderilen / Gelen</th>
                <th className="p-3.5">Termin</th>
                <th className="p-3.5">Durum</th>
                <th className="p-3.5 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {subcons.map((s) => (
                <tr key={s.id}>
                  <td className="p-3.5 font-mono font-bold">{s.order_no}</td>
                  <td className="p-3.5 font-semibold">{s.subcontractor_name}</td>
                  <td className="p-3.5"><div>{s.product_name}</div><div className="text-[11px] text-slate-500">{s.process_type}</div></td>
                  <td className="p-3.5 text-right font-mono">{s.qty_sent} / {s.qty_received}</td>
                  <td className="p-3.5 text-slate-500 whitespace-nowrap">{formatDate(s.due_date, locale)}</td>
                  <td className="p-3.5"><Badge tone={statusTone(s.status)}>{s.status}</Badge></td>
                  <td className="p-3.5 text-right whitespace-nowrap">
                    {s.status !== 'RECEIVED' ? (
                      <Button size="sm" onClick={() => receiveSub.mutate(s.id)}><PackageCheck className="w-3 h-3" /> Teslim Al</Button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold"><CheckCircle2 className="w-3.5 h-3.5" /> Tamam</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={rmaModal} title="Yeni RMA / Onarım Kaydı" onClose={() => setRmaModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addRma.mutate(); }} className="space-y-3">
          <Input required placeholder="Müşteri adı" value={rmaForm.customer_name} onChange={(e) => setRmaForm({ ...rmaForm, customer_name: e.target.value })} />
          <Input required placeholder="Ürün / Kalıp" value={rmaForm.product_name} onChange={(e) => setRmaForm({ ...rmaForm, product_name: e.target.value })} />
          <Input required placeholder="Arıza açıklaması" value={rmaForm.issue_desc} onChange={(e) => setRmaForm({ ...rmaForm, issue_desc: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input type="number" placeholder="Parça Maliyeti" value={rmaForm.parts_cost} onChange={(e) => setRmaForm({ ...rmaForm, parts_cost: e.target.value })} />
            <Input type="number" placeholder="İşçilik" value={rmaForm.labor_cost} onChange={(e) => setRmaForm({ ...rmaForm, labor_cost: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={rmaForm.warranty} onChange={(e) => setRmaForm({ ...rmaForm, warranty: e.target.checked })} className="accent-[#1b4327]" />
            Garanti kapsamında
          </label>
          <Button type="submit" className="w-full">RMA Aç</Button>
        </form>
      </Modal>

      <Modal open={subModal} title="Yeni Fason Üretim Emri" onClose={() => setSubModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addSub.mutate(); }} className="space-y-3">
          <Input required placeholder="Fason firma" value={subForm.subcontractor_name} onChange={(e) => setSubForm({ ...subForm, subcontractor_name: e.target.value })} />
          <Input required placeholder="Ürün" value={subForm.product_name} onChange={(e) => setSubForm({ ...subForm, product_name: e.target.value })} />
          <Input required placeholder="İşlem (örn. Kataforez / Isıl İşlem)" value={subForm.process_type} onChange={(e) => setSubForm({ ...subForm, process_type: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input type="number" required placeholder="Miktar" value={subForm.qty_sent} onChange={(e) => setSubForm({ ...subForm, qty_sent: e.target.value })} />
            <Input type="number" step="0.5" required placeholder="Birim Ücret" value={subForm.unit_fee} onChange={(e) => setSubForm({ ...subForm, unit_fee: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Fason Emri Oluştur</Button>
        </form>
      </Modal>
    </div>
  );
}
