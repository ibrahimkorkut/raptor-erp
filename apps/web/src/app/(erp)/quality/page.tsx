'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X, AlertTriangle, Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Tabs } from '@/components/ui/primitives';

interface QcCheck { id: string; check_no: string; product_name: string; lot_number: string | null; control_point: string; measured_value: string | null; tolerance: string | null; result: string; inspector_name: string | null }
interface QcAlert { id: string; alert_no: string; title: string; product_name: string | null; severity: string; stage: string; root_cause: string | null }

export default function QualityPage() {
  const qc = useQueryClient();
  const { showToast } = useRaptor();
  const [tab, setTab] = useState('checks');
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ product_name: '', lot_number: '', control_point: '', measured_value: '', tolerance: '' });

  const { data: checks = [] } = useQuery({ queryKey: ['qlt-checks'], queryFn: () => apiFetch<QcCheck[]>('/quality/checks') });
  const { data: alerts = [] } = useQuery({ queryKey: ['qlt-alerts'], queryFn: () => apiFetch<QcAlert[]>('/quality/alerts') });

  const addCheck = useMutation({
    mutationFn: () => apiFetch('/quality/checks', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['qlt-checks'] }); setModal(false); showToast('Kalite kontrol kaydı açıldı.'); },
  });

  const setResult = useMutation({
    mutationFn: ({ id, result }: { id: string; result: 'PASS' | 'FAIL' }) =>
      apiFetch(`/quality/checks/${id}/result`, { method: 'PATCH', body: JSON.stringify({ result }) }),
    onSuccess: (_, v) => { qc.invalidateQueries({ queryKey: ['qlt-checks'] }); showToast(`Sonuç: ${v.result}`); },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Kalite Kontrol & IATF 16949"
        subtitle="Odoo Quality: Lot bazlı CMM/tolerans ölçümleri, tek tık PASS/FAIL ve NCR uygunsuzluk uyarıları."
        actions={<Button onClick={() => setModal(true)}><Plus className="w-3.5 h-3.5" /> Kontrol Noktası</Button>}
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'checks', label: `Kalite Kontrolleri (${checks.length})` },
        { key: 'alerts', label: `NCR Uyarıları (${alerts.length})` },
      ]} />

      {tab === 'checks' ? (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22]">
                <th className="p-3.5">No</th>
                <th className="p-3.5">Ürün & Lot</th>
                <th className="p-3.5">Kontrol Noktası</th>
                <th className="p-3.5">Ölçüm / Tolerans</th>
                <th className="p-3.5">Sonuç</th>
                <th className="p-3.5 text-right">Karar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {checks.map((c) => (
                <tr key={c.id}>
                  <td className="p-3.5 font-mono font-bold">{c.check_no}</td>
                  <td className="p-3.5"><div className="font-semibold">{c.product_name}</div><div className="font-mono text-[10px] text-slate-400">{c.lot_number}</div></td>
                  <td className="p-3.5">{c.control_point}</td>
                  <td className="p-3.5 font-mono">{c.measured_value} <span className="text-slate-400">({c.tolerance})</span></td>
                  <td className="p-3.5"><Badge tone={c.result === 'PASS' ? 'green' : c.result === 'FAIL' ? 'red' : 'amber'}>{c.result}</Badge></td>
                  <td className="p-3.5 text-right space-x-1 whitespace-nowrap">
                    <Button size="sm" onClick={() => setResult.mutate({ id: c.id, result: 'PASS' })}><Check className="w-3 h-3" /> PASS</Button>
                    <Button size="sm" variant="danger" onClick={() => setResult.mutate({ id: c.id, result: 'FAIL' })}><X className="w-3 h-3" /> FAIL</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {alerts.map((a) => (
            <Card key={a.id} className="p-5 space-y-2 border-red-200 dark:border-red-900/50">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-red-600 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> {a.alert_no}</span>
                <Badge tone="red">{a.severity}</Badge>
              </div>
              <div className="text-sm font-bold">{a.title}</div>
              <div className="text-xs text-slate-500">{a.product_name} · Kök Neden: {a.root_cause || 'Analizde'}</div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modal} title="Yeni Kalite Kontrol Kaydı" onClose={() => setModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addCheck.mutate(); }} className="space-y-3">
          <Input required placeholder="Ürün adı" value={form.product_name} onChange={(e) => setForm({ ...form, product_name: e.target.value })} />
          <Input placeholder="Lot No" value={form.lot_number} onChange={(e) => setForm({ ...form, lot_number: e.target.value })} />
          <Input required placeholder="Kontrol noktası" value={form.control_point} onChange={(e) => setForm({ ...form, control_point: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input placeholder="Ölçülen değer" value={form.measured_value} onChange={(e) => setForm({ ...form, measured_value: e.target.value })} />
            <Input placeholder="Tolerans" value={form.tolerance} onChange={(e) => setForm({ ...form, tolerance: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Kaydet</Button>
        </form>
      </Modal>
    </div>
  );
}
