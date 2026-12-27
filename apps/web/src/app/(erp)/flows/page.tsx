'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitBranch, Play, Plus, RefreshCw, Zap, CheckCircle2, Clock, ShieldCheck, ArrowRight, Power } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs, statusTone } from '@/components/ui/primitives';

interface FlowNode {
  id: string;
  type: string;
  label: string;
  x?: number;
  y?: number;
  config?: Record<string, any>;
}

interface FlowEdge {
  from: string;
  to: string;
  condition?: string;
}

interface WorkflowDef {
  id: string;
  name: string;
  description: string | null;
  trigger_type: string;
  trigger_event: string | null;
  schedule_cron: string | null;
  nodes: FlowNode[];
  edges: FlowEdge[];
  enabled: boolean;
  version: number;
  is_template: boolean;
  updated_at: string;
}

interface StepRun {
  id: string;
  node_id: string;
  node_type: string;
  node_label: string;
  status: string;
  output_json: Record<string, any>;
}

interface FlowRun {
  id: string;
  workflow_id: string;
  status: string;
  attempts: number;
  started_at: string;
  steps: StepRun[];
}

const NODE_STYLE: Record<string, string> = {
  TRIGGER: 'border-emerald-400 bg-emerald-50/80 dark:bg-emerald-950/40 dark:border-emerald-700',
  CONDITION: 'border-amber-400 bg-amber-50/80 dark:bg-amber-950/40 dark:border-amber-700',
  APPROVAL: 'border-sky-400 bg-sky-50/80 dark:bg-sky-950/40 dark:border-sky-700',
  ACTION: 'border-lime-500 bg-lime-50/70 dark:bg-[#1d2c12] dark:border-[#a3e635]',
  DELAY: 'border-purple-400 bg-purple-50/80 dark:bg-purple-950/40 dark:border-purple-700',
};

