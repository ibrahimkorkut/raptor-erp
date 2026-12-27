'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer, Table2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch, downloadProtectedFile } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Button, Card, PageHeader, Tabs } from '@/components/ui/primitives';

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
  const [tab, setTab] = useState('overview');
  const { data } = useQuery({ queryKey: ['rep-summary'], queryFn: () => apiFetch<ReportSummary>('/reports/summary') });

  const [sheet, setSheet] = useState<string[][]>([
    ['Kalem', 'Q1', 'Q2', 'Q3', 'Q4'],
    ['Satış Geliri', '780000', '840000', '910000', '946000'],
    ['Hammadde Gideri', '310000', '340000', '395000', '437000'],
    ['Enerji & OSB', '45000', '48000', '52000', '55000'],
    ['Lojistik & Gemlik', '62000', '68000', '71000', '74000'],
    ['Toplam (SUM)', '=SUM(B2:B5)', '=SUM(C2:C5)', '=SUM(D2:D5)', '=SUM(E2:E5)'],
    ['Ortalama (AVG)', '=AVG(B2:B5)', '=AVG(C2:C5)', '=AVG(D2:D5)', '=AVG(E2:E5)'],
  ]);

  const evalCell = useMemo(() => {
    const colIdx = (ch: string) => ch.toUpperCase().charCodeAt(0) - 65;
    return (raw: string): string => {
      const s = raw.trim();
      const sumMatch = s.match(/^=SUM\(([A-E])(\d+):([A-E])(\d+)\)$/i);
      const avgMatch = s.match(/^=AVG\(([A-E])(\d+):([A-E])(\d+)\)$/i);
      const m = sumMatch || avgMatch;
      if (!m) return raw;
      const c1 = colIdx(m[1]); const r1 = Number(m[2]) - 1;
      const c2 = colIdx(m[3]); const r2 = Number(m[4]) - 1;
      const vals: number[] = [];
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          const n = Number(sheet[r]?.[c]);
          if (Number.isFinite(n)) vals.push(n);
        }
      }
      if (!vals.length) return '0';
      const total = vals.reduce((a, b) => a + b, 0);
      const out = sumMatch ? total : total / vals.length;
      return Math.round(out).toLocaleString(locale);
    };
  }, [sheet, locale]);

  const exportSheetCsv = () => {
    const csv = '\uFEFF' + sheet.map((row) => row.map((cell) => `"${evalCell(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'raptor-odoo-bi-sheet.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Spreadsheet CSV indirildi.');
  };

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

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'overview', label: 'Özet & Grafikler' },
        { key: 'spreadsheet', label: 'Odoo BI Spreadsheet' },
      ]} />

      {tab === 'overview' ? (
        <>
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
        </>
      ) : (
        <Card className="overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-[#1f2b22] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Table2 className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Odoo BI Spreadsheet (Canlı Formül Motoru)
              </h2>
              <p className="text-[11px] text-slate-500">Hücreleri düzenleyin; <code className="font-mono">=SUM(B2:B5)</code> ve <code className="font-mono">=AVG(B2:B5)</code> otomatik hesaplanır.</p>
            </div>
            <Button size="sm" variant="secondary" onClick={exportSheetCsv}><Download className="w-3.5 h-3.5" /> Tabloyu CSV İndir</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#0e140f] text-slate-400 font-mono text-[10px]">
                  <th className="p-2 border border-slate-200 dark:border-[#1f2b22] w-10">#</th>
                  {['A', 'B', 'C', 'D', 'E'].map((col) => (
                    <th key={col} className="p-2 border border-slate-200 dark:border-[#1f2b22] text-center">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheet.map((row, ri) => (
                  <tr key={ri}>
                    <td className="p-2 border border-slate-200 dark:border-[#1f2b22] bg-slate-50 dark:bg-[#0e140f] text-center font-mono text-[10px] text-slate-400">{ri + 1}</td>
                    {row.map((cell, ci) => {
                      const isFormula = cell.trim().startsWith('=');
                      const isHeader = ri === 0;
                      return (
                        <td key={ci} className="border border-slate-200 dark:border-[#1f2b22] p-0">
                          {isFormula ? (
                            <div className="px-3 py-2 font-mono font-bold text-right text-[#1b4327] dark:text-[#a3e635] bg-emerald-50/40 dark:bg-[#1b2f1e]/40" title={cell}>
                              {evalCell(cell)}
                            </div>
                          ) : (
                            <input
                              value={cell}
                              onChange={(e) => {
                                const next = sheet.map((r, rIdx) => (rIdx === ri ? r.map((v, cIdx) => (cIdx === ci ? e.target.value : v)) : r));
                                setSheet(next);
                              }}
                              className={`w-full px-3 py-2 bg-transparent focus:outline-none focus:bg-lime-50/40 dark:focus:bg-[#1b2f1e]/60 ${
                                isHeader ? 'font-bold bg-slate-50/70 dark:bg-[#0e140f]' : ci > 0 ? 'font-mono text-right' : 'font-semibold'
                              }`}
                            />
                          )}
                        </td>
                      );
                    })}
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
