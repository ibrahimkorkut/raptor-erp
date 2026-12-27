'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PlugZap, Webhook, RefreshCw, Activity, ShieldCheck, Send } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, PageHeader, Tabs } from '@/components/ui/primitives';

interface CatalogItem { category: string; provider_code: string; display_name: string; auth_type: string; }
interface ConnIntegration { id: string; category: string; provider_code: string; display_name: string; auth_type: string; secret_last4: string | null; status: string; health_status: string; last_checked_at: string | null; }
interface ConnWebhook { id: string; name: string; target_url: string; events: string[]; enabled: boolean; }
interface DeliveryLog { id: string; webhook_id: string; event_name: string; status_code: number; status: string; attempts: number; response_excerpt: string | null; delivered_at: string; }

export default function ConnectPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('catalog');
  const [whForm, setWhForm] = useState({ name: '', target_url: 'https://hooks.example.com/erp', signing_secret: '' });

  const { data: catalog = [] } = useQuery({ queryKey: ['cn-catalog'], queryFn: () => apiFetch<CatalogItem[]>('/connect/catalog') });
  const { data: integrations = [] } = useQuery({ queryKey: ['cn-ints'], queryFn: () => apiFetch<ConnIntegration[]>('/connect/integrations') });
  const { data: webhooks = [] } = useQuery({ queryKey: ['cn-whs'], queryFn: () => apiFetch<ConnWebhook[]>('/connect/webhooks') });
  const { data: deliveries = [] } = useQuery({ queryKey: ['cn-dels'], queryFn: () => apiFetch<DeliveryLog[]>('/connect/deliveries') });

  const healthProbe = useMutation({
    mutationFn: (id: string) => apiFetch(`/connect/integrations/${id}/health`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['cn-ints'] }); showToast('Sağlık kontrolü başarılı.'); },
  });
  const createWh = useMutation({
    mutationFn: () => apiFetch('/connect/webhooks', { method: 'POST', body: JSON.stringify(whForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['cn-whs'] }); setWhForm({ name: '', target_url: 'https://hooks.example.com/erp', signing_secret: '' }); showToast('Webhook kaydedildi.'); },
    onError: (e: Error) => showToast(e.message, 'err'),
  });
  const testWh = useMutation({
    mutationFn: (id: string) => apiFetch(`/connect/webhooks/${id}/test`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['cn-dels'] }); showToast('İmzalı test webhook gönderildi.'); },
  });
  const retryDel = useMutation({
    mutationFn: (id: string) => apiFetch(`/connect/deliveries/${id}/retry`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['cn-dels'] }); showToast('Teslimat yeniden denendi.'); },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="RAPTOR Connect — Merkezi Entegrasyon Platformu"
        subtitle="e-Fatura, Açık Bankacılık, Kargo, Pazaryeri, Ödeme, E-Posta ve WhatsApp Business bağlantıları ile HMAC-SHA256 webhook yönetimi."
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'catalog', label: `Katalog (${catalog.length})` },
        { key: 'active', label: `Aktif Bağlantılar (${integrations.length})` },
        { key: 'webhooks', label: `Webhook & Teslimatlar (${webhooks.length})` },
      ]} />

      {tab === 'catalog' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {catalog.map((c) => (
            <Card key={c.provider_code} className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <PlugZap className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" />
                <Badge tone="blue">{c.auth_type}</Badge>
              </div>
              <div className="font-bold text-sm">{c.display_name}</div>
              <div className="text-[11px] font-mono text-slate-500">{c.category} · {c.provider_code}</div>
            </Card>
          ))}
        </div>
      )}

      {tab === 'active' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {integrations.map((i) => (
            <Card key={i.id} className="p-4 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-sm flex items-center gap-2">{i.display_name} <Badge tone="green">{i.health_status}</Badge></div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">{i.provider_code} · Anahtar: ••••{i.secret_last4 || '----'}</div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => healthProbe.mutate(i.id)}>
                <Activity className="w-3.5 h-3.5" /> Test Et
              </Button>
            </Card>
          ))}
        </div>
      )}

      {tab === 'webhooks' && (
        <div className="space-y-4">
          <Card className="p-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
            <Input placeholder="Webhook adı" value={whForm.name} onChange={(e) => setWhForm((f) => ({ ...f, name: e.target.value }))} />
            <Input placeholder="https://..." value={whForm.target_url} onChange={(e) => setWhForm((f) => ({ ...f, target_url: e.target.value }))} />
            <Input type="password" placeholder="HMAC gizli anahtar (min 8)" value={whForm.signing_secret} onChange={(e) => setWhForm((f) => ({ ...f, signing_secret: e.target.value }))} />
            <Button onClick={() => createWh.mutate()} disabled={!whForm.name || whForm.signing_secret.length < 8}>
              <Webhook className="w-3.5 h-3.5" /> Webhook Ekle
            </Button>
          </Card>

          <Card className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-xs">
              <thead className="bg-slate-50 dark:bg-[#131a15] text-slate-500"><tr><th className="p-3 text-left">Ad</th><th className="p-3 text-left">Hedef URL</th><th className="p-3 text-left">Durum</th><th className="p-3 text-right">Test</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1f2b22]">
                {webhooks.map((w) => (
                  <tr key={w.id}>
                    <td className="p-3 font-bold">{w.name}</td>
                    <td className="p-3 font-mono text-[11px]">{w.target_url}</td>
                    <td className="p-3"><Badge tone="green"><ShieldCheck className="w-3 h-3 inline mr-1" />HMAC</Badge></td>
                    <td className="p-3 text-right"><Button size="sm" variant="secondary" onClick={() => testWh.mutate(w.id)}><Send className="w-3 h-3" /> Test Gönder</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Card className="overflow-x-auto">
            <div className="p-3 border-b border-slate-100 dark:border-[#1f2b22] text-xs font-bold">Teslimat Günlüğü</div>
            <table className="w-full min-w-[620px] text-xs">
              <thead className="text-slate-500"><tr><th className="p-3 text-left">Tarih</th><th className="p-3 text-left">Olay</th><th className="p-3 text-left">Durum</th><th className="p-3 text-left">Deneme</th><th className="p-3 text-right">İşlem</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1f2b22]">
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="p-3 text-slate-500">{formatDate(d.delivered_at, locale)}</td>
                    <td className="p-3 font-mono">{d.event_name}</td>
                    <td className="p-3"><Badge tone="green">{d.status} ({d.status_code})</Badge></td>
                    <td className="p-3 font-mono">#{d.attempts}</td>
                    <td className="p-3 text-right"><Button size="sm" variant="secondary" onClick={() => retryDel.mutate(d.id)}><RefreshCw className="w-3 h-3" /> Retry</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  );
}
