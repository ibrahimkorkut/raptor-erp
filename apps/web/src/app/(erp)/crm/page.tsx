'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ChevronRight } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { OdooChatterButton } from '@/components/odoo/OdooChatter';
import { Badge, Button, Card, Input, Modal, PageHeader, Tabs, statusTone } from '@/components/ui/primitives';

interface Opp { id: string; title: string; party_name: string; stage: string; expected_value: string; currency: string; probability: number }
interface Lead { id: string; name: string; company_name: string | null; email: string | null; source: string; segment: string; status: string }
interface Activity { id: string; activity_type: string; subject: string }

const STAGES = ['NEW', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'WON'] as const;

export default function CrmPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('pipeline');
  const [oppModal, setOppModal] = useState(false);
  const [leadModal, setLeadModal] = useState(false);
  const [oppForm, setOppForm] = useState({ title: '', party_name: '', expected_value: '450000', currency: 'TRY' });
  const [leadForm, setLeadForm] = useState({ name: '', company_name: '', email: '' });

  const { data: opps = [] } = useQuery({ queryKey: ['crm-opps'], queryFn: () => apiFetch<Opp[]>('/crm/opportunities') });
  const { data: leads = [] } = useQuery({ queryKey: ['crm-leads'], queryFn: () => apiFetch<Lead[]>('/crm/leads') });
  const { data: acts = [] } = useQuery({ queryKey: ['crm-acts'], queryFn: () => apiFetch<Activity[]>('/crm/activities') });
  const { data: fx = [] } = useQuery({ queryKey: ['int-fx'], queryFn: () => apiFetch<{ base_currency: string; rate: string }[]>('/integrations/fx') });

  const rateToTry = (cur: string) => {
    if (cur === 'TRY') return 1;
    const found = fx.find((r) => r.base_currency === cur);
    if (found) return Number(found.rate);
    return cur === 'EUR' ? 41.89 : cur === 'USD' ? 38.45 : 1;
  };

  const moveStage = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      apiFetch(`/crm/opportunities/${id}/stage`, { method: 'PATCH', body: JSON.stringify({ stage }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['crm-opps'] }); showToast('Fırsat aşaması güncellendi.'); },
  });

  const addOpp = useMutation({
    mutationFn: () => apiFetch('/crm/opportunities', {
      method: 'POST',
      body: JSON.stringify({ ...oppForm, expected_value: Number(oppForm.expected_value) }),
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['crm-opps'] }); setOppModal(false); showToast('Fırsat eklendi.'); },
  });

  const addLead = useMutation({
    mutationFn: () => apiFetch('/crm/leads', { method: 'POST', body: JSON.stringify(leadForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['crm-leads'] }); setLeadModal(false); showToast('Müşteri adayı eklendi.'); },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="CRM & Satış Hunisi"
        subtitle="Bursa OSB B2B fırsatları, Kanban pipeline yönetimi, adaylar ve görüşme takibi."
        actions={
          <>
            <OdooChatterButton entityType="crm_opportunity" />
            <Button variant="secondary" onClick={() => setLeadModal(true)}><Plus className="w-3.5 h-3.5" /> Aday Ekle</Button>
            <Button onClick={() => setOppModal(true)}><Plus className="w-3.5 h-3.5" /> Yeni Fırsat</Button>
          </>
        }
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'pipeline', label: `Kanban Pipeline (${opps.length})` },
        { key: 'leads', label: `Potansiyel Müşteriler (${leads.length})` },
        { key: 'activities', label: `Görev & Aktiviteler (${acts.length})` },
      ]} />

      {tab === 'pipeline' && (
        <div className="grid grid-cols-1 md:flex md:overflow-x-auto md:pb-2 xl:grid xl:grid-cols-5 xl:overflow-visible gap-3">
          {STAGES.map((stage, idx) => {
            const col = opps.filter((o) => o.stage === stage);
            const sum = col.reduce((s, o) => s + Number(o.expected_value) * rateToTry(o.currency), 0);
            return (
              <div key={stage} className="rounded-2xl bg-slate-100/70 dark:bg-[#0e140f] border border-slate-200/70 dark:border-[#1f2b22] p-3 space-y-2.5 md:min-w-[240px] md:flex-1 xl:min-w-0">
                <div className="flex items-center justify-between px-1">
                  <Badge tone={statusTone(stage)}>{stage}</Badge>
                  <span className="text-[11px] font-mono font-bold text-slate-500">{col.length}</span>
                </div>
                <div className="text-[11px] font-mono text-slate-500 px-1">{formatMoney(sum, 'TRY', locale)}</div>
                <div className="space-y-2">
                  {col.map((o) => (
                    <Card key={o.id} className="p-3 space-y-2">
                      <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">{o.title}</div>
                      <div className="text-[11px] text-slate-500">{o.party_name}</div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="font-mono text-xs font-bold text-[#1b4327] dark:text-[#a3e635]">
                          {formatMoney(o.expected_value, o.currency, locale)}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">%{o.probability}</span>
                      </div>
                      {idx < STAGES.length - 1 && (
                        <button
                          onClick={() => moveStage.mutate({ id: o.id, stage: STAGES[idx + 1] })}
                          className="w-full flex items-center justify-center gap-1 text-[10px] font-bold py-1 rounded-lg bg-slate-100 dark:bg-[#1a241d] hover:bg-[#1b4327] hover:text-white transition"
                        >
                          {STAGES[idx + 1]} <ChevronRight className="w-3 h-3" />
                        </button>
                      )}
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'leads' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">İsim</th>
                <th className="p-3.5">Şirket</th>
                <th className="p-3.5">E-Posta</th>
                <th className="p-3.5">Kaynak</th>
                <th className="p-3.5">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {leads.map((l) => (
                <tr key={l.id}>
                  <td className="p-3.5 font-semibold">{l.name}</td>
                  <td className="p-3.5">{l.company_name || '—'}</td>
                  <td className="p-3.5 text-slate-500">{l.email || '—'}</td>
                  <td className="p-3.5"><Badge tone="neutral">{l.source}</Badge></td>
                  <td className="p-3.5"><Badge tone={statusTone(l.status)}>{l.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'activities' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {acts.map((a) => (
            <Card key={a.id} className="p-4 space-y-2">
              <Badge tone="blue">{a.activity_type}</Badge>
              <div className="text-xs font-semibold text-slate-900 dark:text-white">{a.subject}</div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={oppModal} title="Yeni Satış Fırsatı" onClose={() => setOppModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addOpp.mutate(); }} className="space-y-3">
          <Input required placeholder="Fırsat Başlığı" value={oppForm.title} onChange={(e) => setOppForm({ ...oppForm, title: e.target.value })} />
          <Input required placeholder="Firma Adı" value={oppForm.party_name} onChange={(e) => setOppForm({ ...oppForm, party_name: e.target.value })} />
          <Input type="number" required placeholder="Tahmini Tutar" value={oppForm.expected_value} onChange={(e) => setOppForm({ ...oppForm, expected_value: e.target.value })} />
          <Button type="submit" className="w-full">Kaydet</Button>
        </form>
      </Modal>

      <Modal open={leadModal} title="Yeni Müşteri Adayı" onClose={() => setLeadModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addLead.mutate(); }} className="space-y-3">
          <Input required placeholder="Ad Soyad" value={leadForm.name} onChange={(e) => setLeadForm({ ...leadForm, name: e.target.value })} />
          <Input placeholder="Firma" value={leadForm.company_name} onChange={(e) => setLeadForm({ ...leadForm, company_name: e.target.value })} />
          <Input type="email" placeholder="E-Posta" value={leadForm.email} onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })} />
          <Button type="submit" className="w-full">Kaydet</Button>
        </form>
      </Modal>
    </div>
  );
}
