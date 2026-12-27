'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Blocks, Building2, ScrollText, CreditCard, Globe2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, PageHeader, Tabs, statusTone } from '@/components/ui/primitives';

interface ModuleFlag { module_key: string; enabled: boolean }
interface AuditRow { id: string; actor_email: string | null; action: string; entity_type: string; created_at: string }
interface Company { id: string; code: string; legal_name: string; tax_number: string | null; osb_zone: string | null; currency: string }
interface UserRow { id: string; email: string; full_name: string; is_active: boolean; totp_enabled: boolean }
interface SubStatus { plan_code: string; status: string; max_users: number; max_companies: number; max_warehouses: number; used_users: number; used_companies: number; used_warehouses: number }
interface AdminTenant { id: string; slug: string; name: string; industry_profile: string; plan_code: string; status: string; user_count: number; company_count: number; is_demo: boolean }

const MODULE_META: Record<string, { name: string; desc: string }> = {
  finance: { name: 'Finans & TDHP Muhasebe', desc: 'Hesap planı, yevmiye, UBL-TR e-Fatura' },
  sales: { name: 'Satış & Müşteri (SD)', desc: 'Teklif, sipariş, sevkiyat, faturalama' },
  purchasing: { name: 'Satınalma (MM-PUR)', desc: 'Tedarikçi, PR/PO ve mal kabul' },
  inventory: { name: 'Stok & Çoklu Depo (WMS)', desc: 'Barkod, lot, atomik depo transferi' },
  manufacturing: { name: 'Bursa OSB Üretim (MRP/BOM)', desc: 'İş emri, ürün ağacı, fire & kalite' },
  crm: { name: 'CRM & Pipeline', desc: 'Fırsat Kanban, adaylar ve aktiviteler' },
  hr: { name: 'İnsan Kaynakları & Vardiya', desc: 'Personel sicil, vardiya, izin onayı' },
  reports: { name: 'Raporlar & Dışa Aktarım', desc: 'Analitik grafikler, CSV/PDF' },
  integrations: { name: 'Entegrasyonlar & Event Bus', desc: 'TCMB kur, RabbitMQ, API anahtarları' },
};

export default function SettingsPage() {
  const qc = useQueryClient();
  const { user, locale, refreshWorkspace, showToast } = useRaptor();
  const [tab, setTab] = useState('modules');
  const [totpSecret, setTotpSecret] = useState('');

  const { data: mods = [] } = useQuery({ queryKey: ['set-mods'], queryFn: () => apiFetch<ModuleFlag[]>('/modules') });
  const { data: companies = [] } = useQuery({ queryKey: ['org-companies'], queryFn: () => apiFetch<Company[]>('/org/companies') });
  const { data: users = [] } = useQuery({ queryKey: ['rbac-users'], queryFn: () => apiFetch<UserRow[]>('/rbac/users') });
  const { data: audits = [] } = useQuery({ queryKey: ['set-audits'], queryFn: () => apiFetch<AuditRow[]>('/audit-logs?limit=40') });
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

  const tabItems = [
    { key: 'modules', label: 'OSB Modül Mağazası' },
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
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Blocks className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" />
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{meta.name}</span>
                  </div>
                  <p className="text-xs text-slate-500">{meta.desc}</p>
                  <div className="pt-1">{m.enabled ? <Badge tone="green">AKTİF</Badge> : <Badge tone="neutral">PASİF</Badge>}</div>
                </div>
                <Button
                  size="sm"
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
        <Card className="overflow-x-auto">
          <div className="p-4 border-b border-slate-100 dark:border-[#1f2b22] flex items-center gap-2 text-sm font-bold">
            <ScrollText className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Değişmez Denetim Kayıtları
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22]">
                <th className="p-3.5">Tarih</th>
                <th className="p-3.5">Kullanıcı</th>
                <th className="p-3.5">Aksiyon</th>
                <th className="p-3.5">Kaynak</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {audits.map((a) => (
                <tr key={a.id}>
                  <td className="p-3.5 text-slate-500">{formatDate(a.created_at, locale)}</td>
                  <td className="p-3.5">{a.actor_email || 'system'}</td>
                  <td className="p-3.5 font-mono font-bold text-[#1b4327] dark:text-[#a3e635]">{a.action}</td>
                  <td className="p-3.5">{a.entity_type}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'saas' && sub && (
        <div className="space-y-4">
          <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2"><CreditCard className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /><span className="font-bold text-sm">Aktif Plan: {sub.plan_code}</span><Badge tone={statusTone(sub.status)}>{sub.status}</Badge></div>
              <div className="text-xs text-slate-500">
                Kullanıcı: {sub.used_users}/{sub.max_users} · Şirket: {sub.used_companies}/{sub.max_companies} · Depo: {sub.used_warehouses}/{sub.max_warehouses}
              </div>
            </div>
            <div className="flex gap-2">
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
        <Card className="p-5 space-y-3 max-w-xl">
          <h2 className="text-sm font-bold">Argon2id + JWT Rotation + TOTP 2FA</h2>
          <p className="text-xs text-slate-500">
            Tüm oturumlar Redis destekli kara liste ile korunur ve her istek PostgreSQL FORCE RLS altında çalışır.
          </p>
          <Button onClick={() => init2fa.mutate()}>2FA Gizli Anahtarı Oluştur</Button>
          {totpSecret && (
            <div className="p-3 rounded-xl bg-[#111612] text-[#a3e635] font-mono text-xs">
              Authenticator Key (Base32): {totpSecret}
            </div>
          )}
        </Card>
      )}

      {tab === 'admin' && user?.is_super_admin && (
        <Card className="overflow-x-auto">
          <div className="p-4 border-b border-slate-100 dark:border-[#1f2b22] flex items-center gap-2 text-sm font-bold">
            <Globe2 className="w-4 h-4 text-[#a3e635]" /> Super Admin — Tüm SaaS Kiracıları
          </div>
          <table className="w-full text-xs">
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
        </Card>
      )}
    </div>
  );
}
