'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Truck, Wrench, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { OdooChatterButton } from '@/components/odoo/OdooChatter';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs, statusTone } from '@/components/ui/primitives';

interface Equip { id: string; code: string; name: string; category: string; work_center: string | null; health_score: number; next_service_date: string | null; status: string }
interface MaintReq { id: string; req_no: string; equipment_name: string | null; title: string; maintenance_type: string; priority: string; stage: string; technician_name: string | null }
interface Fleet { id: string; plate_no: string; model: string; driver_name: string | null; odometer_km: number; status: string; next_inspection_date: string | null }

export default function MaintenancePage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('requests');
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ equipment_id: '', title: '', maintenance_type: 'PREVENTIVE', technician_name: 'Mehmet Aydın' });

  const { data: equip = [] } = useQuery({ queryKey: ['mnt-eq'], queryFn: () => apiFetch<Equip[]>('/maintenance/equipment') });
  const { data: reqs = [] } = useQuery({ queryKey: ['mnt-req'], queryFn: () => apiFetch<MaintReq[]>('/maintenance/requests') });
  const { data: fleet = [] } = useQuery({ queryKey: ['mnt-fleet'], queryFn: () => apiFetch<Fleet[]>('/maintenance/fleet') });

  const addReq = useMutation({
    mutationFn: () => apiFetch('/maintenance/requests', { method: 'POST', body: JSON.stringify({ ...form, equipment_id: form.equipment_id || null }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['mnt-req'] }); setModal(false); showToast('Bakım talebi oluşturuldu.'); },
  });

  const advance = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      apiFetch(`/maintenance/requests/${id}/stage`, { method: 'PATCH', body: JSON.stringify({ stage }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['mnt-req'] }); showToast('Bakım durumu güncellendi.'); },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Bakım Onarım & Araç Filosu"
        subtitle="Odoo Maintenance & Fleet: BOSB pres/CNC sağlık skoru, önleyici bakım ve Gemlik liman lojistik filosu."
        actions={
          <>
            <OdooChatterButton entityType="maintenance" />
            <Button onClick={() => setModal(true)}><Plus className="w-3.5 h-3.5" /> Bakım Talebi</Button>
          </>
        }
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'requests', label: `Bakım Talepleri (${reqs.length})` },
        { key: 'equipment', label: `Makineler (${equip.length})` },
        { key: 'fleet', label: `Araç Filosu (${fleet.length})` },
      ]} />

      {tab === 'requests' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22]">
                <th className="p-3.5">Talep</th>
                <th className="p-3.5">Ekipman</th>
                <th className="p-3.5">Başlık</th>
                <th className="p-3.5">Tür</th>
                <th className="p-3.5">Teknisyen</th>
                <th className="p-3.5">Durum</th>
                <th className="p-3.5 text-right">Aksiyon</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {reqs.map((r) => (
                <tr key={r.id}>
                  <td className="p-3.5 font-mono font-bold">{r.req_no}</td>
                  <td className="p-3.5">{r.equipment_name || '—'}</td>
                  <td className="p-3.5 font-semibold">{r.title}</td>
                  <td className="p-3.5"><Badge tone={r.maintenance_type === 'CORRECTIVE' ? 'red' : 'blue'}>{r.maintenance_type}</Badge></td>
                  <td className="p-3.5 text-slate-500">{r.technician_name || '—'}</td>
                  <td className="p-3.5"><Badge tone={statusTone(r.stage)}>{r.stage}</Badge></td>
                  <td className="p-3.5 text-right whitespace-nowrap">
                    {r.stage !== 'REPAIRED' && (
                      <Button size="sm" onClick={() => advance.mutate({ id: r.id, stage: 'REPAIRED' })}><CheckCircle2 className="w-3 h-3" /> Tamamla</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'equipment' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {equip.map((e) => (
            <Card key={e.id} className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" />
                  <span className="font-mono text-xs font-bold">{e.code}</span>
                </div>
                <Badge tone={e.status === 'OPERATIONAL' ? 'green' : 'amber'}>{e.status}</Badge>
              </div>
              <div className="text-sm font-bold">{e.name}</div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-500"><span>Sağlık Skoru</span><span className="font-mono font-bold">%{e.health_score}</span></div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-[#1f2b22] overflow-hidden">
                  <div className="h-full bg-[#22c55e]" style={{ width: `${e.health_score}%` }} />
                </div>
              </div>
              <div className="text-[11px] text-slate-500">İstasyon: {e.work_center} · Sonraki Bakım: {formatDate(e.next_service_date, locale)}</div>
            </Card>
          ))}
        </div>
      )}

      {tab === 'fleet' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {fleet.map((v) => (
            <Card key={v.id} className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-extrabold flex items-center gap-2"><Truck className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> {v.plate_no}</span>
                <Badge tone={statusTone(v.status)}>{v.status}</Badge>
              </div>
              <div className="text-xs font-semibold">{v.model}</div>
              <div className="text-[11px] text-slate-500">Sürücü: {v.driver_name} · {v.odometer_km.toLocaleString(locale)} km</div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modal} title="Yeni Bakım Talebi" onClose={() => setModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addReq.mutate(); }} className="space-y-3">
          <Select value={form.equipment_id} onChange={(e) => setForm({ ...form, equipment_id: e.target.value })}>
            <option value="">Makine Seçin</option>
            {equip.map((e) => <option key={e.id} value={e.id}>{e.code} — {e.name}</option>)}
          </Select>
          <Input required placeholder="Arıza / bakım açıklaması" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Select value={form.maintenance_type} onChange={(e) => setForm({ ...form, maintenance_type: e.target.value })}>
            <option value="PREVENTIVE">Önleyici (PREVENTIVE)</option>
            <option value="CORRECTIVE">Arıza Müdahale (CORRECTIVE)</option>
          </Select>
          <Button type="submit" className="w-full">Kaydet</Button>
        </form>
      </Modal>
    </div>
  );
}
