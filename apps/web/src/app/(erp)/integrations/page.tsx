'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, KeyRound, Trash2, Radio } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, PageHeader } from '@/components/ui/primitives';

interface FxRate { base_currency: string; quote_currency: string; rate: string; source: string; effective_date: string }
interface DomainEvent { id: string; routing_key: string; transport: string; published_at: string; payload: Record<string, unknown> }
interface ApiKey { id: string; name: string; key_prefix: string; scopes: string[]; revoked_at: string | null; created_at: string }

export default function IntegrationsPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [keyName, setKeyName] = useState('');
  const [newSecret, setNewSecret] = useState('');

  const { data: fx = [] } = useQuery({ queryKey: ['int-fx'], queryFn: () => apiFetch<FxRate[]>('/integrations/fx') });
  const { data: events = [] } = useQuery({ queryKey: ['int-events'], queryFn: () => apiFetch<DomainEvent[]>('/integrations/events') });
  const { data: keys = [] } = useQuery({ queryKey: ['int-keys'], queryFn: () => apiFetch<ApiKey[]>('/integrations/api-keys') });

  const syncFx = useMutation({
    mutationFn: () => apiFetch<{ source: string; updated: number }>('/integrations/fx/sync', { method: 'POST' }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['int-fx'] });
      qc.invalidateQueries({ queryKey: ['int-events'] });
      qc.invalidateQueries({ queryKey: ['dashboard-overview'] });
      showToast(`TCMB kurları güncellendi (${r.source})`);
    },
  });

  const addKey = useMutation({
    mutationFn: () => apiFetch<{ secret_key: string }>('/integrations/api-keys', { method: 'POST', body: JSON.stringify({ name: keyName }) }),
    onSuccess: (r) => {
      setNewSecret(r.secret_key);
      setKeyName('');
      qc.invalidateQueries({ queryKey: ['int-keys'] });
      showToast('API anahtarı oluşturuldu — yalnızca bir kez gösterilir.');
    },
  });

  const revokeKey = useMutation({
    mutationFn: (id: string) => apiFetch(`/integrations/api-keys/${id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['int-keys'] }); showToast('API anahtarı iptal edildi.'); },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Entegrasyonlar & Event Bus"
        subtitle="Canlı TCMB kur servisi, gerçek zamanlı olay akışı (Webhook / Event Bus) ve REST API anahtar yönetimi."
        actions={
          <Button onClick={() => syncFx.mutate()} disabled={syncFx.isPending}>
            <RefreshCw className={`w-3.5 h-3.5 ${syncFx.isPending ? 'animate-spin' : ''}`} /> TCMB Kurlarını Çek
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Döviz Kurları (TCMB XML Feed)</h2>
          <div className="space-y-2">
            {fx.map((r) => (
              <div key={r.base_currency} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-[#0e140f] border border-slate-100 dark:border-[#1f2b22]">
                <div>
                  <div className="font-mono text-xs font-bold">{r.base_currency} / {r.quote_currency}</div>
                  <div className="text-[10px] text-slate-500">{r.source} · {r.effective_date}</div>
                </div>
                <div className="font-mono text-base font-extrabold text-[#1b4327] dark:text-[#a3e635]">{Number(r.rate).toFixed(4)}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Radio className="w-4 h-4 text-[#22c55e]" /> Canlı Olay Akışı (Event Bus)
            </h2>
            <Badge tone="lime">raptor.events</Badge>
          </div>
          <div className="max-h-64 overflow-y-auto space-y-2">
            {events.length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center">Henüz yayınlanmış domain event yok.</div>
            ) : (
              events.map((ev) => (
                <div key={ev.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0e140f] border border-slate-100 dark:border-[#1f2b22] text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#1b4327] dark:text-[#a3e635]">{ev.routing_key}</span>
                    <Badge tone="neutral">{ev.transport}</Badge>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">{formatDate(ev.published_at, locale)}</div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Tenant API Anahtarları
          </h2>
          <form onSubmit={(e) => { e.preventDefault(); if (keyName.trim()) addKey.mutate(); }} className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
            <Input placeholder="Anahtar adı (örn. WMS Mobil)" value={keyName} onChange={(e) => setKeyName(e.target.value)} className="w-full sm:w-56" />
            <Button type="submit" className="shrink-0">Oluştur</Button>
          </form>
        </div>

        {newSecret && (
          <div className="p-3 rounded-xl bg-[#111612] text-[#a3e635] font-mono text-xs break-all border border-[#2c4a2e]">
            Yeni API Secret (hemen kopyalayın): {newSecret}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22]">
                <th className="py-2 pr-3">Ad</th>
                <th className="py-2 pr-3">Prefix</th>
                <th className="py-2 pr-3">Durum</th>
                <th className="py-2 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {keys.map((k) => (
                <tr key={k.id}>
                  <td className="py-2.5 pr-3 font-semibold">{k.name}</td>
                  <td className="py-2.5 pr-3 font-mono text-slate-500 whitespace-nowrap">{k.key_prefix}…</td>
                  <td className="py-2.5 pr-3">{k.revoked_at ? <Badge tone="red">REVOKED</Badge> : <Badge tone="green">ACTIVE</Badge>}</td>
                  <td className="py-2.5 text-right whitespace-nowrap">
                    {!k.revoked_at && (
                      <Button size="sm" variant="ghost" onClick={() => revokeKey.mutate(k.id)}><Trash2 className="w-3 h-3" /> İptal</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
