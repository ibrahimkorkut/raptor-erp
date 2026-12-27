'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Gauge, Cpu, CalendarRange, QrCode, AlertTriangle, ArrowRight, Search } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, PageHeader, Tabs } from '@/components/ui/primitives';

interface WorkCenter { id: string; code: string; name: string; status: string; current_operator: string | null; target_qty: string; produced_qty: string; scrap_qty: string; }
interface OeeData { factory: { availability_pct: number; performance_pct: number; quality_pct: number; oee_pct: number }; machines: { code: string; name: string; downtime_min: number; metrics: { availability_pct: number; performance_pct: number; quality_pct: number; oee_pct: number } }[]; }
interface PredictiveData { total_cost: string; schedules: { id: string; equipment_name: string; interval_days: number; estimated_cost: string; status: string }[]; sensors: { id: string; equipment_name: string; metric_name: string; metric_value: string; threshold_high: string; risk_score: number }[]; }
interface PlanningData { schedules: { id: string; work_center_code: string; work_order_no: string; product_name: string; planned_qty: string; load_pct: number; status: string }[]; bottleneck_count: number; }
interface TraceLot { id: string; lot_code: string; lot_type: string; entity_name: string; supplier_name?: string | null; work_center?: string | null; operator_name?: string | null; qc_status: string; warehouse_code?: string | null; customer_name?: string | null; qr_payload?: string | null; }
interface TraceGraph { root: TraceLot; upstream: TraceLot[]; downstream: TraceLot[]; qr_payload: string | null; }

