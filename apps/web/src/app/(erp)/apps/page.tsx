'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  Landmark,
  TrendingUp,
  ShoppingCart,
  Boxes,
  Factory,
  Users2,
  UserCheck,
  BarChart3,
  PlugZap,
  Settings,
  Store,
  FolderKanban,
  Headphones,
  Wrench,
  ShieldCheck,
  FileSignature,
  Wand2,
  Search,
  MessageCircle,
  CalendarDays,
  Megaphone,
  Hammer,
  GraduationCap,
  ShoppingBag,
  CheckSquare,
  GitBranch,
  Activity,
} from 'lucide-react';
import { useRaptor } from '@/lib/store';
import { Input, PageHeader } from '@/components/ui/primitives';

const APPS = [
  { key: 'overview', href: '/overview', nameTr: 'Genel Bakış', descTr: 'Canlı KPI & grafikler', icon: LayoutDashboard, color: 'from-[#1b4327] to-[#111612]' },
  { key: 'approvals', href: '/approvals', nameTr: 'Onay Merkezi', descTr: 'Çok kademeli karar akışı', icon: CheckSquare, color: 'from-amber-500 to-orange-700' },
  { key: 'flows', href: '/flows', nameTr: 'RAPTOR Flow', descTr: 'Görsel otomasyon DAG', icon: GitBranch, color: 'from-lime-500 to-[#1b4327]' },
  { key: 'pos', href: '/pos', nameTr: 'POS Satış', descTr: 'Dokunmatik kasa & fiş', icon: Store, color: 'from-lime-500 to-emerald-700' },
  { key: 'sales', href: '/sales', nameTr: 'Satış (SD)', descTr: 'Teklif, sipariş, sevk', icon: TrendingUp, color: 'from-emerald-600 to-teal-800' },
  { key: 'crm', href: '/crm', nameTr: 'CRM', descTr: 'Fırsat Kanban hunisi', icon: Users2, color: 'from-sky-600 to-indigo-800' },
  { key: 'finance', href: '/finance', nameTr: 'Finans & e-Fatura', descTr: 'TDHP, yevmiye, UBL-TR', icon: Landmark, color: 'from-emerald-700 to-[#111612]' },
  { key: 'inventory', href: '/inventory', nameTr: 'Stok & Depo', descTr: 'WMS, barkod, transfer', icon: Boxes, color: 'from-amber-600 to-orange-800' },
  { key: 'purchasing', href: '/purchasing', nameTr: 'Satınalma', descTr: 'Tedarikçi & mal kabul', icon: ShoppingCart, color: 'from-teal-600 to-cyan-800' },
  { key: 'manufacturing', href: '/manufacturing', nameTr: 'Üretim (MRP)', descTr: 'BOM, iş emri & lot', icon: Factory, color: 'from-slate-700 to-[#111612]' },
  { key: 'industrial', href: '/industrial', nameTr: 'MES, OEE & QR İz', descTr: 'Canlı hat, Gantt & soyağacı', icon: Activity, color: 'from-emerald-700 to-[#0f1710]' },
  { key: 'quality', href: '/quality', nameTr: 'Kalite (IATF)', descTr: 'CMM kontrol & NCR', icon: ShieldCheck, color: 'from-emerald-500 to-green-800' },
  { key: 'maintenance', href: '/maintenance', nameTr: 'Bakım & Filo', descTr: 'OSB makine & araçlar', icon: Wrench, color: 'from-orange-600 to-red-800' },
  { key: 'projects', href: '/projects', nameTr: 'Projeler', descTr: 'Görev Kanban & efor', icon: FolderKanban, color: 'from-indigo-600 to-slate-900' },
  { key: 'helpdesk', href: '/helpdesk', nameTr: 'Yardım Masası', descTr: 'SLA destek talepleri', icon: Headphones, color: 'from-cyan-600 to-blue-800' },
  { key: 'documents', href: '/documents', nameTr: 'Doküman & İmza', descTr: 'Arşiv & E-Sign', icon: FileSignature, color: 'from-violet-600 to-purple-900' },
  { key: 'hr', href: '/hr', nameTr: 'İnsan Kaynakları', descTr: 'Personel, vardiya, izin', icon: UserCheck, color: 'from-pink-600 to-rose-800' },
  { key: 'reports', href: '/reports', nameTr: 'Raporlar', descTr: 'Analitik, CSV & PDF', icon: BarChart3, color: 'from-blue-600 to-slate-900' },
  { key: 'integrations', href: '/integrations', nameTr: 'Entegrasyonlar', descTr: 'TCMB, Webhook, API', icon: PlugZap, color: 'from-emerald-600 to-[#111612]' },
  { key: 'studio', href: '/studio', nameTr: 'RAPTOR Studio 2.0', descTr: 'Özel model, form & sayfa', icon: Wand2, color: 'from-lime-500 to-green-800' },
  { key: 'connect', href: '/connect', nameTr: 'RAPTOR Connect', descTr: 'Webhook, OAuth & entegrasyon', icon: PlugZap, color: 'from-teal-600 to-[#111612]' },
  { key: 'discuss', href: '/discuss', nameTr: 'Discuss & Chat', descTr: 'Kanallar & canlı destek', icon: MessageCircle, color: 'from-emerald-500 to-teal-700' },
  { key: 'calendar', href: '/calendar', nameTr: 'Takvim & Ajanda', descTr: 'Toplantı & tetkik planı', icon: CalendarDays, color: 'from-sky-500 to-blue-800' },
  { key: 'marketing', href: '/marketing', nameTr: 'Pazarlama & Kupon', descTr: 'Kampanya, sadakat, NPS', icon: Megaphone, color: 'from-fuchsia-600 to-purple-900' },
  { key: 'repairs', href: '/repairs', nameTr: 'Servis & Fason', descTr: 'RMA garanti & fason', icon: Hammer, color: 'from-orange-500 to-amber-800' },
  { key: 'events', href: '/events', nameTr: 'Etkinlik & Eğitim', descTr: 'Fuar & eLearning akademi', icon: GraduationCap, color: 'from-indigo-500 to-violet-800' },
  { key: 'ecommerce', href: '/ecommerce', nameTr: 'B2B e-Ticaret', descTr: 'Bayi mağazası & portal', icon: ShoppingBag, color: 'from-lime-600 to-[#1b4327]' },
  { key: 'settings', href: '/settings', nameTr: 'Ayarlar & RBAC', descTr: 'Modül mağazası & SaaS', icon: Settings, color: 'from-slate-600 to-slate-900' },
];

export default function AppsLauncherPage() {
  const { modules } = useRaptor();
  const [q, setQ] = useState('');

  const filtered = APPS.filter(
    (a) =>
      a.nameTr.toLowerCase().includes(q.trim().toLowerCase()) ||
      a.descTr.toLowerCase().includes(q.trim().toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Odoo Uygulama Başlatıcı"
        subtitle="RAPTOR ERP'nin tüm 24 kurumsal modülüne tek ekrandan hızlı geçiş."
        actions={
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Uygulama ara..." className="pl-8" />
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-4">
        {filtered.map((app) => {
          const disabled = modules[app.key] === false;
          const Icon = app.icon;
          return (
            <Link
              key={app.key}
              href={app.href}
              className={`group p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#131a15] border border-slate-200/80 dark:border-[#1f2b22] hover:border-[#1b4327] dark:hover:border-[#a3e635] shadow-sm hover:shadow-lg transition flex flex-col items-center text-center gap-3 ${
                disabled ? 'opacity-45' : ''
              }`}
            >
              <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${app.color} flex items-center justify-center text-white shadow-md group-hover:scale-105 transition`}>
                <Icon className="w-7 h-7" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-slate-900 dark:text-white">{app.nameTr}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{app.descTr}</div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
