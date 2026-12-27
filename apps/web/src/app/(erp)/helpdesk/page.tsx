'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ChevronRight } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { OdooChatterButton } from '@/components/odoo/OdooChatter';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, statusTone } from '@/components/ui/primitives';

interface Ticket { id: string; ticket_no: string; subject: string; customer_name: string; category: string; priority: string; stage: string; sla_deadline: string | null; assignee_name: string | null }
const STAGES = ['NEW', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'SOLVED'] as const;

export default function HelpdeskPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ subject: '', customer_name: '', category: 'TECHNICAL', priority: 'HIGH', assignee_name: 'Zeynep Çelik' });

  const { data: tickets = [] } = useQuery({ queryKey: ['hlp-tickets'], queryFn: () => apiFetch<Ticket[]>('/helpdesk/tickets') });

  const addTicket = useMutation({
    mutationFn: () => apiFetch('/helpdesk/tickets', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hlp-tickets'] }); setModal(false); showToast('Destek talebi açıldı, SLA başlatıldı.'); },
  });

  const move = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      apiFetch(`/helpdesk/tickets/${id}/stage`, { method: 'PATCH', body: JSON.stringify({ stage }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hlp-tickets'] }); showToast('Talep aşaması güncellendi.'); },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Yardım Masası & SLA (Odoo Helpdesk)"
        subtitle="Müşteri destek talepleri, otomatik SLA termin hesaplama (Acil: 4s, Yüksek: 12s) ve Kanban çözüm akışı."
        actions={
          <>
            <OdooChatterButton entityType="helpdesk_ticket" />
            <Button onClick={() => setModal(true)}><Plus className="w-3.5 h-3.5" /> Yeni Talep</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {STAGES.map((stage, idx) => {
          const col = tickets.filter((t) => t.stage === stage);
          return (
            <div key={stage} className="rounded-2xl bg-slate-100/70 dark:bg-[#0e140f] border border-slate-200/70 dark:border-[#1f2b22] p-3 space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <Badge tone={statusTone(stage)}>{stage}</Badge>
                <span className="text-[11px] font-mono font-bold text-slate-500">{col.length}</span>
              </div>
              {col.map((t) => (
                <Card key={t.id} className="p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold text-[#1b4327] dark:text-[#a3e635]">{t.ticket_no}</span>
                    <Badge tone={t.priority === 'URGENT' ? 'red' : t.priority === 'HIGH' ? 'amber' : 'neutral'}>{t.priority}</Badge>
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">{t.subject}</div>
                  <div className="text-[11px] text-slate-500">{t.customer_name}</div>
                  <div className="text-[10px] text-slate-400">SLA: {formatDate(t.sla_deadline, locale)}</div>
                  {idx < STAGES.length - 1 && (
                    <button
                      onClick={() => move.mutate({ id: t.id, stage: STAGES[idx + 1] })}
                      className="w-full py-1 rounded-lg bg-slate-100 dark:bg-[#1a241d] hover:bg-[#1b4327] hover:text-white text-[10px] font-bold flex items-center justify-center gap-1 transition"
                    >
                      {STAGES[idx + 1]} <ChevronRight className="w-3 h-3" />
                    </button>
                  )}
                </Card>
              ))}
            </div>
          );
        })}
      </div>

      <Modal open={modal} title="Yeni Destek Talebi" onClose={() => setModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addTicket.mutate(); }} className="space-y-3">
          <Input required placeholder="Konu" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          <Input required placeholder="Müşteri" value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="TECHNICAL">TECHNICAL</option>
              <option value="QUALITY">QUALITY</option>
              <option value="BILLING">BILLING</option>
            </Select>
            <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option value="URGENT">URGENT (4s SLA)</option>
              <option value="HIGH">HIGH (12s SLA)</option>
              <option value="MEDIUM">MEDIUM (24s SLA)</option>
            </Select>
          </div>
          <Button type="submit" className="w-full">Talep Aç</Button>
        </form>
      </Modal>
    </div>
  );
}