export default function IndustrialPage() {
  const qc = useQueryClient();
  const { locale, currency, showToast } = useRaptor();
  const [tab, setTab] = useState('mes');
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t && ['mes', 'oee', 'predictive', 'planning', 'traceability'].includes(t)) setTab(t);
  }, []);
  const [lotQuery, setLotQuery] = useState('LOT-WO-401');
  const [sensorForm, setSensorForm] = useState({ equipment_name: 'BOSB-PRES-01', metric_name: 'vibration_mm_s', metric_value: '9.4', threshold_high: '8.0' });

  const { data: wcs = [] } = useQuery({ queryKey: ['ind-wcs'], queryFn: () => apiFetch<WorkCenter[]>('/industrial/work-centers') });
  const { data: oee } = useQuery({ queryKey: ['ind-oee'], queryFn: () => apiFetch<OeeData>('/industrial/oee') });
  const { data: pred } = useQuery({ queryKey: ['ind-pred'], queryFn: () => apiFetch<PredictiveData>('/industrial/predictive') });
  const { data: plan } = useQuery({ queryKey: ['ind-plan'], queryFn: () => apiFetch<PlanningData>('/industrial/planning') });
  const { data: graph, refetch: refetchGraph } = useQuery({
    queryKey: ['ind-trace', lotQuery],
    queryFn: () => apiFetch<TraceGraph>(`/industrial/traceability/graph/${encodeURIComponent(lotQuery)}`),
    retry: false,
  });

  const ingestSensor = useMutation({
    mutationFn: () => apiFetch<{ risk_score: number }>('/industrial/sensors', {
      method: 'POST',
      body: JSON.stringify({ ...sensorForm, metric_value: Number(sensorForm.metric_value), threshold_high: Number(sensorForm.threshold_high) }),
    }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['ind-pred'] });
      qc.invalidateQueries({ queryKey: ['notifications-feed'] });
      showToast(res.risk_score >= 80 ? `Sensör alındı — YÜKSEK RİSK (%${res.risk_score})! Otomatik bakım uyarısı oluşturuldu.` : `Sensör verisi kaydedildi (Risk: %${res.risk_score}).`);
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Endüstriyel Zekâ — MES, OEE, Planlama & İzlenebilirlik"
        subtitle="Bursa OSB akıllı fabrika katmanı: canlı hat takibi, OEE, kestirimci bakım, Gantt kapasite ve uçtan uca QR lot soyağacı."
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'mes', label: 'MES Canlı Saha' },
        { key: 'oee', label: 'OEE Analizi' },
        { key: 'predictive', label: 'Kestirimci Bakım' },
        { key: 'planning', label: `Gantt Planlama (${plan?.bottleneck_count ?? 0} Darboğaz)` },
        { key: 'traceability', label: 'İzlenebilirlik (QR)' },
      ]} />

      {tab === 'mes' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {wcs.map((wc) => {
            const pct = Math.min(100, Math.round((Number(wc.produced_qty) / Math.max(1, Number(wc.target_qty))) * 100));
            return (
              <Card key={wc.id} className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-mono text-xs font-bold text-[#1b4327] dark:text-[#a3e635] flex items-center gap-1.5">
                    <Activity className="w-4 h-4" /> {wc.code}
                  </div>
                  <Badge tone={wc.status === 'RUNNING' ? 'green' : 'amber'}>{wc.status}</Badge>
                </div>
                <div className="font-bold text-sm">{wc.name}</div>
                <div className="text-xs text-slate-500">Operatör: {wc.current_operator || '—'}</div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-mono">
                    <span>Üretim: {wc.produced_qty} / {wc.target_qty}</span>
                    <span>%{pct}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-[#1b2f1e] overflow-hidden">
                    <div className="h-full bg-[#1b4327] dark:bg-[#a3e635]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <div className="text-[11px] text-amber-700 dark:text-amber-400 font-semibold">Fire / Hurda: {wc.scrap_qty} adet</div>
              </Card>
            );
          })}
        </div>
      )}

      {tab === 'oee' && oee && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { l: 'Kullanılabilirlik (A)', v: `${oee.factory.availability_pct}%` },
              { l: 'Performans (P)', v: `${oee.factory.performance_pct}%` },
              { l: 'Kalite (Q)', v: `${oee.factory.quality_pct}%` },
              { l: 'Bileşik OEE', v: `${oee.factory.oee_pct}%` },
            ].map((k) => (
              <Card key={k.l} className="p-4">
                <div className="text-xs text-slate-500 flex items-center gap-1"><Gauge className="w-3.5 h-3.5 text-[#a3e635]" /> {k.l}</div>
                <div className="text-2xl font-extrabold font-mono text-slate-900 dark:text-white mt-1">{k.v}</div>
              </Card>
            ))}
          </div>
          <Card className="p-5 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={oee.machines.map((m) => ({ name: m.code, OEE: m.metrics.oee_pct, Kalite: m.metrics.quality_pct }))}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="OEE" fill="#1b4327" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Kalite" fill="#a3e635" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>
        </div>
      )}

      {tab === 'predictive' && (
        <div className="space-y-4">
          <Card className="p-4 grid grid-cols-1 sm:grid-cols-5 gap-2">
            <Input value={sensorForm.equipment_name} onChange={(e) => setSensorForm((f) => ({ ...f, equipment_name: e.target.value }))} placeholder="Makine" />
            <Input value={sensorForm.metric_name} onChange={(e) => setSensorForm((f) => ({ ...f, metric_name: e.target.value }))} placeholder="Metrik" />
            <Input type="number" value={sensorForm.metric_value} onChange={(e) => setSensorForm((f) => ({ ...f, metric_value: e.target.value }))} placeholder="Değer" />
            <Input type="number" value={sensorForm.threshold_high} onChange={(e) => setSensorForm((f) => ({ ...f, threshold_high: e.target.value }))} placeholder="Üst eşik" />
            <Button onClick={() => ingestSensor.mutate()}><Cpu className="w-3.5 h-3.5" /> Sensör Gönder</Button>
          </Card>
          <div className="text-xs font-bold text-slate-500">Toplam Bakım Maliyeti: <span className="font-mono text-slate-900 dark:text-white">{formatMoney(pred?.total_cost, currency, locale)}</span></div>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-xs">
              <thead className="bg-slate-50 dark:bg-[#131a15] text-slate-500"><tr><th className="p-3 text-left">Makine</th><th className="p-3 text-left">Sensör</th><th className="p-3 text-right">Değer / Eşik</th><th className="p-3 text-right">Arıza Riski</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1f2b22]">
                {(pred?.sensors ?? []).map((s) => (
                  <tr key={s.id}>
                    <td className="p-3 font-mono font-bold">{s.equipment_name}</td>
                    <td className="p-3">{s.metric_name}</td>
                    <td className="p-3 text-right font-mono">{s.metric_value} / {s.threshold_high}</td>
                    <td className="p-3 text-right"><Badge tone={s.risk_score >= 80 ? 'red' : s.risk_score >= 60 ? 'amber' : 'green'}>%{s.risk_score}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === 'planning' && (
        <Card className="p-5 space-y-3">
          <div className="text-sm font-bold flex items-center gap-2"><CalendarRange className="w-4 h-4 text-[#1b4327] dark:text-[#a3e635]" /> Gantt Kapasite &amp; Darboğaz Analizi</div>
          {(plan?.schedules ?? []).map((s) => (
            <div key={s.id} className="space-y-1">
              <div className="flex flex-wrap items-center justify-between text-xs gap-2">
                <div className="font-semibold">
                  <span className="font-mono text-[#1b4327] dark:text-[#a3e635] mr-2">{s.work_center_code}</span>
                  {s.work_order_no} — {s.product_name}
                </div>
                <div className="flex items-center gap-2">
                  {s.load_pct >= 90 && <Badge tone="red"><AlertTriangle className="w-3 h-3 inline mr-1" />DARBOĞAZ</Badge>}
                  <span className="font-mono font-bold">%{s.load_pct}</span>
                </div>
              </div>
              <div className="h-6 rounded-xl bg-slate-100 dark:bg-[#0e140f] overflow-hidden p-0.5">
                <div
                  className={`h-full rounded-lg flex items-center px-2 text-[10px] font-bold text-white ${s.load_pct >= 90 ? 'bg-red-600' : 'bg-[#1b4327]'}`}
                  style={{ width: `${Math.min(100, s.load_pct)}%` }}
                >
                  {s.planned_qty} adet
                </div>
              </div>
            </div>
          ))}
        </Card>
      )}

      {tab === 'traceability' && (
        <div className="space-y-4">
          <Card className="p-4 flex gap-2">
            <Input value={lotQuery} onChange={(e) => setLotQuery(e.target.value)} placeholder="Lot kodu (örn. LOT-WO-401)" className="font-mono flex-1" />
            <Button onClick={() => refetchGraph()}><Search className="w-3.5 h-3.5" /> Soyağacı Getir</Button>
          </Card>

          {graph && (
            <Card className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm flex items-center gap-2"><QrCode className="w-4 h-4 text-[#a3e635]" /> Uçtan Uca Lot İzlenebilirlik Zinciri</div>
                <Badge tone="lime">{graph.qr_payload}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {[...graph.upstream, graph.root, ...graph.downstream].map((lot, idx, arr) => (
                  <React.Fragment key={lot.id}>
                    <div className={`p-3.5 rounded-2xl border-2 min-w-[180px] ${lot.id === graph.root.id ? 'border-[#a3e635] bg-[#111612] text-white' : 'border-slate-200 dark:border-[#243227] bg-slate-50 dark:bg-[#0e140f]'}`}>
                      <div className="text-[10px] font-mono opacity-70">{lot.lot_type}</div>
                      <div className="text-xs font-extrabold font-mono mt-0.5">{lot.lot_code}</div>
                      <div className="text-[11px] mt-1">{lot.entity_name}</div>
                      {lot.supplier_name && <div className="text-[10px] opacity-70">Tedarikçi: {lot.supplier_name}</div>}
                      {lot.operator_name && <div className="text-[10px] opacity-70">Op: {lot.operator_name}</div>}
                      {lot.customer_name && <div className="text-[10px] opacity-70">Müşteri: {lot.customer_name}</div>}
                      <div className="mt-1.5"><Badge tone="green">QC: {lot.qc_status}</Badge></div>
                    </div>
                    {idx < arr.length - 1 && <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />}
                  </React.Fragment>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
