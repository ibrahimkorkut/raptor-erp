'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Hash, MessageSquare, Plus, Send, Headphones } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Select } from '@/components/ui/primitives';

interface Channel {
  id: string;
  name: string;
  channel_type: string;
  description: string | null;
}

interface DiscussMsg {
  id: string;
  channel_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

export default function DiscussPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [selectedId, setSelectedId] = useState('');
  const [text, setText] = useState('');
  const [chModal, setChModal] = useState(false);
  const [chForm, setChForm] = useState({ name: '', channel_type: 'CHANNEL', description: '' });

  const { data: channels = [] } = useQuery({
    queryKey: ['disc-channels'],
    queryFn: () => apiFetch<Channel[]>('/discuss/channels'),
  });

  useEffect(() => {
    if (!selectedId && channels.length > 0) {
      setSelectedId(channels[0].id);
    }
  }, [channels, selectedId]);

  const activeChannel = channels.find((c) => c.id === selectedId) || channels[0];

  const { data: messages = [] } = useQuery({
    queryKey: ['disc-msgs', activeChannel?.id],
    queryFn: () => apiFetch<DiscussMsg[]>(`/discuss/channels/${activeChannel!.id}/messages`),
    enabled: !!activeChannel?.id,
  });

  const sendMsg = useMutation({
    mutationFn: () =>
      apiFetch(`/discuss/channels/${activeChannel!.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: text }),
      }),
    onSuccess: () => {
      setText('');
      qc.invalidateQueries({ queryKey: ['disc-msgs', activeChannel?.id] });
      showToast('Mesaj gönderildi.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const addChannel = useMutation({
    mutationFn: () => apiFetch<Channel>('/discuss/channels', { method: 'POST', body: JSON.stringify(chForm) }),
    onSuccess: (ch) => {
      qc.invalidateQueries({ queryKey: ['disc-channels'] });
      setSelectedId(ch.id);
      setChModal(false);
      setChForm({ name: '', channel_type: 'CHANNEL', description: '' });
      showToast(`#${ch.name} kanalı oluşturuldu.`);
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Discuss & Canlı Destek (mail / im_livechat)"
        subtitle="Odoo Discuss tarzı ekip kanalları, anlık mesajlaşma ve müşteri portalı canlı sohbet merkezi."
        actions={
          <Button onClick={() => setChModal(true)}>
            <Plus className="w-3.5 h-3.5" /> Yeni Kanal
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Channels List */}
        <Card className="lg:col-span-4 xl:col-span-3 p-3 sm:p-4 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
            Kanallar ({channels.length})
          </div>
          <div className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {channels.map((ch) => {
              const active = activeChannel?.id === ch.id;
              const Icon = ch.channel_type === 'LIVECHAT' ? Headphones : Hash;
              return (
                <button
                  key={ch.id}
                  onClick={() => setSelectedId(ch.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-left text-xs font-semibold transition whitespace-nowrap lg:whitespace-normal shrink-0 lg:w-full ${
                    active
                      ? 'bg-[#1b2f1e] text-[#a3e635] border border-[#2c4d31]'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1a241d] border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{ch.name}</span>
                  {ch.channel_type === 'LIVECHAT' && (
                    <Badge tone="lime">LIVE</Badge>
                  )}
                </button>
              );
            })}
          </div>
        </Card>

        {/* Message Stream */}
        <Card className="lg:col-span-8 xl:col-span-9 flex flex-col min-h-[420px] max-h-[68vh] overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-[#1f2b22] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <MessageSquare className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635] shrink-0" />
                <span className="truncate">#{activeChannel?.name || 'kanal'}</span>
              </div>
              {activeChannel?.description && (
                <div className="text-[11px] text-slate-500 truncate">{activeChannel.description}</div>
              )}
            </div>
            {activeChannel && <Badge tone="neutral">{activeChannel.channel_type}</Badge>}
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
            {messages.length === 0 ? (
              <div className="text-center text-xs text-slate-400 py-10">Bu kanalda henüz mesaj yok. İlk mesajı gönderin.</div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0e140f] border border-slate-100 dark:border-[#1f2b22] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[#1b4327] dark:text-[#a3e635] truncate">{m.author_name}</span>
                    <span className="text-slate-400 whitespace-nowrap shrink-0">{formatDate(m.created_at, locale)}</span>
                  </div>
                  <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed break-words">{m.body}</p>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim() && activeChannel) sendMsg.mutate();
            }}
            className="p-3 sm:p-4 border-t border-slate-100 dark:border-[#1f2b22] flex gap-2"
          >
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`#${activeChannel?.name || 'genel'} kanalına mesaj yazın...`}
              disabled={!activeChannel}
            />
            <Button type="submit" disabled={!text.trim() || !activeChannel || sendMsg.isPending} className="shrink-0">
              <Send className="w-3.5 h-3.5" /> Gönder
            </Button>
          </form>
        </Card>
      </div>

      <Modal open={chModal} title="Yeni Discuss Kanalı" onClose={() => setChModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addChannel.mutate(); }} className="space-y-3">
          <Input required placeholder="kanal-adi (örn. gemlik-lojistik)" value={chForm.name} onChange={(e) => setChForm({ ...chForm, name: e.target.value })} />
          <Select value={chForm.channel_type} onChange={(e) => setChForm({ ...chForm, channel_type: e.target.value })}>
            <option value="CHANNEL">CHANNEL (Ekip Kanalı)</option>
            <option value="LIVECHAT">LIVECHAT (Canlı Destek)</option>
            <option value="DIRECT">DIRECT (Doğrudan)</option>
          </Select>
          <Input placeholder="Açıklama" value={chForm.description} onChange={(e) => setChForm({ ...chForm, description: e.target.value })} />
          <Button type="submit" className="w-full">Kanal Oluştur</Button>
        </form>
      </Modal>
    </div>
  );
}
