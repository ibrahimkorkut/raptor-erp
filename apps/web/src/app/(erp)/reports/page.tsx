'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch, downloadProtectedFile } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Button, Card, PageHeader } from '@/components/ui/primitives';

interface ReportSummary {
  total_sales: string;
  total_purchases: string;
  gross_margin: string;
  inventory_value: string;
  customer_count: number;
  supplier_count: number;
  employee_count: number;
  open_opportunities_value: string;
}

export default function ReportsPage() {
  const { locale, currency, showToast } = useRaptor();
  const { data } = useQuery({ queryKey: ['rep-summary'], queryFn: () => apiFetch<ReportSummary>('/reports/summary') });

  const bars = [
    { name: 'Satış', value: Number(data?.total_sales ?? 0) },
    { name: 'Alış', value: Number(data?.total_purchases ?? 0) },
    { name: 'Brüt Marj', value: Number(data?.gross_margin ?? 0) },
    { name: 'Stok', value: Number(data?.inventory_value ?? 0) },
    { name: 'CRM Pipeline', value: Number(data?.open_opportunities_value ?? 0) },
  ];

  const exportCsv = (type: string, filename: string) =>
    downloadProtectedFile(`/reports/export?type=${type}`, filename)
      .then(() => showToast(`${filename} indirildi (Excel UTF-8)`))
      .catch((e) => showToast(e.message, 'err'));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Raporlar & Analitik"
        subtitle="Finansal, satış, stok ve CRM performans metrikleri; tek tıkla Excel CSV ve PDF çıktı."
        actions={
          <>
            <Button variant="secondary" onClick={() => exportCsv('finance', 'raptor-erp-finance.csv')}><Download className="w-3.5 h-3.5" /> Finans CSV</Button>
            <Button variant="secondary" onClick={() => exportCsv('inventory', 'raptor-erp-inventory.csv')}><Download className="w-3.5 h-3.5" /> Stok CSV</Button>
            <Button variant="secondary" onClick={() => exportCsv('sales', 'raptor-erp-sales.csv')}><Download className="w-3.5 h-3.5" /> Satış CSV</Button>
            <Button onClick={() => window.print()}><Printer className="w-3.5 h-3.5" /> PDF Yazdır</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: 'Toplam Satış', val: formatMoney(data?.total_sales, currency, locale) },
          { label: 'Toplam Alış', val: formatMoney(data?.total_purchases, currency, locale) },
          { label: 'Aktif Müşteri / Tedarikçi', val: `${data?.customer_count ?? 0} / ${data?.supplier_count ?? 0}` },
          { label: 'Aktif Çalışan', val: String(data?.employee_count ?? 0) },
        ].map((k) => (
          <Card key={k.label} className="p-4 sm:p-5">
            <div className="text-xs text-slate-500">{k.label}</div>
            <div className="text-lg sm:text-xl font-extrabold font-mono text-slate-900 dark:text-white mt-1 truncate">{k.val}</div>
          </Card>
        ))}
      </div>

      <Card className="p-4 sm:p-6">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Kurumsal Değer Dağılımı</h2>
        <div className="h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bars}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.18} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} />
              <YAxis
                tick={{ fontSize: 11 }}
                width={54}
                tickFormatter={(v: number) =>
                  v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${Math.round(v / 1_000)}K` : String(v)
                }
              />
              <Tooltip />
              <Bar dataKey="value" fill="#1b4327" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}
