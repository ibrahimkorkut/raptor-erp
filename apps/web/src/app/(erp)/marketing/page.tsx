'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Plus, Send, Tag, ClipboardList } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { OdooChatterButton } from '@/components/odoo/OdooChatter';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs } from '@/components/ui/primitives';

interface Campaign { id: string; name: string; subject: string; segment: string; status: string; recipients_count: number; open_rate: string; click_rate: string }
interface Loyalty { id: string; code: string; name: string; discount_pct: string; min_order_amount: string; usage_count: number; active: boolean }
interface Survey { id: string; title: string; target_group: string; status: string; responses_count: number; nps_score: number }

export default function MarketingPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('campaigns');
  const [cmpModal, setCmpModal] = useState(false);
  const [lpModal, setLpModal] = useState(false);
  const [svModal, setSvModal] = useState(false);

  const [cmpForm, setCmpForm] = useState({ name: '', subject: '', segment: 'ALL_CUSTOMERS', recipients_count: '200' });
  const [lpForm, setLpForm] = useState({ code: '', name: '', discount_pct: '10', min_order_amount: '5000' });
  const [svForm, setSvForm] = useState({ title: '', target_group: 'TIER1_OEM' });

  const { data: campaigns = [] } = useQuery({ queryKey: ['mkt-cmp'], queryFn: () => apiFetch<Campaign[]>('/marketing/campaigns') });
  const { data: loyalty = [] } = useQuery({ queryKey: ['mkt-lp'], queryFn: () => apiFetch<Loyalty[]>('/marketing/loyalty') });
  const { data: surveys = [] } = useQuery({ queryKey: ['mkt-sv'], queryFn: () => apiFetch<Survey[]>('/marketing/surveys') });

  const addCmp = useMutation({
    mutationFn: () => apiFetch('/marketing/campaigns', { method: 'POST', body: JSON.stringify({ ...cmpForm, recipients_count: Number(cmpForm.recipients_count) }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['mkt-cmp'] }); setCmpModal(false); showToast('Kampanya taslağı oluşturuldu.'); },
  });
  const sendCmp = useMutation({
    mutationFn: (id: string) => apiFetch(`/marketing/campaigns/${id}/send`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['mkt-cmp'] }); showToast('Kampanya gönderildi!'); },
  });
  const addLp = useMutation({
    mutationFn: () => apiFetch('/marketing/loyalty', { method: 'POST', body: JSON.stringify({ ...lpForm, discount_pct: Number(lpForm.discount_pct), min_order_amount: Number(lpForm.min_order_amount) }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['mkt-lp'] }); setLpModal(false); showToast('Sadakat kuponu eklendi.'); },
  });
  const addSv = useMutation({
    mutationFn: () => apiFetch('/marketing/surveys', { method: 'POST', body: JSON.stringify(svForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['mkt-sv'] }); setSvModal(false); showToast('Anket yayınlandı.'); },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pazarlama, Sadakat & Anketler"
        subtitle="Odoo mass_mailing, loyalty & survey: E-posta kampanyaları, B2B kupon kodları ve NPS müşteri anketleri."
        actions={
          <>
            <OdooChatterButton entityType="marketing" />
            <Button onClick={() => (tab === 'loyalty' ? setLpModal(true) : tab === 'surveys' ? setSvModal(true) : setCmpModal(true))}>
              <Plus className="w-3.5 h-3.5" /> {tab === 'loyalty' ? 'Yeni Kupon' : tab === 'surveys' ? 'Yeni Anket' : 'Yeni Kampanya'}
            </Button>
          </>
        }
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'campaigns', label: `E-Posta Kampanyaları (${campaigns.length})` },
        { key: 'loyalty', label: `Sadakat & Kuponlar (${loyalty.length})` },
        { key: 'surveys', label: `Anketler & NPS (${surveys.length})` },
      ]} />

      {tab === 'campaigns' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[660px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Kampanya</th>
                <th className="p-3.5">Segment</th>
                <th className="p-3.5 text-right">Alıcı</th>
                <th className="p-3.5 text-right">Açılma / Tıklama</th>
                <th className="p-3.5">Durum</th>
                <th className="p-3.5 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {campaigns.map((c) => (
                <tr key={c.id}>
                  <td className="p-3.5">
                    <div className="font-bold flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-[#1b4327] dark:text-[#a3e635] shrink-0" /> {c.name}</div>
                    <div className="text-[11px] text-slate-500">{c.subject}</div>
                  </td>
                  <td className="p-3.5"><Badge tone="blue">{c.segment}</Badge></td>
                  <td className="p-3.5 text-right font-mono">{c.recipients_count}</td>
                  <td className="p-3.5 text-right font-mono">%{c.open_rate} / %{c.click_rate}</td>
                  <td className="p-3.5"><Badge tone={c.status === 'SENT' ? 'green' : 'amber'}>{c.status}</Badge></td>
                  <td className="p-3.5 text-right whitespace-nowrap">
                    {c.status === 'DRAFT' && (
                      <Button size="sm" onClick={() => sendCmp.mutate(c.id)}><Send className="w-3 h-3" /> Gönder</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'loyalty' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {loyalty.map((lp) => (
            <Card key={lp.id} className="p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-extrabold text-[#1b4327] dark:text-[#a3e635] flex items-center gap-1.5">
                  <Tag className="w-4 h-4" /> {lp.code}
                </span>
                <Badge tone={lp.active ? 'green' : 'neutral'}>%{lp.discount_pct} İNDİRİM</Badge>
              </div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">{lp.name}</div>
              <div className="text-[11px] text-slate-500">Min. Sipariş: {formatMoney(lp.min_order_amount, 'TRY', locale)} · Kullanım: {lp.usage_count}×</div>
            </Card>
          ))}
        </div>
      )}

      {tab === 'surveys' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {surveys.map((sv) => (
            <Card key={sv.id} className="p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold flex items-center gap-1.5"><ClipboardList className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> {sv.title}</span>
                <Badge tone="lime">{sv.status}</Badge>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                <span>Hedef: {sv.target_group} · {sv.responses_count} yanıt</span>
                <span className="font-mono font-bold text-[#1b4327] dark:text-[#a3e635]">NPS: {sv.nps_score}</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={cmpModal} title="Yeni E-Posta Kampanyası" onClose={() => setCmpModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addCmp.mutate(); }} className="space-y-3">
          <Input required placeholder="Kampanya adı" value={cmpForm.name} onChange={(e) => setCmpForm({ ...cmpForm, name: e.target.value })} />
          <Input required placeholder="E-posta konusu" value={cmpForm.subject} onChange={(e) => setCmpForm({ ...cmpForm, subject: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Select value={cmpForm.segment} onChange={(e) => setCmpForm({ ...cmpForm, segment: e.target.value })}>
              <option value="ALL_CUSTOMERS">ALL_CUSTOMERS</option>
              <option value="TIER1_OEM">TIER1_OEM</option>
              <option value="EXPORT">EXPORT</option>
            </Select>
            <Input type="number" placeholder="Alıcı sayısı" value={cmpForm.recipients_count} onChange={(e) => setCmpForm({ ...cmpForm, recipients_count: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Taslak Oluştur</Button>
        </form>
      </Modal>

      <Modal open={lpModal} title="Yeni Sadakat Kuponu" onClose={() => setLpModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addLp.mutate(); }} className="space-y-3">
          <Input required placeholder="Kupon kodu (örn. BURSA20)" value={lpForm.code} onChange={(e) => setLpForm({ ...lpForm, code: e.target.value })} />
          <Input required placeholder="Açıklama" value={lpForm.name} onChange={(e) => setLpForm({ ...lpForm, name: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input type="number" required placeholder="İndirim %" value={lpForm.discount_pct} onChange={(e) => setLpForm({ ...lpForm, discount_pct: e.target.value })} />
            <Input type="number" placeholder="Min. tutar" value={lpForm.min_order_amount} onChange={(e) => setLpForm({ ...lpForm, min_order_amount: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Kuponu Kaydet</Button>
        </form>
      </Modal>

      <Modal open={svModal} title="Yeni Müşteri Anketi" onClose={() => setSvModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addSv.mutate(); }} className="space-y-3">
          <Input required placeholder="Anket başlığı" value={svForm.title} onChange={(e) => setSvForm({ ...svForm, title: e.target.value })} />
          <Select value={svForm.target_group} onChange={(e) => setSvForm({ ...svForm, target_group: e.target.value })}>
            <option value="TIER1_OEM">TIER1_OEM</option>
            <option value="CUSTOMERS">CUSTOMERS</option>
            <option value="EMPLOYEES">EMPLOYEES</option>
          </Select>
          <Button type="submit" className="w-full">Anketi Yayınla</Button>
        </form>
      </Modal>
    </div>
  );
}
