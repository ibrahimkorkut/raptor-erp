'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSignature, Folder, Plus, CheckCircle2, History } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Select } from '@/components/ui/primitives';

interface DocItem { id: string; folder: string; title: string; doc_type: string; owner_name: string; tags: string[]; sign_status: string; signed_by: string | null; signed_at: string | null; file_size_kb: number }

export default function DocumentsPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ title: '', folder: 'Sözleşmeler', doc_type: 'PDF' });
  const [verDoc, setVerDoc] = useState<DocItem | null>(null);
  const [verNote, setVerNote] = useState('');
  const { data: versions = [] } = useQuery({
    queryKey: ['doc-versions', verDoc?.id],
    queryFn: () => apiFetch<{ id: string; version_no: number; sha256_checksum: string; size_bytes: number; notes: string | null; uploaded_by: string | null; created_at: string }[]>(`/documents/${verDoc!.id}/versions`),
    enabled: !!verDoc,
  });
  const addVersion = useMutation({
    mutationFn: () => apiFetch(`/documents/${verDoc!.id}/versions`, { method: 'POST', body: JSON.stringify({ notes: verNote || 'Revizyon', content_base64_or_text: `${verDoc!.title}-${Date.now()}` }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['doc-versions', verDoc?.id] }); setVerNote(''); showToast('Yeni belge sürümü oluşturuldu.'); },
  });

  const { data: docs = [] } = useQuery({ queryKey: ['ent-docs'], queryFn: () => apiFetch<DocItem[]>('/documents') });

  const addDoc = useMutation({
    mutationFn: () => apiFetch('/documents', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['ent-docs'] }); setModal(false); showToast('Doküman arşive eklendi.'); },
  });

  const signDoc = useMutation({
    mutationFn: (id: string) => apiFetch(`/documents/${id}/sign`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ent-docs'] });
      qc.invalidateQueries({ queryKey: ['set-audits'] });
      qc.invalidateQueries({ queryKey: ['dashboard-overview'] });
      showToast('Belge dijital olarak imzalandı (Audit log kaydedildi).');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Doküman Yönetimi & E-Sign"
        subtitle="Odoo Documents & Sign: Klasörlü kurumsal belge arşivi, ATR/IATF etiketleme ve tek tıkla dijital imza damgası."
        actions={<Button onClick={() => setModal(true)}><Plus className="w-3.5 h-3.5" /> Doküman Ekle</Button>}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {docs.map((d) => (
          <Card key={d.id} className="p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                  <Folder className="w-3.5 h-3.5 text-[#1b4327] dark:text-[#a3e635]" /> {d.folder}
                </span>
                <Badge tone={d.sign_status === 'SIGNED' ? 'green' : d.sign_status === 'SENT' ? 'blue' : 'neutral'}>{d.sign_status}</Badge>
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">{d.title}</div>
              <div className="flex flex-wrap gap-1">
                {d.tags.map((tg) => <Badge key={tg} tone="lime">{tg}</Badge>)}
              </div>
              <div className="text-[11px] text-slate-400">{d.doc_type} · {d.file_size_kb} KB · {d.owner_name}</div>
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-[#1f2b22] flex items-center justify-between gap-2 flex-wrap">
              {d.sign_status === 'SIGNED' ? (
                <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1 flex-wrap">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> İmzalandı ({d.signed_by ? `${d.signed_by} · ` : ''}{formatDate(d.signed_at, locale)})
                </div>
              ) : (
                <Button size="sm" onClick={() => signDoc.mutate(d.id)}>
                  <FileSignature className="w-3.5 h-3.5" /> Dijital İmzala
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setVerDoc(d)}>
                <History className="w-3.5 h-3.5" /> Sürümler
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Modal open={!!verDoc} title={`Sürüm Geçmişi — ${verDoc?.title || ''}`} onClose={() => setVerDoc(null)}>
        <div className="space-y-3">
          <div className="flex gap-2">
            <Input placeholder="Revizyon notu (örn. v2 müşteri onayı)" value={verNote} onChange={(e) => setVerNote(e.target.value)} className="flex-1" />
            <Button size="sm" onClick={() => addVersion.mutate()}>Sürüm Ekle</Button>
          </div>
          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {versions.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center">Henüz kayıtlı sürüm yok.</div>
            ) : (
              versions.map((v) => (
                <div key={v.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0e140f] border border-slate-200 dark:border-[#1f2b22] text-xs flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold font-mono">v{v.version_no} — {v.notes || 'Revizyon'}</div>
                    <div className="text-[10px] font-mono text-slate-500">SHA-256: {v.sha256_checksum.slice(0, 16)}…</div>
                  </div>
                  <Badge tone="green">{v.size_bytes} B</Badge>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      <Modal open={modal} title="Yeni Doküman Ekle" onClose={() => setModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addDoc.mutate(); }} className="space-y-3">
          <Input required placeholder="Belge adı" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Select value={form.folder} onChange={(e) => setForm({ ...form, folder: e.target.value })}>
            <option value="Sözleşmeler">Sözleşmeler</option>
            <option value="IATF Kalite">IATF Kalite</option>
            <option value="Gümrük / ATR">Gümrük / ATR</option>
            <option value="Finans">Finans</option>
          </Select>
          <Button type="submit" className="w-full">Arşive Ekle</Button>
        </form>
      </Modal>
    </div>
  );
}
