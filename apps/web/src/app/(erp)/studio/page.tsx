'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Wand2, Plus, Database, Layout, Link2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Tabs } from '@/components/ui/primitives';

interface StudioModel {
  id: string;
  model_key: string;
  display_name: string;
  description: string | null;
  fields_schema: { key: string; label: string; type: string; required?: boolean }[];
  relations: { field: string; target_model: string; type: string }[];
  conditional_rules: { if_field: string; op: string; value: any; require_field: string }[];
  is_template: boolean;
}
interface StudioRecord { id: string; model_id: string; data: Record<string, any>; created_at: string; }
interface StudioPage { id: string; slug: string; title: string; widgets: any[]; }

export default function StudioPage() {
  const qc = useQueryClient();
  const { showToast } = useRaptor();
  const [tab, setTab] = useState('models');
  const [selectedModelId, setSelectedModelId] = useState('');
  const [newModelOpen, setNewModelOpen] = useState(false);
  const [modelForm, setModelForm] = useState({ model_key: 'x_', display_name: '', description: '', target_model: 'equipment' });
  const [recJson, setRecJson] = useState('{"x_kalip_kodu":"KLP-NEW-01","x_vurus_sayisi":45000}');
  const [pageForm, setPageForm] = useState({ slug: '', title: '' });

  const { data: models = [] } = useQuery({ queryKey: ['st2-models'], queryFn: () => apiFetch<StudioModel[]>('/studio/models') });
  const activeModel = models.find((m) => m.id === selectedModelId) || models[0];
  const { data: records = [] } = useQuery({
    queryKey: ['st2-records', activeModel?.id],
    queryFn: () => apiFetch<StudioRecord[]>(`/studio/models/${activeModel!.id}/records`),
    enabled: !!activeModel,
  });
  const { data: pages = [] } = useQuery({ queryKey: ['st2-pages'], queryFn: () => apiFetch<StudioPage[]>('/studio/pages') });

  const createModel = useMutation({
    mutationFn: () =>
      apiFetch('/studio/models', {
        method: 'POST',
        body: JSON.stringify({
          model_key: modelForm.model_key,
          display_name: modelForm.display_name,
          description: modelForm.description,
          fields_schema: [
            { key: 'x_code', label: 'Kod', type: 'TEXT', required: true },
            { key: 'x_note', label: 'Açıklama', type: 'TEXT', required: false },
          ],
          relations: [{ field: `x_${modelForm.target_model}_id`, target_model: modelForm.target_model, type: 'MANY_TO_ONE' }],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['st2-models'] });
      setNewModelOpen(false);
      setModelForm({ model_key: 'x_', display_name: '', description: '', target_model: 'equipment' });
      showToast('Özel veri modeli oluşturuldu.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const addRecord = useMutation({
    mutationFn: () => apiFetch(`/studio/models/${activeModel!.id}/records`, { method: 'POST', body: JSON.stringify({ data: JSON.parse(recJson) }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['st2-records', activeModel?.id] }); showToast('Kayıt eklendi.'); },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const addPage = useMutation({
    mutationFn: () => apiFetch('/studio/pages', { method: 'POST', body: JSON.stringify({ slug: pageForm.slug, title: pageForm.title, widgets: [{ type: 'KPI', title: 'Özet' }] }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['st2-pages'] }); setPageForm({ slug: '', title: '' }); showToast('Özel sayfa kaydedildi.'); },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="RAPTOR Studio 2.0 — No-Code Özelleştirme"
        subtitle="Kaynak kodu değiştirmeden özel veri modelleri, ilişkiler, koşullu formlar ve özel sayfalar oluşturun."
        actions={<Button onClick={() => setNewModelOpen(true)}><Plus className="w-3.5 h-3.5" /> Yeni Model</Button>}
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'models', label: `Modeller & İlişkiler (${models.length})` },
        { key: 'records', label: `Kayıtlar (${records.length})` },
        { key: 'pages', label: `Özel Sayfalar (${pages.length})` },
      ]} />

      {tab === 'models' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {models.map((m) => (
            <div key={m.id} onClick={() => setSelectedModelId(m.id)} className="cursor-pointer">
            <Card className={`p-5 space-y-3 ${activeModel?.id === m.id ? 'ring-2 ring-[#a3e635]' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-sm flex items-center gap-2"><Wand2 className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> {m.display_name}</div>
                <Badge tone="lime">{m.model_key}</Badge>
              </div>
              <p className="text-xs text-slate-500">{m.description || '—'}</p>
              <div className="flex flex-wrap gap-1.5">
                {m.fields_schema.map((f) => <span key={f.key} className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-[#1a241d]">{f.key}:{f.type}</span>)}
              </div>
              {m.relations.length > 0 && (
                <div className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Link2 className="w-3.5 h-3.5 text-emerald-500" /> İlişki: {m.relations.map((r) => `${r.field} → ${r.target_model}`).join(', ')}
                </div>
              )}
            </Card>
            </div>
          ))}
        </div>
      )}

      {tab === 'records' && activeModel && (
        <div className="space-y-4">
          <Card className="p-4 space-y-2">
            <div className="text-xs font-bold flex items-center gap-2"><Database className="w-4 h-4 text-[#a3e635]" /> {activeModel.display_name} — Yeni Kayıt (JSON)</div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input value={recJson} onChange={(e) => setRecJson(e.target.value)} className="font-mono flex-1" />
              <Button onClick={() => addRecord.mutate()}>Ekle</Button>
            </div>
          </Card>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-xs">
              <thead className="bg-slate-50 dark:bg-[#131a15] text-slate-500"><tr><th className="p-3 text-left">ID</th><th className="p-3 text-left">Veri (JSONB)</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1f2b22]">
                {records.map((r) => (
                  <tr key={r.id}><td className="p-3 font-mono text-[10px]">{r.id.slice(0, 8)}</td><td className="p-3 font-mono text-[11px]">{JSON.stringify(r.data)}</td></tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === 'pages' && (
        <div className="space-y-4">
          <Card className="p-4 flex flex-col sm:flex-row gap-2">
            <Input placeholder="slug (örn. uretim-ozeti)" value={pageForm.slug} onChange={(e) => setPageForm((f) => ({ ...f, slug: e.target.value }))} />
            <Input placeholder="Sayfa başlığı" value={pageForm.title} onChange={(e) => setPageForm((f) => ({ ...f, title: e.target.value }))} />
            <Button onClick={() => addPage.mutate()} disabled={!pageForm.slug || !pageForm.title}><Layout className="w-3.5 h-3.5" /> Sayfa Oluştur</Button>
          </Card>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {pages.map((p) => (
              <Card key={p.id} className="p-4">
                <div className="font-bold text-sm">{p.title}</div>
                <div className="text-[11px] font-mono text-slate-500">/{p.slug} · {p.widgets.length} widget</div>
              </Card>
            ))}
          </div>
        </div>
      )}

      <Modal open={newModelOpen} onClose={() => setNewModelOpen(false)} title="Yeni Özel Veri Modeli">
        <div className="space-y-3">
          <Input placeholder="Model anahtarı (x_ ile başlar)" value={modelForm.model_key} onChange={(e) => setModelForm((f) => ({ ...f, model_key: e.target.value }))} />
          <Input placeholder="Görünen ad" value={modelForm.display_name} onChange={(e) => setModelForm((f) => ({ ...f, display_name: e.target.value }))} />
          <Input placeholder="Açıklama" value={modelForm.description} onChange={(e) => setModelForm((f) => ({ ...f, description: e.target.value }))} />
          <Input placeholder="İlişkili model (equipment / product / customer)" value={modelForm.target_model} onChange={(e) => setModelForm((f) => ({ ...f, target_model: e.target.value }))} />
          <Button onClick={() => createModel.mutate()} disabled={!modelForm.display_name} className="w-full">Oluştur</Button>
        </div>
      </Modal>
    </div>
  );
}
