'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle, Clock, GitPullRequest, Plus, ShieldCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs, statusTone } from '@/components/ui/primitives';

interface ApprovalStep {
  id: string;
  level: number;
  approver_role: string;
  approver_name: string | null;
  decision: string;
  comment: string | null;
  decided_at: string | null;
}

interface ApprovalRequest {
  id: string;
  entity_type: string;
  entity_id: string;
  entity_ref: string;
  title: string;
  amount: string;
  currency: string;
  requester_name: string;
  current_level: number;
  total_levels: number;
  status: string;
  due_at: string | null;
  decided_at: string | null;
  created_at: string;
  steps: ApprovalStep[];
}

interface ApprovalChain {
  id: string;
  name: string;
  entity_type: string;
  min_amount: string;
  currency: string;
  steps: { level: number; role: string; label?: string }[];
  is_active: boolean;
}

export default function ApprovalsPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('pending');
  const [focusId, setFocusId] = useState<string | null>(null);
  useEffect(() => {
    setFocusId(new URLSearchParams(window.location.search).get('id'));
  }, []);
  useEffect(() => {
    if (!focusId) return;
    const el = document.getElementById(`apr-${focusId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusId, tab]);
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});
  const [newReqOpen, setNewReqOpen] = useState(false);
  const [newChainOpen, setNewChainOpen] = useState(false);
  const [reqForm, setReqForm] = useState({ entity_type: 'PURCHASE_ORDER', entity_ref: '', title: '', amount: '75000', currency: 'TRY' });
  const [chainForm, setChainForm] = useState({ name: '', entity_type: 'PURCHASE_ORDER', min_amount: '50000', level1Role: 'MANAGER', level2Role: 'FINANCE' });

  const { data: requests = [] } = useQuery({
    queryKey: ['approvals-requests'],
    queryFn: () => apiFetch<ApprovalRequest[]>('/approvals/requests'),
  });
  const { data: chains = [] } = useQuery({
    queryKey: ['approvals-chains'],
    queryFn: () => apiFetch<ApprovalChain[]>('/approvals/chains'),
  });

  const decide = useMutation({
    mutationFn: ({ id, decision, comment }: { id: string; decision: 'APPROVED' | 'REJECTED'; comment?: string }) =>
      apiFetch(`/approvals/requests/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, comment: comment || undefined }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['approvals-requests'] });
      qc.invalidateQueries({ queryKey: ['notifications-feed'] });
      showToast(vars.decision === 'APPROVED' ? 'Onay adımı kaydedildi.' : 'Talep reddedildi.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const createReq = useMutation({
    mutationFn: () =>
      apiFetch('/approvals/requests', {
        method: 'POST',
        body: JSON.stringify({
          entity_type: reqForm.entity_type,
          entity_id: `manual-${Date.now()}`,
          entity_ref: reqForm.entity_ref || `APR-${Date.now().toString().slice(-4)}`,
          title: reqForm.title,
          amount: Number(reqForm.amount) || 0,
          currency: reqForm.currency,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['approvals-requests'] });
      qc.invalidateQueries({ queryKey: ['notifications-feed'] });
      setNewReqOpen(false);
      setReqForm({ entity_type: 'PURCHASE_ORDER', entity_ref: '', title: '', amount: '75000', currency: 'TRY' });
      showToast('Onay talebi oluşturuldu.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const createChain = useMutation({
    mutationFn: () =>
      apiFetch('/approvals/chains', {
        method: 'POST',
        body: JSON.stringify({
          name: chainForm.name,
          entity_type: chainForm.entity_type,
          min_amount: Number(chainForm.min_amount) || 0,
          currency: 'TRY',
          steps: [
            { level: 1, role: chainForm.level1Role, label: '1. Kademe Onayı' },
            ...(chainForm.level2Role ? [{ level: 2, role: chainForm.level2Role, label: '2. Kademe Onayı' }] : []),
          ],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['approvals-chains'] });
      setNewChainOpen(false);
      setChainForm({ name: '', entity_type: 'PURCHASE_ORDER', min_amount: '50000', level1Role: 'MANAGER', level2Role: 'FINANCE' });
      showToast('Onay zinciri kaydedildi.');
    },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const pending = requests.filter((r) => r.status === 'PENDING');
  const history = requests.filter((r) => r.status !== 'PENDING');

  return (
    <div className="space-y-5">
      <PageHeader
        title={locale === 'tr-TR' ? 'Merkezi Onay & Görev Merkezi' : 'Central Approval & Task Center'}
        subtitle={
          locale === 'tr-TR'
            ? 'Satınalma, masraf, izin ve ödeme onayları için çok kademeli kurumsal karar akışı.'
            : 'Unified multi-level approvals for purchasing, expenses, leaves, and payments.'
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => setNewChainOpen(true)}>
              <GitPullRequest className="w-3.5 h-3.5" /> Onay Zinciri Ekle
            </Button>
            <Button onClick={() => setNewReqOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Yeni Talep
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">Bekleyen Onay</div>
            <div className="text-2xl font-extrabold font-mono text-amber-600 dark:text-amber-400 mt-1">{pending.length}</div>
          </div>
          <Clock className="w-8 h-8 text-amber-500/70" />
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">Tamamlanan Karar</div>
            <div className="text-2xl font-extrabold font-mono text-emerald-600 dark:text-[#4ade80] mt-1">{history.length}</div>
          </div>
          <CheckCircle2 className="w-8 h-8 text-emerald-500/70" />
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">Aktif Onay Zinciri</div>
            <div className="text-2xl font-extrabold font-mono text-slate-900 dark:text-white mt-1">{chains.length}</div>
          </div>
          <ShieldCheck className="w-8 h-8 text-[#1b4327] dark:text-[#a3e635]" />
        </Card>
      </div>

      <Tabs
        active={tab}
        onChange={setTab}
        items={[
          { key: 'pending', label: `Bekleyen Onaylar (${pending.length})` },
          { key: 'history', label: `Karar Geçmişi (${history.length})` },
          { key: 'chains', label: `Onay Zincirleri (${chains.length})` },
        ]}
      />

      {tab === 'pending' && (
        <div className="space-y-3">
          {pending.length === 0 ? (
            <Card className="p-8 text-center text-sm text-slate-500">Tüm onay talepleri sonuçlandırıldı.</Card>
          ) : (
            pending.map((r) => (
              <Card key={r.id} id={`apr-${r.id}`} className={`p-4 sm:p-5 space-y-3 ${focusId === r.id ? 'ring-2 ring-[#84cc16]' : ''}`}>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-[#1a241d] text-[#1b4327] dark:text-[#a3e635]">
                        {r.entity_ref}
                      </span>
                      <Badge tone="amber">{r.entity_type.replace('_', ' ')}</Badge>
                      <Badge tone="green">Adım {r.current_level}/{r.total_levels}</Badge>
                      {r.due_at && (
                        <span className="text-[11px] text-slate-400">Termin: {formatDate(r.due_at, locale)}</span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{r.title}</h3>
                    <p className="text-xs text-slate-500">Talep Eden: {r.requester_name}</p>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <div className="text-lg font-extrabold font-mono text-slate-900 dark:text-white">
                      {formatMoney(r.amount, r.currency, locale)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {r.steps.map((s) => (
                    <span
                      key={s.id}
                      className={`text-[11px] px-2.5 py-1 rounded-full border font-semibold ${
                        s.decision === 'APPROVED'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                          : s.decision === 'REJECTED'
                          ? 'bg-red-50 border-red-200 text-red-700'
                          : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300'
                      }`}
                    >
                      S{s.level}: {s.approver_role} — {s.decision}
                    </span>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100 dark:border-[#1f2b22]">
                  <Input
                    placeholder="Onay/ret açıklaması (isteğe bağlı)..."
                    value={commentMap[r.id] || ''}
                    onChange={(e) => setCommentMap((m) => ({ ...m, [r.id]: e.target.value }))}
                    className="flex-1"
                  />
                  <div className="flex gap-2 shrink-0">
                    <Button
                      variant="secondary"
                      onClick={() => decide.mutate({ id: r.id, decision: 'REJECTED', comment: commentMap[r.id] })}
                      disabled={decide.isPending}
                    >
                      <XCircle className="w-3.5 h-3.5 text-red-600" /> Reddet
                    </Button>
                    <Button
                      onClick={() => decide.mutate({ id: r.id, decision: 'APPROVED', comment: commentMap[r.id] })}
                      disabled={decide.isPending}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Onayla
                    </Button>
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'history' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-xs">
            <thead className="bg-slate-50 dark:bg-[#131a15] text-slate-500 border-b border-slate-200 dark:border-[#1f2b22]">
              <tr>
                <th className="text-left p-3">Ref</th>
                <th className="text-left p-3">Tür</th>
                <th className="text-left p-3">Başlık</th>
                <th className="text-right p-3">Tutar</th>
                <th className="text-left p-3">Sonuç</th>
                <th className="text-left p-3">Tarih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1f2b22]">
              {history.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-mono font-bold">{r.entity_ref}</td>
                  <td className="p-3">{r.entity_type}</td>
                  <td className="p-3">{r.title}</td>
                  <td className="p-3 text-right font-mono">{formatMoney(r.amount, r.currency, locale)}</td>
                  <td className="p-3"><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                  <td className="p-3 text-slate-500">{r.decided_at ? formatDate(r.decided_at, locale) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'chains' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {chains.map((c) => (
            <Card key={c.id} className="p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-sm text-slate-900 dark:text-white">{c.name}</div>
                <Badge tone={c.is_active ? 'green' : 'neutral'}>{c.is_active ? 'AKTİF' : 'PASİF'}</Badge>
              </div>
              <div className="text-xs text-slate-500">
                Tür: <span className="font-mono">{c.entity_type}</span> · Eşik: <span className="font-mono">{formatMoney(c.min_amount, c.currency, locale)}</span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {c.steps.map((s) => (
                  <span key={s.level} className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-[#1a241d]">
                    L{s.level}: {s.role}
                  </span>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={newReqOpen} onClose={() => setNewReqOpen(false)} title="Yeni Onay Talebi">
        <div className="space-y-3">
          <Select value={reqForm.entity_type} onChange={(e) => setReqForm((f) => ({ ...f, entity_type: e.target.value }))}>
            <option value="PURCHASE_ORDER">Satınalma Siparişi (PO)</option>
            <option value="EXPENSE">Masraf Talebi</option>
            <option value="PAYMENT">Ödeme Emri</option>
            <option value="LEAVE">İzin Talebi</option>
          </Select>
          <Input placeholder="Referans No (örn. PO-2026-099)" value={reqForm.entity_ref} onChange={(e) => setReqForm((f) => ({ ...f, entity_ref: e.target.value }))} />
          <Input placeholder="Talep başlığı" value={reqForm.title} onChange={(e) => setReqForm((f) => ({ ...f, title: e.target.value }))} />
          <Input type="number" placeholder="Tutar" value={reqForm.amount} onChange={(e) => setReqForm((f) => ({ ...f, amount: e.target.value }))} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setNewReqOpen(false)}>Vazgeç</Button>
            <Button onClick={() => createReq.mutate()} disabled={!reqForm.title || createReq.isPending}>Gönder</Button>
          </div>
        </div>
      </Modal>

      <Modal open={newChainOpen} onClose={() => setNewChainOpen(false)} title="Yeni Onay Zinciri Tanımla">
        <div className="space-y-3">
          <Input placeholder="Zincir adı" value={chainForm.name} onChange={(e) => setChainForm((f) => ({ ...f, name: e.target.value }))} />
          <Select value={chainForm.entity_type} onChange={(e) => setChainForm((f) => ({ ...f, entity_type: e.target.value }))}>
            <option value="PURCHASE_ORDER">PURCHASE_ORDER</option>
            <option value="EXPENSE">EXPENSE</option>
            <option value="PAYMENT">PAYMENT</option>
            <option value="LEAVE">LEAVE</option>
          </Select>
          <Input type="number" placeholder="Minimum tutar eşiği (TRY)" value={chainForm.min_amount} onChange={(e) => setChainForm((f) => ({ ...f, min_amount: e.target.value }))} />
          <Input placeholder="1. Kademe Rol (örn. MANAGER)" value={chainForm.level1Role} onChange={(e) => setChainForm((f) => ({ ...f, level1Role: e.target.value }))} />
          <Input placeholder="2. Kademe Rol (isteğe bağlı, örn. FINANCE)" value={chainForm.level2Role} onChange={(e) => setChainForm((f) => ({ ...f, level2Role: e.target.value }))} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setNewChainOpen(false)}>Vazgeç</Button>
            <Button onClick={() => createChain.mutate()} disabled={!chainForm.name || createChain.isPending}>Kaydet</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
