'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Blocks, Building2, ScrollText, CreditCard, Globe2, Wand2, Play, Trash2, Download, Laptop, AlertTriangle } from 'lucide-react';
import { apiFetch, downloadProtectedFile } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, PageHeader, Select, Tabs, statusTone } from '@/components/ui/primitives';

interface ModuleFlag { module_key: string; enabled: boolean }
interface AuditRow { id: string; actor_email: string | null; action: string; entity_type: string; before_values?: Record<string, unknown> | null; after_values?: Record<string, unknown> | null; ip_address?: string | null; created_at: string }
interface SessionRow { id: string; device_label: string | null; ip_address: string | null; last_seen_at: string; revoked_at: string | null; created_at: string }
interface LoginHistoryRow { id: string; email: string; success: boolean; failure_reason: string | null; ip_address: string | null; suspicious: boolean; created_at: string }
interface Company { id: string; code: string; legal_name: string; tax_number: string | null; osb_zone: string | null; currency: string }
interface UserRow { id: string; email: string; full_name: string; is_active: boolean; totp_enabled: boolean }
interface SubStatus { plan_code: string; status: string; max_users: number; max_companies: number; max_warehouses: number; used_users: number; used_companies: number; used_warehouses: number }
interface AdminTenant { id: string; slug: string; name: string; industry_profile: string; plan_code: string; status: string; user_count: number; company_count: number; is_demo: boolean }
interface StudioField { id: string; model_name: string; field_key: string; label: string; field_type: string; required: boolean }
interface StudioRule { id: string; name: string; trigger_event: string; action_type: string; enabled: boolean; run_count: number; last_tested_at?: string | null }

const MODULE_META: Record<string, { name: string; desc: string }> = {
  finance: { name: 'Finans & TDHP Muhasebe', desc: 'Hesap planı, yevmiye, UBL-TR e-Fatura' },
  sales: { name: 'Satış & Müşteri (SD)', desc: 'Teklif, sipariş, sevkiyat, faturalama' },
  purchasing: { name: 'Satınalma (MM-PUR)', desc: 'Tedarikçi, PR/PO ve mal kabul' },
  inventory: { name: 'Stok & Çoklu Depo (WMS)', desc: 'Barkod, lot, atomik depo transferi' },
  manufacturing: { name: 'Bursa OSB Üretim (MRP/BOM)', desc: 'İş emri, ürün ağacı, fire & kalite' },
  pos: { name: 'Odoo POS Satış Noktası', desc: 'Dokunmatik terminal, nakit/kart, fiş' },
  projects: { name: 'Projeler & Timesheets', desc: 'Görev Kanban panosu ve efor takibi' },
  helpdesk: { name: 'Yardım Masası (SLA)', desc: 'Müşteri talepleri ve SLA geri sayımı' },
  maintenance: { name: 'Bakım & Araç Filosu', desc: 'OSB makine sağlık skoru & lojistik' },
  quality: { name: 'Kalite Kontrol (IATF)', desc: 'CMM ölçüm, PASS/FAIL ve NCR uyarıları' },
  documents: { name: 'Dokümanlar & E-Sign', desc: 'Klasörlü arşiv ve dijital imza damgası' },
  studio: { name: 'Odoo Studio (No-Code)', desc: 'Özel alanlar ve otomatik iş kuralları' },
  discuss: { name: 'Discuss & Canlı Destek', desc: 'Ekip kanalları ve canlı sohbet (mail/livechat)' },
  calendar: { name: 'Kurumsal Takvim & Ajanda', desc: 'Toplantı, fabrika ziyareti ve tetkik takvimi' },
  marketing: { name: 'Pazarlama, Sadakat & Anketler', desc: 'E-posta kampanyaları, kuponlar ve NPS anketleri' },
  repairs: { name: 'Servis (RMA) & Fason Üretim', desc: 'Garanti onarımı ve OSB fason kaplama/işlem takibi' },
  events: { name: 'Etkinlik & eLearning Akademi', desc: 'Fuar yönetimi ve sertifikalı personel eğitimleri' },
  ecommerce: { name: 'B2B e-Ticaret & Müşteri Portalı', desc: 'Online bayi siparişi, kupon ve self-servis portal' },
  crm: { name: 'CRM & Pipeline', desc: 'Fırsat Kanban, adaylar ve aktiviteler' },
  hr: { name: 'İnsan Kaynakları & Vardiya', desc: 'Personel sicil, vardiya, izin onayı' },
  reports: { name: 'Raporlar & Dışa Aktarım', desc: 'Analitik grafikler, CSV/PDF' },
  integrations: { name: 'Entegrasyonlar & Event Bus', desc: 'TCMB kur, olay akışı, API anahtarları' },
};

