'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, Clock, MapPin, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, statusTone } from '@/components/ui/primitives';

interface CalEvent {
  id: string;
  title: string;
  event_type: string;
  event_date: string;
  start_time: string;
  end_time: string;
  location: string | null;
  attendees: string | null;
  notes: string | null;
  status: string;
}

const WEEKDAYS = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];

export default function CalendarPage() {
  const qc = useQueryClient();
  const { showToast } = useRaptor();
  const [modal, setModal] = useState(false);
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [form, setForm] = useState({
    title: '',
    event_type: 'MEETING',
    event_date: now.toISOString().slice(0, 10),
    start_time: '10:00',
    end_time: '11:00',
    location: 'BOSB Ana Fabrika',
    attendees: '',
  });

  const { data: events = [] } = useQuery({
    queryKey: ['cal-events'],
    queryFn: () => apiFetch<CalEvent[]>('/calendar/events'),
  });

  const addEv = useMutation({
    mutationFn: () => apiFetch('/calendar/events', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cal-events'] });
      setModal(false);
      setForm({ ...form, title: '', attendees: '' });
      showToast('Etkinlik takvime eklendi.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const markDone = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/calendar/events/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'DONE' }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cal-events'] });
      showToast('Etkinlik tamamlandı olarak işaretlendi.');
    },
  });

  const delEv = useMutation({
    mutationFn: (id: string) => apiFetch(`/calendar/events/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cal-events'] });
      showToast('Etkinlik silindi.');
    },
  });

  const cells = useMemo(() => {
    const first = new Date(year, month, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const list: { day: number | null; iso?: string }[] = [];
    for (let i = 0; i < startOffset; i++) list.push({ day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      list.push({ day: d, iso });
    }
    return list;
  }, [year, month]);

  const monthLabel = new Date(year, month, 1).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  const shiftMonth = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Kurumsal Takvim & Ajanda (calendar)"
        subtitle="Odoo Calendar: Toplantılar, BOSB fabrika ziyaretleri, IATF iç tetkikleri ve beyanname terminleri."
        actions={
          <Button onClick={() => setModal(true)}>
            <Plus className="w-3.5 h-3.5" /> Etkinlik Planla
          </Button>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Monthly Grid */}
        <Card className="xl:col-span-7 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold capitalize flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> {monthLabel}
            </h2>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="secondary" onClick={() => shiftMonth(-1)}>←</Button>
              <Button size="sm" variant="secondary" onClick={() => { setYear(now.getFullYear()); setMonth(now.getMonth()); }}>Bugün</Button>
              <Button size="sm" variant="secondary" onClick={() => shiftMonth(1)}>→</Button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400">
            {WEEKDAYS.map((w) => <div key={w} className="py-1">{w}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((c, idx) => {
              const dayEvents = c.iso ? events.filter((e) => e.event_date === c.iso) : [];
              const isToday = c.iso === now.toISOString().slice(0, 10);
              return (
                <div
                  key={idx}
                  className={`min-h-[44px] sm:min-h-[68px] p-1 sm:p-1.5 rounded-xl border text-[11px] flex flex-col gap-0.5 ${
                    c.day
                      ? isToday
                        ? 'bg-[#1b2f1e]/10 dark:bg-[#1b2f1e] border-[#1b4327] dark:border-[#a3e635]'
                        : 'bg-slate-50/70 dark:bg-[#0e140f] border-slate-100 dark:border-[#1f2b22]'
                      : 'border-transparent'
                  }`}
                >
                  {c.day && <span className={`font-mono font-bold text-[10px] ${isToday ? 'text-[#1b4327] dark:text-[#a3e635]' : 'text-slate-600 dark:text-slate-400'}`}>{c.day}</span>}
                  {dayEvents.slice(0, 2).map((ev) => (
                    <div
                      key={ev.id}
                      title={ev.title}
                      className="h-1.5 sm:h-auto rounded-full sm:rounded px-0 sm:px-1 py-0 sm:py-0.5 bg-[#1b4327] dark:bg-[#a3e635] text-white dark:text-[#0f1710] text-[9px] font-semibold truncate"
                    >
                      <span className="hidden sm:inline">{ev.title}</span>
                    </div>
                  ))}
                  {dayEvents.length > 2 && <span className="hidden sm:inline text-[9px] text-slate-400">+{dayEvents.length - 2}</span>}
                </div>
              );
            })}
          </div>
        </Card>

        {/* Agenda List */}
        <Card className="xl:col-span-5 p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold">Yaklaşan Ajanda ({events.length})</h2>
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto">
            {events.map((ev) => (
              <div key={ev.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0e140f] border border-slate-100 dark:border-[#1f2b22] space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{ev.title}</div>
                    <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500 mt-0.5">
                      <span className="font-mono inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {ev.event_date} · {ev.start_time}-{ev.end_time}</span>
                      {ev.location && <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" /> {ev.location}</span>}
                    </div>
                  </div>
                  <Badge tone={statusTone(ev.status)}>{ev.status}</Badge>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <Badge tone={ev.event_type === 'AUDIT' ? 'amber' : ev.event_type === 'DEADLINE' ? 'red' : 'blue'}>{ev.event_type}</Badge>
                  <div className="flex items-center gap-1">
                    {ev.status === 'SCHEDULED' && (
                      <Button size="sm" variant="secondary" onClick={() => markDone.mutate(ev.id)}>
                        <CheckCircle2 className="w-3 h-3" /> Bitti
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => delEv.mutate(ev.id)} aria-label="Sil">
                      <Trash2 className="w-3 h-3 text-red-500" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Modal open={modal} title="Yeni Takvim Etkinliği" onClose={() => setModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addEv.mutate(); }} className="space-y-3">
          <Input required placeholder="Etkinlik başlığı" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Select value={form.event_type} onChange={(e) => setForm({ ...form, event_type: e.target.value })}>
              <option value="MEETING">MEETING (Toplantı)</option>
              <option value="FACTORY_VISIT">FACTORY_VISIT (Ziyaret)</option>
              <option value="AUDIT">AUDIT (Tetkik)</option>
              <option value="DEADLINE">DEADLINE (Termin)</option>
            </Select>
            <Input type="date" required value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
            <Input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} />
          </div>
          <Input placeholder="Konum" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
          <Input placeholder="Katılımcılar" value={form.attendees} onChange={(e) => setForm({ ...form, attendees: e.target.value })} />
          <Button type="submit" className="w-full">Kaydet</Button>
        </form>
      </Modal>
    </div>
  );
}
