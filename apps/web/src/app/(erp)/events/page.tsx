'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Calendar, GraduationCap, MapPin, Plus, UserPlus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs } from '@/components/ui/primitives';

interface CorpEvent { id: string; title: string; location: string; event_date: string; capacity: number; registered_count: number; category: string; status: string }
interface Course { id: string; title: string; category: string; instructor: string; duration_min: number; enrolled_count: number; completion_pct: number; certified_count: number }

export default function EventsPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('events');
  const [evModal, setEvModal] = useState(false);
  const [crsModal, setCrsModal] = useState(false);
  const [evForm, setEvForm] = useState({ title: '', location: 'TÜYAP Bursa', event_date: new Date().toISOString().slice(0, 10), capacity: '150', category: 'TRADE_FAIR' });
  const [crsForm, setCrsForm] = useState({ title: '', category: 'QUALITY', instructor: '', duration_min: '90' });

  const { data: events = [] } = useQuery({ queryKey: ['evt-list'], queryFn: () => apiFetch<CorpEvent[]>('/events/list') });
  const { data: courses = [] } = useQuery({ queryKey: ['evt-courses'], queryFn: () => apiFetch<Course[]>('/events/courses') });

  const addEv = useMutation({
    mutationFn: () => apiFetch('/events/list', { method: 'POST', body: JSON.stringify({ ...evForm, capacity: Number(evForm.capacity) }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['evt-list'] }); setEvModal(false); showToast('Etkinlik oluşturuldu.'); },
  });
  const regEv = useMutation({
    mutationFn: (id: string) => apiFetch(`/events/${id}/register`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['evt-list'] }); showToast('Katılımcı kaydı eklendi (+1).'); },
  });
  const addCrs = useMutation({
    mutationFn: () => apiFetch('/events/courses', { method: 'POST', body: JSON.stringify({ ...crsForm, duration_min: Number(crsForm.duration_min) }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['evt-courses'] }); setCrsModal(false); showToast('Eğitim kursu eklendi.'); },
  });
  const stepCrs = useMutation({
    mutationFn: ({ id, pct }: { id: string; pct: number }) => apiFetch(`/events/courses/${id}/progress`, { method: 'PATCH', body: JSON.stringify({ completion_pct: pct }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['evt-courses'] }); showToast('Kurs ilerlemesi güncellendi.'); },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Etkinlik & eLearning Akademi"
        subtitle="Odoo event & website_slides: Bursa fuar/zirve katılımcı yönetimi ve personel sertifikalı eğitim platformu."
        actions={
          <Button onClick={() => (tab === 'events' ? setEvModal(true) : setCrsModal(true))}>
            <Plus className="w-3.5 h-3.5" /> {tab === 'events' ? 'Yeni Etkinlik' : 'Yeni Kurs'}
          </Button>
        }
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'events', label: `Fuar & Etkinlikler (${events.length})` },
        { key: 'courses', label: `eLearning Akademi (${courses.length})` },
      ]} />

      {tab === 'events' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {events.map((ev) => {
            const pct = Math.min(100, Math.round((ev.registered_count / Math.max(1, ev.capacity)) * 100));
            return (
              <Card key={ev.id} className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="blue">{ev.category}</Badge>
                  <Badge tone="lime">{ev.status}</Badge>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">{ev.title}</div>
                <div className="flex items-center gap-3 flex-wrap text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {ev.location}</span>
                  <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {formatDate(ev.event_date, locale)}</span>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Kontenjan Doluluk</span>
                    <span className="font-mono font-bold">{ev.registered_count} / {ev.capacity} (%{pct})</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-[#1f2b22] overflow-hidden">
                    <div className="h-full bg-[#1b4327] dark:bg-[#a3e635]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <Button size="sm" onClick={() => regEv.mutate(ev.id)} disabled={ev.registered_count >= ev.capacity}>
                  <UserPlus className="w-3.5 h-3.5" /> +1 Kayıt Ekle
                </Button>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {courses.map((c) => (
            <Card key={c.id} className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1b4327] dark:text-[#a3e635]">
                  <GraduationCap className="w-4 h-4" /> {c.category}
                </span>
                {c.completion_pct >= 100 ? (
                  <Badge tone="green"><Award className="w-3 h-3 mr-1" /> SERTİFİKALI</Badge>
                ) : (
                  <Badge tone="amber">%{c.completion_pct}</Badge>
                )}
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">{c.title}</div>
              <div className="text-xs text-slate-500">Eğitmen: {c.instructor} · {c.duration_min} dk · {c.enrolled_count} katılımcı · {c.certified_count} sertifika</div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-[#1f2b22] overflow-hidden">
                <div className="h-full bg-[#22c55e] transition-all" style={{ width: `${c.completion_pct}%` }} />
              </div>
              {c.completion_pct < 100 && (
                <Button size="sm" variant="secondary" onClick={() => stepCrs.mutate({ id: c.id, pct: Math.min(100, c.completion_pct + 25) })}>
                  +%25 İlerlet
                </Button>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal open={evModal} title="Yeni Etkinlik / Fuar" onClose={() => setEvModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addEv.mutate(); }} className="space-y-3">
          <Input required placeholder="Etkinlik adı" value={evForm.title} onChange={(e) => setEvForm({ ...evForm, title: e.target.value })} />
          <Input required placeholder="Konum" value={evForm.location} onChange={(e) => setEvForm({ ...evForm, location: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input type="date" required value={evForm.event_date} onChange={(e) => setEvForm({ ...evForm, event_date: e.target.value })} />
            <Input type="number" required placeholder="Kapasite" value={evForm.capacity} onChange={(e) => setEvForm({ ...evForm, capacity: e.target.value })} />
          </div>
          <Select value={evForm.category} onChange={(e) => setEvForm({ ...evForm, category: e.target.value })}>
            <option value="TRADE_FAIR">TRADE_FAIR</option>
            <option value="SUMMIT">SUMMIT</option>
            <option value="WORKSHOP">WORKSHOP</option>
          </Select>
          <Button type="submit" className="w-full">Kaydet</Button>
        </form>
      </Modal>

      <Modal open={crsModal} title="Yeni eLearning Kursu" onClose={() => setCrsModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addCrs.mutate(); }} className="space-y-3">
          <Input required placeholder="Kurs başlığı" value={crsForm.title} onChange={(e) => setCrsForm({ ...crsForm, title: e.target.value })} />
          <Input required placeholder="Eğitmen" value={crsForm.instructor} onChange={(e) => setCrsForm({ ...crsForm, instructor: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Select value={crsForm.category} onChange={(e) => setCrsForm({ ...crsForm, category: e.target.value })}>
              <option value="QUALITY">QUALITY</option>
              <option value="OPERATIONS">OPERATIONS</option>
              <option value="SAFETY">SAFETY</option>
            </Select>
            <Input type="number" required placeholder="Süre (dk)" value={crsForm.duration_min} onChange={(e) => setCrsForm({ ...crsForm, duration_min: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Kursu Ekle</Button>
        </form>
      </Modal>
    </div>
  );
}