export default function SettingsPage() {
  const qc = useQueryClient();
  const { user, locale, refreshWorkspace, showToast } = useRaptor();
  const [tab, setTab] = useState('modules');
  const [totpSecret, setTotpSecret] = useState('');
  const [fieldForm, setFieldForm] = useState({ model_name: 'product', field_key: 'x_', label: '', field_type: 'TEXT' });
  const [ruleForm, setRuleForm] = useState({ name: '', trigger_event: 'sales.order.confirmed', action_type: 'NOTIFY_TEAM' });

  const { data: studioFields = [] } = useQuery({ queryKey: ['std-fields'], queryFn: () => apiFetch<StudioField[]>('/studio/fields') });
  const { data: studioRules = [] } = useQuery({ queryKey: ['std-rules'], queryFn: () => apiFetch<StudioRule[]>('/studio/automations') });

  const addField = useMutation({
    mutationFn: () => apiFetch('/studio/fields', { method: 'POST', body: JSON.stringify(fieldForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['std-fields'] }); setFieldForm({ model_name: 'product', field_key: 'x_', label: '', field_type: 'TEXT' }); showToast('Odoo Studio özel alanı eklendi.'); },
    onError: (e: Error) => showToast(e.message, 'err'),
  });
  const delField = useMutation({
    mutationFn: (id: string) => apiFetch(`/studio/fields/${id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['std-fields'] }); showToast('Özel alan silindi.'); },
  });
  const addRule = useMutation({
    mutationFn: () => apiFetch('/studio/automations', { method: 'POST', body: JSON.stringify(ruleForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['std-rules'] }); setRuleForm({ name: '', trigger_event: 'sales.order.confirmed', action_type: 'NOTIFY_TEAM' }); showToast('Otomasyon kuralı oluşturuldu.'); },
  });
  const testRule = useMutation({
    mutationFn: (id: string) => apiFetch(`/studio/automations/${id}/test`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['std-rules'] });
      qc.invalidateQueries({ queryKey: ['set-audits'] });
      showToast('Otomasyon test edildi ve kaydedildi.');
    },
  });

  const { data: mods = [] } = useQuery({ queryKey: ['set-mods'], queryFn: () => apiFetch<ModuleFlag[]>('/modules') });
  const { data: companies = [] } = useQuery({ queryKey: ['org-companies'], queryFn: () => apiFetch<Company[]>('/org/companies') });
  const { data: users = [] } = useQuery({ queryKey: ['rbac-users'], queryFn: () => apiFetch<UserRow[]>('/rbac/users') });
  const [auditFilter, setAuditFilter] = useState('');
  const { data: audits = [] } = useQuery({ queryKey: ['set-audits', auditFilter], queryFn: () => apiFetch<AuditRow[]>(`/audit-logs?limit=60${auditFilter ? `&action=${encodeURIComponent(auditFilter)}` : ''}`) });
  const { data: sessions = [] } = useQuery({ queryKey: ['auth-sessions'], queryFn: () => apiFetch<SessionRow[]>('/auth/sessions') });
  const { data: loginHistory = [] } = useQuery({ queryKey: ['auth-login-history'], queryFn: () => apiFetch<LoginHistoryRow[]>('/auth/login-history') });
  const revokeSess = useMutation({
    mutationFn: (id: string) => apiFetch(`/auth/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['auth-sessions'] }); showToast('Oturum sonlandırıldı.'); },
  });
  const revokeAllSess = useMutation({
    mutationFn: () => apiFetch('/auth/sessions/revoke-all', { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['auth-sessions'] }); showToast('Tüm aktif oturumlar sonlandırıldı.'); },
  });
  const { data: sub } = useQuery({ queryKey: ['saas-sub'], queryFn: () => apiFetch<SubStatus>('/saas/subscription') });
  const { data: adminTenants = [] } = useQuery({
    queryKey: ['admin-tenants'],
    queryFn: () => apiFetch<AdminTenant[]>('/saas/admin/tenants'),
    enabled: !!user?.is_super_admin,
  });

  const toggleMod = useMutation({
    mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) =>
      apiFetch(`/modules/${key}`, { method: 'PATCH', body: JSON.stringify({ enabled }) }),
    onSuccess: async () => {
      qc.invalidateQueries({ queryKey: ['set-mods'] });
      await refreshWorkspace();
      showToast('Modül durumu güncellendi.');
    },
  });

  const upgradePlan = useMutation({
    mutationFn: (plan_code: string) => apiFetch('/saas/subscription', { method: 'PATCH', body: JSON.stringify({ plan_code }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['saas-sub'] }); showToast('Abonelik planı güncellendi.'); },
  });

  const init2fa = useMutation({
    mutationFn: () => apiFetch<{ secret: string; otpauth_url: string }>('/auth/2fa/setup', { method: 'POST' }),
    onSuccess: (r) => { setTotpSecret(r.secret); showToast('TOTP 2FA gizli anahtarı oluşturuldu.'); },
  });

  const { data: packs = [] } = useQuery({ queryKey: ['ind-packs'], queryFn: () => apiFetch<{ code: string; name: string; zones: string; description: string; field_keys: string[]; workflow_name: string; installed: boolean }[]>('/industry-packs') });
  const installPack = useMutation({
    mutationFn: (code: string) => apiFetch(`/industry-packs/${code}/install`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['ind-packs'] }); qc.invalidateQueries({ queryKey: ['std-fields'] }); showToast('Sektör paketi idempotent olarak kuruldu.'); },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const tabItems = [
    { key: 'modules', label: 'OSB & Odoo Modül Mağazası' },
    { key: 'packs', label: 'Sektör Paketleri (5)' },
    { key: 'studio', label: 'Odoo Studio' },
    { key: 'org', label: 'Şirketler & Kullanıcılar' },
    { key: 'audit', label: 'Denetim İzi (Audit)' },
    { key: 'saas', label: 'Abonelik & Kotalar' },
    { key: 'security', label: 'Güvenlik & 2FA' },
    ...(user?.is_super_admin ? [{ key: 'admin', label: 'Super Admin' }] : []),
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ayarlar, RBAC & Bursa OSB Modül Mağazası"
        subtitle="Odoo-tarzı dinamik modül yönetimi, çoklu şirket, abonelik kotaları ve değişmez denetim kayıtları."
      />

      <Tabs active={tab} onChange={setTab} items={tabItems} />

      {tab === 'modules' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {mods.map((m) => {
            const meta = MODULE_META[m.module_key] ?? { name: m.module_key, desc: 'ERP Modülü' };
            return (
              <Card key={m.module_key} className="p-5 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Blocks className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635] shrink-0" />
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{meta.name}</span>
                  </div>
                  <p className="text-xs text-slate-500">{meta.desc}</p>
                  <div className="pt-1">{m.enabled ? <Badge tone="green">AKTİF</Badge> : <Badge tone="neutral">PASİF</Badge>}</div>
                </div>
                <Button
                  size="sm"
                  className="shrink-0"
                  variant={m.enabled ? 'secondary' : 'primary'}
                  onClick={() => toggleMod.mutate({ key: m.module_key, enabled: !m.enabled })}
                >
                  {m.enabled ? 'Kapat' : 'Aç'}
                </Button>
              </Card>
            );
          })}
        </div>
      )}

      {tab === 'studio' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-bold flex items-center gap-2"><Wand2 className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Özel Alanlar (No-Code Custom Fields)</h2>
            <form onSubmit={(e) => { e.preventDefault(); addField.mutate(); }} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Select value={fieldForm.model_name} onChange={(e) => setFieldForm({ ...fieldForm, model_name: e.target.value })}>
                <option value="product">product</option>
                <option value="sales_order">sales_order</option>
                <option value="work_order">work_order</option>
                <option value="customer">customer</option>
              </Select>
              <Select value={fieldForm.field_type} onChange={(e) => setFieldForm({ ...fieldForm, field_type: e.target.value })}>
                <option value="TEXT">TEXT</option>
                <option value="NUMBER">NUMBER</option>
                <option value="DATE">DATE</option>
                <option value="BOOLEAN">BOOLEAN</option>
              </Select>
              <Input required placeholder="x_alan_kodu" value={fieldForm.field_key} onChange={(e) => setFieldForm({ ...fieldForm, field_key: e.target.value })} />
              <Input required placeholder="Görünür Etiket" value={fieldForm.label} onChange={(e) => setFieldForm({ ...fieldForm, label: e.target.value })} />
              <Button type="submit" className="sm:col-span-2">Özel Alan Ekle</Button>
            </form>
            <div className="space-y-2">
              {studioFields.map((f) => (
                <div key={f.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0e140f] border border-slate-100 dark:border-[#1f2b22] flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1 break-all">
                    <span className="font-mono font-bold text-[#1b4327] dark:text-[#a3e635]">{f.model_name}.{f.field_key}</span>
                    <span className="ml-2 text-slate-600 dark:text-slate-300">{f.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge tone="neutral">{f.field_type}</Badge>
                    <button onClick={() => delField.mutate(f.id)} className="text-slate-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-bold flex items-center gap-2"><Blocks className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Otomatik Aksiyonlar (Automated Rules)</h2>
            <form onSubmit={(e) => { e.preventDefault(); addRule.mutate(); }} className="space-y-2">
              <Input required placeholder="Kural adı" value={ruleForm.name} onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Select value={ruleForm.trigger_event} onChange={(e) => setRuleForm({ ...ruleForm, trigger_event: e.target.value })}>
                  <option value="sales.order.confirmed">sales.order.confirmed</option>
                  <option value="inventory.low_stock">inventory.low_stock</option>
                  <option value="finance.invoice.issued">finance.invoice.issued</option>
                  <option value="quality.check.failed">quality.check.failed</option>
                </Select>
                <Select value={ruleForm.action_type} onChange={(e) => setRuleForm({ ...ruleForm, action_type: e.target.value })}>
                  <option value="NOTIFY_TEAM">NOTIFY_TEAM</option>
                  <option value="CREATE_PURCHASE_REQUEST">CREATE_PURCHASE_REQUEST</option>
                  <option value="PUBLISH_WEBHOOK">PUBLISH_WEBHOOK</option>
                  <option value="CREATE_QUALITY_ALERT">CREATE_QUALITY_ALERT</option>
                </Select>
              </div>
              <Button type="submit" className="w-full">Kural Oluştur</Button>
            </form>
            <div className="space-y-2">
              {studioRules.map((r) => (
                <div key={r.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0e140f] border border-slate-100 dark:border-[#1f2b22] flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-bold break-words">{r.name}</div>
                    <div className="font-mono text-[10px] text-slate-500 break-all">{r.trigger_event} → {r.action_type} ({r.run_count}×)</div>
                    {r.last_tested_at && (
                      <Badge tone="green">Test edildi · {formatDate(r.last_tested_at, locale)}</Badge>
                    )}
                  </div>
                  <Button size="sm" variant="secondary" className="shrink-0" onClick={() => testRule.mutate(r.id)}><Play className="w-3 h-3" /> Test</Button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'packs' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {packs.map((p) => (
            <Card key={p.code} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{p.name}</div>
                  <div className="text-[11px] font-semibold text-[#1b4327] dark:text-[#a3e635]">{p.zones}</div>
                </div>
                <Badge tone={p.installed ? 'green' : 'neutral'}>{p.installed ? 'KURULU' : 'HAZIR'}</Badge>
              </div>
              <p className="text-xs text-slate-500">{p.description}</p>
              <div className="flex flex-wrap gap-1">
                {p.field_keys.map((fk) => <span key={fk} className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-[#1a241d]">{fk}</span>)}
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-[#1f2b22]">
                <span className="text-[11px] text-slate-500">Akış: {p.workflow_name}</span>
                <Button size="sm" variant={p.installed ? 'secondary' : 'primary'} onClick={() => installPack.mutate(p.code)}>
                  {p.installed ? 'Yeniden Uygula' : 'Paketi Kur'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === 'org' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2"><Building2 className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Şirketler</h2>
            {companies.map((c) => (
              <div key={c.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0e140f] border border-slate-100 dark:border-[#1f2b22] flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold">{c.legal_name}</div>
                  <div className="text-[11px] text-slate-500">{c.osb_zone || '—'} · VKN: {c.tax_number || '—'}</div>
                </div>
                <Badge tone="lime">{c.currency}</Badge>
              </div>
            ))}
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Kullanıcılar (RBAC)</h2>
            {users.map((u) => (
              <div key={u.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0e140f] border border-slate-100 dark:border-[#1f2b22] flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold">{u.full_name}</div>
                  <div className="text-[11px] text-slate-500">{u.email}</div>
                </div>
                <div className="flex gap-1.5">
                  {u.totp_enabled && <Badge tone="green">2FA</Badge>}
                  <Badge tone={u.is_active ? 'green' : 'red'}>{u.is_active ? 'ACTIVE' : 'DISABLED'}</Badge>
                </div>
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'audit' && (
        <Card className="overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-[#1f2b22] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <ScrollText className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635] shrink-0" /> Değişmez Denetim Kayıtları (Audit 2.0)
            </div>
            <div className="flex gap-2">
              <Input
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                placeholder="Aksiyon filtrele..."
                className="w-44"
              />
              <Button variant="secondary" size="sm" onClick={() => downloadProtectedFile('/audit-logs/export', 'raptor-audit-logs.csv').then(() => showToast('Audit CSV indirildi.'))}>
                <Download className="w-3.5 h-3.5" /> CSV
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22]">
                  <th className="p-3.5">Tarih</th>
                  <th className="p-3.5">Kullanıcı</th>
                  <th className="p-3.5">Aksiyon</th>
                  <th className="p-3.5">Kaynak</th>
                  <th className="p-3.5">Değişiklik (Önce / Sonra)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
                {audits.map((a) => (
                  <tr key={a.id}>
                    <td className="p-3.5 text-slate-500 whitespace-nowrap">{formatDate(a.created_at, locale)}</td>
                    <td className="p-3.5">{a.actor_email || 'system'}</td>
                    <td className="p-3.5 font-mono font-bold text-[#1b4327] dark:text-[#a3e635]">{a.action}</td>
                    <td className="p-3.5">{a.entity_type}</td>
                    <td className="p-3.5 font-mono text-[10px] text-slate-500 max-w-xs truncate">
                      {a.before_values || a.after_values
                        ? `${a.before_values ? JSON.stringify(a.before_values) : '∅'} → ${a.after_values ? JSON.stringify(a.after_values) : '∅'}`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'saas' && sub && (
        <div className="space-y-4">
          <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap"><CreditCard className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635] shrink-0" /><span className="font-bold text-sm">Aktif Plan: {sub.plan_code}</span><Badge tone={statusTone(sub.status)}>{sub.status}</Badge></div>
              <div className="text-xs text-slate-500">
                Kullanıcı: {sub.used_users}/{sub.max_users} · Şirket: {sub.used_companies}/{sub.max_companies} · Depo: {sub.used_warehouses}/{sub.max_warehouses}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {['STARTER', 'GROWTH', 'ENTERPRISE_OSB'].map((p) => (
                <Button key={p} size="sm" variant={sub.plan_code === p ? 'lime' : 'secondary'} onClick={() => upgradePlan.mutate(p)}>
                  {p}
                </Button>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'security' && (
        <div className="space-y-4">
          <Card className="p-5 space-y-3 max-w-xl">
            <h2 className="text-sm font-bold">Gelişmiş Oturum Güvenliği &amp; 2FA (TOTP)</h2>
            <p className="text-xs text-slate-500">
              Tüm oturumlar uçtan uca şifreleme, zorunlu TOTP 2FA doğrulaması ve şirket bazlı tam veri izolasyonu ile korunur.
            </p>
            <Button onClick={() => init2fa.mutate()}>2FA Gizli Anahtarı Oluştur</Button>
            {totpSecret && (
              <div className="p-3 rounded-xl bg-[#111612] text-[#a3e635] font-mono text-xs">
                Authenticator Key (Base32): {totpSecret}
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-[#1f2b22] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold"><Laptop className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Aktif Oturumlar &amp; Cihazlar</div>
              <Button size="sm" variant="secondary" onClick={() => revokeAllSess.mutate()}>Tümünü Sonlandır</Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-xs">
                <thead className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22]">
                  <tr><th className="p-3">Cihaz</th><th className="p-3">IP</th><th className="p-3">Başlangıç</th><th className="p-3">Durum</th><th className="p-3 text-right">İşlem</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
                  {sessions.map((s) => (
                    <tr key={s.id}>
                      <td className="p-3 font-medium">{s.device_label || 'Web/API'}</td>
                      <td className="p-3 font-mono text-slate-500">{s.ip_address || '—'}</td>
                      <td className="p-3 text-slate-500">{formatDate(s.created_at, locale)}</td>
                      <td className="p-3"><Badge tone={s.revoked_at ? 'neutral' : 'green'}>{s.revoked_at ? 'REVOKED' : 'ACTIVE'}</Badge></td>
                      <td className="p-3 text-right">
                        {!s.revoked_at && <Button size="sm" variant="secondary" onClick={() => revokeSess.mutate(s.id)}>Sonlandır</Button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-[#1f2b22] flex items-center gap-2 text-sm font-bold">
              <AlertTriangle className="w-4 h-4 text-amber-500" /> Giriş Geçmişi &amp; Şüpheli Aktivite İzleme
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[580px] text-xs">
                <thead className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22]">
                  <tr><th className="p-3">Tarih</th><th className="p-3">E-Posta</th><th className="p-3">IP</th><th className="p-3">Sonuç</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
                  {loginHistory.map((h) => (
                    <tr key={h.id}>
                      <td className="p-3 text-slate-500 whitespace-nowrap">{formatDate(h.created_at, locale)}</td>
                      <td className="p-3 font-mono">{h.email}</td>
                      <td className="p-3 font-mono text-slate-500">{h.ip_address || '—'}</td>
                      <td className="p-3 flex gap-1.5">
                        <Badge tone={h.success ? 'green' : 'red'}>{h.success ? 'SUCCESS' : h.failure_reason || 'FAILED'}</Badge>
                        {h.suspicious && <Badge tone="amber">SUSPICIOUS</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === 'admin' && user?.is_super_admin && (
        <Card className="overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-[#1f2b22] flex items-center gap-2 text-sm font-bold">
            <Globe2 className="w-4 h-4 text-[#a3e635] shrink-0" /> Super Admin — Tüm SaaS Kiracıları
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22]">
                  <th className="p-3.5">Slug</th>
                  <th className="p-3.5">Organizasyon</th>
                  <th className="p-3.5">Sektör</th>
                  <th className="p-3.5">Plan</th>
                  <th className="p-3.5">Kullanıcı / Şirket</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
                {adminTenants.map((tn) => (
                  <tr key={tn.id}>
                    <td className="p-3.5 font-mono font-bold">{tn.slug} {tn.is_demo && <Badge tone="amber">DEMO</Badge>}</td>
                    <td className="p-3.5">{tn.name}</td>
                    <td className="p-3.5"><Badge tone="blue">{tn.industry_profile}</Badge></td>
                    <td className="p-3.5"><Badge tone={statusTone(tn.status)}>{tn.plan_code}</Badge></td>
                    <td className="p-3.5 font-mono">{tn.user_count} / {tn.company_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
