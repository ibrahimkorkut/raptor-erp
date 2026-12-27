'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Printer, Table2, Play, CalendarClock, LayoutDashboard } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch, downloadProtectedFile } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, PageHeader, Select, Tabs } from '@/components/ui/primitives';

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

interface BiDashboard { id: string; name: string; department: string; layout: { id: string; type: string; title: string; order: number }[]; }
interface SavedReport { id: string; name: string; domain: string; schedule_cron: string | null; recipients: string | null; last_run_at: string | null; }
interface AnalyticsResult { domain: string; columns: string[]; rows: Record<string, any>[]; }

export default function ReportsPage() {
  const qc = useQueryClient();
  const { locale, currency, showToast } = useRaptor();
  const [tab, setTab] = useState('overview');
  const [domain, setDomain] = useState('FINANCE');
  const [newRep, setNewRep] = useState({ name: '', domain: 'SALES', schedule_cron: '0 8 * * 1', recipients: '' });
  const [runPreview, setRunPreview] = useState<{ report_name: string; result: AnalyticsResult } | null>(null);

  const { data } = useQuery({ queryKey: ['rep-summary'], queryFn: () => apiFetch<ReportSummary>('/reports/summary') });
  const { data: dashboards = [] } = useQuery({ queryKey: ['bi-dashboards'], queryFn: () => apiFetch<BiDashboard[]>('/bi/dashboards') });
  const { data: analytics } = useQuery({ queryKey: ['bi-analytics', domain], queryFn: () => apiFetch<AnalyticsResult>(`/bi/analytics?domain=${domain}`), enabled: tab === 'bi' });
  const { data: savedReports = [] } = useQuery({ queryKey: ['bi-reports'], queryFn: () => apiFetch<SavedReport[]>('/bi/reports') });

  const createRep = useMutation({
    mutationFn: () => apiFetch('/bi/reports', { method: 'POST', body: JSON.stringify(newRep) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['bi-reports'] }); setNewRep({ name: '', domain: 'SALES', schedule_cron: '0 8 * * 1', recipients: '' }); showToast('Zamanlanmış rapor kaydedildi.'); },
  });
  const runRep = useMutation({
    mutationFn: (id: string) => apiFetch<{ report_name: string; result: AnalyticsResult }>(`/bi/reports/${id}/run`, { method: 'POST' }),
    onSuccess: (res) => { setRunPreview(res); qc.invalidateQueries({ queryKey: ['bi-reports'] }); showToast('Rapor çalıştırıldı.'); },
  });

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
        title="Raporlar & Advanced BI Analitik"
        subtitle="Finansal, satış, stok, departman analitikleri; özel BI dashboard'ları, zamanlanmış raporlar ve CSV/PDF çıktı."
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
        { key: 'bi', label: 'Özel BI Analitik' },
        { key: 'scheduled', label: `Zamanlanmış Raporlar (${savedReports.length})` },
        { key: 'spreadsheet', label: 'Odoo BI Spreadsheet' },
      ]} />

      {tab === 'overview' && (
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

          <Card className="p-4 sm:p-5">
            <h2 className="text-sm font-bold mb-4">Operasyonel Performans Karşılaştırması</h2>
            <div className="h-72 sm:h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bars} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis width={54} tickFormatter={(v) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${Math.round(v / 1_000)}K` : String(v))} tick={{ fontSize: 10, fill: '#64748b' }} />
                  <Tooltip formatter={(val: number) => formatMoney(val, currency, locale)} />
                  <Bar dataKey="value" fill="#1b4327" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}

      {tab === 'bi' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {dashboards.map((d) => (
              <Card key={d.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-bold flex items-center gap-2"><LayoutDashboard className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> {d.name}</div>
                  <Badge tone="green">{d.department}</Badge>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(d.layout || []).map((w) => (
                    <span key={w.id} className="text-[10px] font-mono px-2 py-1 rounded bg-slate-100 dark:bg-[#1a241d]">{w.title}</span>
                  ))}
                </div>
              </Card>
            ))}
          </div>

          <Card className="p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-sm font-bold">Canlı Alan Analitiği</div>
              <Select value={domain} onChange={(e) => setDomain(e.target.value)} className="sm:w-52">
                <option value="FINANCE">FINANCE</option>
                <option value="SALES">SALES</option>
                <option value="INVENTORY">INVENTORY</option>
                <option value="DEPARTMENT">DEPARTMENT</option>
              </Select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-xs">
                <thead className="bg-slate-50 dark:bg-[#131a15] text-slate-500">
                  <tr>{(analytics?.columns ?? []).map((c) => <th key={c} className="p-2.5 text-left font-mono">{c}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1f2b22]">
                  {(analytics?.rows ?? []).map((row, idx) => (
                    <tr key={idx}>{(analytics?.columns ?? []).map((c) => <td key={c} className="p-2.5 font-mono">{String(row[c] ?? '—')}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === 'scheduled' && (
        <div className="space-y-4">
          <Card className="p-4 grid grid-cols-1 sm:grid-cols-5 gap-2">
            <Input placeholder="Rapor adı" value={newRep.name} onChange={(e) => setNewRep((f) => ({ ...f, name: e.target.value }))} />
            <Select value={newRep.domain} onChange={(e) => setNewRep((f) => ({ ...f, domain: e.target.value }))}>
              <option value="FINANCE">FINANCE</option>
              <option value="SALES">SALES</option>
              <option value="INVENTORY">INVENTORY</option>
              <option value="DEPARTMENT">DEPARTMENT</option>
            </Select>
            <Input placeholder="Cron (0 8 * * 1)" value={newRep.schedule_cron} onChange={(e) => setNewRep((f) => ({ ...f, schedule_cron: e.target.value }))} className="font-mono" />
            <Input placeholder="Alıcı e-posta" value={newRep.recipients} onChange={(e) => setNewRep((f) => ({ ...f, recipients: e.target.value }))} />
            <Button onClick={() => createRep.mutate()} disabled={!newRep.name}><CalendarClock className="w-3.5 h-3.5" /> Planla</Button>
          </Card>

          <Card className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs">
              <thead className="bg-slate-50 dark:bg-[#131a15] text-slate-500">
                <tr><th className="p-3 text-left">Rapor</th><th className="p-3 text-left">Alan</th><th className="p-3 text-left">Cron</th><th className="p-3 text-left">Alıcı</th><th className="p-3 text-right">İşlem</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1f2b22]">
                {savedReports.map((r) => (
                  <tr key={r.id}>
                    <td className="p-3 font-bold">{r.name}</td>
                    <td className="p-3"><Badge tone="green">{r.domain}</Badge></td>
                    <td className="p-3 font-mono text-slate-500">{r.schedule_cron || '—'}</td>
                    <td className="p-3 text-slate-500">{r.recipients || '—'}</td>
                    <td className="p-3 text-right">
                      <Button size="sm" variant="secondary" onClick={() => runRep.mutate(r.id)}><Play className="w-3 h-3" /> Çalıştır</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {runPreview && (
            <Card className="p-4 space-y-2 overflow-x-auto">
              <div className="text-xs font-bold">Önizleme: {runPreview.report_name} ({runPreview.result.rows.length} satır)</div>
              <table className="w-full min-w-[520px] text-xs">
                <thead><tr>{runPreview.result.columns.map((c) => <th key={c} className="p-2 text-left font-mono text-slate-500">{c}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1f2b22]">
                  {runPreview.result.rows.map((row, idx) => (
                    <tr key={idx}>{runPreview.result.columns.map((c) => <td key={c} className="p-2 font-mono">{String(row[c] ?? '')}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {tab === 'spreadsheet' && (
        <Card className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold flex items-center gap-2"><Table2 className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Odoo BI Spreadsheet (Canlı Formül Motoru)</h2>
              <p className="text-xs text-slate-500 mt-0.5">Hücreleri düzenleyin; <code className="font-mono">=SUM(B2:B5)</code> ve <code className="font-mono">=AVG(B2:B5)</code> otomatik hesaplanır.</p>
            </div>
            <Button variant="secondary" onClick={exportSheetCsv}><Download className="w-3.5 h-3.5" /> Tabloyu CSV İndir</Button>
          </div>
          <div className="overflow-x-auto border border-slate-200 dark:border-[#1f2b22] rounded-xl">
            <table className="w-full min-w-[620px] text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-[#131a15] text-slate-500">
                <tr>
                  <th className="p-2 border-b border-r border-slate-200 dark:border-[#1f2b22] w-10">#</th>
                  {['A', 'B', 'C', 'D', 'E'].map((col) => (
                    <th key={col} className="p-2 border-b border-r border-slate-200 dark:border-[#1f2b22] font-mono">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheet.map((row, rIdx) => (
                  <tr key={rIdx}>
                    <td className="p-2 border-b border-r border-slate-200 dark:border-[#1f2b22] text-center font-mono text-slate-400 bg-slate-50/70 dark:bg-[#0e140f]">{rIdx + 1}</td>
                    {row.map((cell, cIdx) => {
                      const isFormula = cell.trim().startsWith('=');
                      return (
                        <td key={cIdx} className={`border-b border-r border-slate-200 dark:border-[#1f2b22] p-1 ${isFormula ? 'bg-emerald-50/60 dark:bg-emerald-950/30 font-mono font-bold text-[#1b4327] dark:text-[#a3e635]' : ''}`}>
                          {isFormula ? (
                            <div className="px-2 py-1.5 text-right" title={cell}>{evalCell(cell)}</div>
                          ) : (
                            <input
                              value={cell}
                              onChange={(e) => {
                                const next = sheet.map((rw, ri) => ri === rIdx ? rw.map((vl, ci) => ci === cIdx ? e.target.value : vl) : rw);
                                setSheet(next);
                              }}
                              className={`w-full px-2 py-1.5 bg-transparent focus:outline-none focus:ring-1 focus:ring-[#a3e635] rounded ${cIdx > 0 && rIdx > 0 ? 'text-right font-mono' : 'font-semibold'}`}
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