export default function FlowsPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('designer');
  const [selectedId, setSelectedId] = useState<string>('');
  const [testAmount, setTestAmount] = useState('125000');
  const [lastRun, setLastRun] = useState<FlowRun | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newForm, setNewForm] = useState({ name: '', trigger_event: 'sales.order.confirmed', conditionField: 'amount', conditionVal: '50000' });

  const { data: workflows = [] } = useQuery({
    queryKey: ['workflows-list'],
    queryFn: () => apiFetch<WorkflowDef[]>('/workflows'),
  });
  const { data: runs = [] } = useQuery({
    queryKey: ['workflows-runs'],
    queryFn: () => apiFetch<FlowRun[]>('/workflows/runs'),
  });

  const active = workflows.find((w) => w.id === selectedId) || workflows[0];

  const toggleWf = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      apiFetch(`/workflows/${id}`, { method: 'PATCH', body: JSON.stringify({ enabled }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workflows-list'] });
      showToast('İş akışı durumu güncellendi.');
    },
  });

  const runWf = useMutation({
    mutationFn: (id: string) =>
      apiFetch<FlowRun>(`/workflows/${id}/run`, {
        method: 'POST',
        body: JSON.stringify({ payload: { amount: Number(testAmount) || 0, ref: `FLOW-${Date.now().toString().slice(-4)}` } }),
      }),
    onSuccess: (res) => {
      setLastRun(res);
      qc.invalidateQueries({ queryKey: ['workflows-runs'] });
      qc.invalidateQueries({ queryKey: ['approvals-requests'] });
      qc.invalidateQueries({ queryKey: ['notifications-feed'] });
      showToast(`İş akışı çalıştırıldı: ${res.status}`);
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const retryRun = useMutation({
    mutationFn: (runId: string) => apiFetch<FlowRun>(`/workflows/runs/${runId}/retry`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workflows-runs'] });
      showToast('Yeniden deneme tamamlandı.');
    },
  });

  const createWf = useMutation({
    mutationFn: () =>
      apiFetch('/workflows', {
        method: 'POST',
        body: JSON.stringify({
          name: newForm.name,
          trigger_type: 'EVENT',
          trigger_event: newForm.trigger_event,
          nodes: [
            { id: 'n1', type: 'TRIGGER', label: newForm.trigger_event, config: { event: newForm.trigger_event } },
            { id: 'n2', type: 'CONDITION', label: `${newForm.conditionField} > ${newForm.conditionVal}?`, config: { field: newForm.conditionField, op: 'gt', value: Number(newForm.conditionVal) || 0 } },
            { id: 'n3', type: 'APPROVAL', label: 'Yönetici Onayı', config: { entity_type: 'PURCHASE_ORDER', levels: 1 } },
            { id: 'n4', type: 'ACTION', label: 'Bildirim Gönder', config: { action: 'NOTIFY', title: newForm.name, body: 'Otomasyon tamamlandı.' } },
          ],
          edges: [
            { from: 'n1', to: 'n2' },
            { from: 'n2', to: 'n3', condition: 'true' },
            { from: 'n3', to: 'n4' },
            { from: 'n2', to: 'n4', condition: 'false' },
          ],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workflows-list'] });
      setNewOpen(false);
      setNewForm({ name: '', trigger_event: 'sales.order.confirmed', conditionField: 'amount', conditionVal: '50000' });
      showToast('Yeni iş akışı şablonu oluşturuldu.');
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="RAPTOR Flow — Görsel İş Akışı Otomasyonu"
        subtitle="Tetikleyici, koşul dallanması, çok kademeli onay, bekleme ve bildirim düğümleriyle dayanıklı otomasyon motoru."
        actions={
          <Button onClick={() => setNewOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Yeni İş Akışı
          </Button>
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        items={[
          { key: 'designer', label: `Akış Tasarımcısı (${workflows.length})` },
          { key: 'runs', label: `Çalışma Geçmişi (${runs.length})` },
        ]}
      />

      {tab === 'designer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-2">
            {workflows.map((w) => (
              <button
                key={w.id}
                onClick={() => setSelectedId(w.id)}
                className={`w-full text-left p-4 rounded-2xl border transition ${
                  active?.id === w.id
                    ? 'bg-[#111612] text-white border-[#a3e635]'
                    : 'bg-white dark:bg-[#131a15] border-slate-200 dark:border-[#1f2b22] hover:border-[#1b4327]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs truncate">{w.name}</span>
                  <Badge tone={w.enabled ? 'green' : 'neutral'}>{w.enabled ? 'AKTİF' : 'PASİF'}</Badge>
                </div>
                <div className="text-[11px] opacity-70 mt-1 line-clamp-2">{w.description || w.trigger_event}</div>
                <div className="text-[10px] font-mono opacity-60 mt-2">
                  {w.trigger_type} · v{w.version} · {w.nodes.length} düğüm
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 space-y-4">
            {active ? (
              <>
                <Card className="p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-[#1f2b22] pb-3">
                    <div>
                      <h2 className="text-sm font-bold flex items-center gap-2">
                        <GitBranch className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> {active.name}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">{active.description}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => toggleWf.mutate({ id: active.id, enabled: !active.enabled })}
                    >
                      <Power className="w-3.5 h-3.5" /> {active.enabled ? 'Pasife Al' : 'Aktifleştir'}
                    </Button>
                  </div>

                  {/* Visual Node Graph Canvas */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0b0f0c] border border-dashed border-slate-300 dark:border-[#243227] overflow-x-auto">
                    <div className="flex flex-wrap items-center gap-3 min-w-[520px]">
                      {active.nodes.map((node, idx) => (
                        <React.Fragment key={node.id}>
                          <div className={`p-3 rounded-2xl border-2 min-w-[165px] max-w-[200px] shadow-sm ${NODE_STYLE[node.type] || NODE_STYLE.ACTION}`}>
                            <div className="flex items-center justify-between gap-1 text-[10px] font-mono font-bold opacity-80">
                              <span>{node.type}</span>
                              {node.type === 'TRIGGER' && <Zap className="w-3 h-3" />}
                              {node.type === 'APPROVAL' && <ShieldCheck className="w-3 h-3" />}
                              {node.type === 'DELAY' && <Clock className="w-3 h-3" />}
                              {node.type === 'ACTION' && <CheckCircle2 className="w-3 h-3" />}
                            </div>
                            <div className="text-xs font-bold text-slate-900 dark:text-white mt-1">{node.label}</div>
                          </div>
                          {idx < active.nodes.length - 1 && (
                            <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-slate-200/70 dark:border-[#1f2b22]">
                      {active.edges.map((e, i) => (
                        <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded bg-white dark:bg-[#131a15] border border-slate-200 dark:border-[#243227]">
                          {e.from} → {e.to} {e.condition ? `[${e.condition.toUpperCase()}]` : ''}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Interactive Simulator / Runner */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2">
                    <Input
                      type="number"
                      value={testAmount}
                      onChange={(e) => setTestAmount(e.target.value)}
                      placeholder="Test tutarı (amount)"
                      className="sm:w-48 font-mono"
                    />
                    <Button onClick={() => runWf.mutate(active.id)} disabled={!active.enabled || runWf.isPending}>
                      <Play className="w-3.5 h-3.5" /> Test Çalıştır (DAG)
                    </Button>
                  </div>
                </Card>

                {lastRun && (
                  <Card className="p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold">Son Çalıştırma Adımları</div>
                      <Badge tone={statusTone(lastRun.status)}>{lastRun.status}</Badge>
                    </div>
                    <div className="space-y-1.5">
                      {lastRun.steps.map((s) => (
                        <div key={s.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0e140f] border border-slate-100 dark:border-[#1f2b22] flex items-center justify-between text-xs">
                          <div>
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#111612] text-[#a3e635] mr-2">{s.node_type}</span>
                            <span className="font-semibold">{s.node_label}</span>
                          </div>
                          <Badge tone={s.status === 'OK' ? 'green' : 'amber'}>{s.status}</Badge>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}
              </>
            ) : (
              <Card className="p-8 text-center text-sm text-slate-500">Henüz tanımlı iş akışı yok.</Card>
            )}
          </div>
        </div>
      )}

      {tab === 'runs' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-xs">
            <thead className="bg-slate-50 dark:bg-[#131a15] text-slate-500 border-b border-slate-200 dark:border-[#1f2b22]">
              <tr>
                <th className="text-left p-3">Tarih</th>
                <th className="text-left p-3">Durum</th>
                <th className="text-left p-3">Deneme</th>
                <th className="text-left p-3">Adımlar</th>
                <th className="text-right p-3">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1f2b22]">
              {runs.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 text-slate-500 whitespace-nowrap">{formatDate(r.started_at, locale)}</td>
                  <td className="p-3"><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                  <td className="p-3 font-mono">#{r.attempts}</td>
                  <td className="p-3">{r.steps.length} adım</td>
                  <td className="p-3 text-right">
                    <Button size="sm" variant="secondary" onClick={() => retryRun.mutate(r.id)}>
                      <RefreshCw className="w-3 h-3" /> Yeniden Çalıştır
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Yeni RAPTOR Flow Akışı">
        <div className="space-y-3">
          <Input placeholder="Akış adı" value={newForm.name} onChange={(e) => setNewForm((f) => ({ ...f, name: e.target.value }))} />
          <Select value={newForm.trigger_event} onChange={(e) => setNewForm((f) => ({ ...f, trigger_event: e.target.value }))}>
            <option value="purchasing.order.created">purchasing.order.created</option>
            <option value="sales.order.confirmed">sales.order.confirmed</option>
            <option value="inventory.stock.low">inventory.stock.low</option>
            <option value="quality.check.failed">quality.check.failed</option>
          </Select>
          <Input placeholder="Koşul alanı (örn. amount)" value={newForm.conditionField} onChange={(e) => setNewForm((f) => ({ ...f, conditionField: e.target.value }))} />
          <Input type="number" placeholder="Eşik değer" value={newForm.conditionVal} onChange={(e) => setNewForm((f) => ({ ...f, conditionVal: e.target.value }))} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setNewOpen(false)}>Vazgeç</Button>
            <Button onClick={() => createWf.mutate()} disabled={!newForm.name}>Oluştur</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
