'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Send, StickyNote, CalendarClock, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button } from '@/components/ui/primitives';

interface ChatterMsg {
  id: string;
  author_name: string;
  message_type: 'COMMENT' | 'INTERNAL_NOTE' | 'ACTIVITY' | 'SYSTEM';
  body: string;
  created_at: string;
}

export function OdooChatterButton({
  entityType,
  entityId = 'global',
  label = 'Chatter',
}: {
  entityType: string;
  entityId?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <MessageSquare className="w-3.5 h-3.5 text-[#1b4327] dark:text-[#a3e635]" />
        {label}
      </Button>
      {open && <ChatterDrawer entityType={entityType} entityId={entityId} onClose={() => setOpen(false)} />}
    </>
  );
}

function ChatterDrawer({
  entityType,
  entityId,
  onClose,
}: {
  entityType: string;
  entityId: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [kind, setKind] = useState<'COMMENT' | 'INTERNAL_NOTE' | 'ACTIVITY'>('COMMENT');
  const [body, setBody] = useState('');

  const { data: msgs = [] } = useQuery({
    queryKey: ['chatter', entityType, entityId],
    queryFn: () => apiFetch<ChatterMsg[]>(`/chatter/${entityType}/${entityId}`),
  });

  const post = useMutation({
    mutationFn: () =>
      apiFetch(`/chatter/${entityType}/${entityId}`, {
        method: 'POST',
        body: JSON.stringify({ message_type: kind, body }),
      }),
    onSuccess: () => {
      setBody('');
      qc.invalidateQueries({ queryKey: ['chatter', entityType, entityId] });
      showToast('Chatter kaydı eklendi.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-md h-full bg-white dark:bg-[#111612] border-l border-slate-200 dark:border-[#223325] shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 dark:border-[#1c261e] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
              <MessageSquare className="w-4 h-4 text-[#a3e635] shrink-0" />
              Odoo Chatter · <span className="font-mono text-xs text-[#1b4327] dark:text-[#a3e635]">{entityType}</span>
            </h3>
            <p className="text-[11px] text-slate-500">Mesajlar, iç notlar ve aktivite günlüğü</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1c261e] shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Type Switcher */}
        <div className="px-4 sm:px-5 pt-3 flex flex-wrap gap-1.5">
          {([
            ['COMMENT', 'Mesaj', MessageSquare],
            ['INTERNAL_NOTE', 'İç Not', StickyNote],
            ['ACTIVITY', 'Aktivite', CalendarClock],
          ] as const).map(([k, lbl, Icon]) => (
            <button
              key={k}
              onClick={() => setKind(k)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                kind === k
                  ? k === 'INTERNAL_NOTE'
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 text-amber-800 dark:text-amber-300'
                    : 'bg-[#1b2f1e] border-[#2c4a2e] text-[#a3e635]'
                  : 'border-slate-200 dark:border-[#243227] text-slate-500'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {lbl}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim()) post.mutate();
          }}
          className="p-4 sm:p-5 border-b border-slate-100 dark:border-[#1c261e] space-y-2.5"
        >
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            placeholder={
              kind === 'INTERNAL_NOTE'
                ? 'Sadece ekip içi gizli not ekleyin...'
                : kind === 'ACTIVITY'
                  ? 'Takip araması, toplantı veya görev planlayın...'
                  : 'Müşteri/ekip mesajı yazın...'
            }
            className="w-full rounded-xl p-3 text-xs bg-slate-50 dark:bg-[#0e140f] border border-slate-200 dark:border-[#243227] focus:outline-none focus:border-[#1b4327] dark:focus:border-[#a3e635]"
          />
          <Button type="submit" disabled={post.isPending || !body.trim()} className="w-full">
            <Send className="w-3.5 h-3.5" /> Gönder
          </Button>
        </form>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {msgs.length === 0 ? (
            <div className="text-center text-xs text-slate-400 py-8">Henüz chatter kaydı yok.</div>
          ) : (
            msgs.map((m) => (
              <div
                key={m.id}
                className={`p-3 rounded-2xl border text-xs space-y-1.5 ${
                  m.message_type === 'INTERNAL_NOTE'
                    ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/50'
                    : 'bg-slate-50 dark:bg-[#162017] border-slate-200/70 dark:border-[#223325]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{m.author_name}</span>
                  <Badge tone={m.message_type === 'INTERNAL_NOTE' ? 'amber' : m.message_type === 'ACTIVITY' ? 'blue' : 'green'}>
                    {m.message_type}
                  </Badge>
                </div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{m.body}</p>
                <div className="text-[10px] text-slate-400">{formatDate(m.created_at, locale)}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
