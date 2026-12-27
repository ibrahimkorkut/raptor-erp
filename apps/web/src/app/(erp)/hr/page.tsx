'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X, Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs, statusTone } from '@/components/ui/primitives';

interface Emp { id: string; employee_no: string; full_name: string; email: string | null; department_name: string | null; hire_date: string; base_salary: string; currency: string; shift_code: string; status: string }
interface Leave { id: string; employee_name: string; leave_type: string; start_date: string; end_date: string; days: string; status: string; reason: string | null }
interface Dept { id: string; code: string; name: string }

export default function HrPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('employees');
  const [empModal, setEmpModal] = useState(false);
  const [empForm, setEmpForm] = useState({ employee_no: '', full_name: '', email: '', department_id: '', base_salary: '55000', shift_code: 'DAY_08_17' });

  const { data: employees = [] } = useQuery({ queryKey: ['hr-emp'], queryFn: () => apiFetch<Emp[]>('/hr/employees') });
  const { data: leaves = [] } = useQuery({ queryKey: ['hr-leaves'], queryFn: () => apiFetch<Leave[]>('/hr/leaves') });
  const { data: depts = [] } = useQuery({ queryKey: ['hr-depts'], queryFn: () => apiFetch<Dept[]>('/hr/departments') });

  const addEmp = useMutation({
    mutationFn: () => apiFetch('/hr/employees', {
      method: 'POST',
      body: JSON.stringify({ ...empForm, base_salary: Number(empForm.base_salary), department_id: empForm.department_id || null }),
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hr-emp'] }); setEmpModal(false); showToast('Personel kaydı eklendi.'); },
    onError: (e: Error) => showToast(e.message, 'err'),
  });

  const decide = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'APPROVED' | 'REJECTED' }) =>
      apiFetch(`/hr/leaves/${id}/decision`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hr-leaves'] });
      qc.invalidateQueries({ queryKey: ['dashboard-overview'] });
      showToast('İzin talebi sonuçlandırıldı.');
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="İnsan Kaynakları & Vardiya (HR)"
        subtitle="Personel sicil, vardiya düzeni (A/B/Gündüz), bordroya hazır maaş yapısı ve izin onay akışı."
        actions={<Button onClick={() => setEmpModal(true)}><Plus className="w-3.5 h-3.5" /> Personel Ekle</Button>}
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'employees', label: `Personel (${employees.length})` },
        { key: 'leaves', label: `İzin Talepleri (${leaves.length})` },
        { key: 'departments', label: `Departmanlar (${depts.length})` },
      ]} />

      {tab === 'employees' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Sicil</th>
                <th className="p-3.5">Ad Soyad</th>
                <th className="p-3.5">Departman</th>
                <th className="p-3.5">Vardiya</th>
                <th className="p-3.5 text-right">Brüt Maaş</th>
                <th className="p-3.5">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {employees.map((e) => (
                <tr key={e.id}>
                  <td className="p-3.5 font-mono font-bold">{e.employee_no}</td>
                  <td className="p-3.5 font-semibold">{e.full_name}</td>
                  <td className="p-3.5 text-slate-500">{e.department_name || '—'}</td>
                  <td className="p-3.5"><Badge tone="blue">{e.shift_code}</Badge></td>
                  <td className="p-3.5 text-right font-mono">{formatMoney(e.base_salary, e.currency, locale)}</td>
                  <td className="p-3.5"><Badge tone={statusTone(e.status)}>{e.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'leaves' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Personel</th>
                <th className="p-3.5">Tür</th>
                <th className="p-3.5">Tarih Aralığı</th>
                <th className="p-3.5">Gün</th>
                <th className="p-3.5">Durum</th>
                <th className="p-3.5 text-right">Onay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {leaves.map((l) => (
                <tr key={l.id}>
                  <td className="p-3.5 font-semibold">{l.employee_name}</td>
                  <td className="p-3.5"><Badge tone="neutral">{l.leave_type}</Badge></td>
                  <td className="p-3.5 text-slate-500">{formatDate(l.start_date, locale)} → {formatDate(l.end_date, locale)}</td>
                  <td className="p-3.5 font-mono font-bold">{l.days}</td>
                  <td className="p-3.5"><Badge tone={statusTone(l.status)}>{l.status}</Badge></td>
                  <td className="p-3.5 text-right space-x-1 whitespace-nowrap">
                    {l.status === 'PENDING' && (
                      <>
                        <Button size="sm" onClick={() => decide.mutate({ id: l.id, status: 'APPROVED' })}><Check className="w-3 h-3" /> Onayla</Button>
                        <Button size="sm" variant="danger" onClick={() => decide.mutate({ id: l.id, status: 'REJECTED' })}><X className="w-3 h-3" /> Reddet</Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'departments' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {depts.map((d) => (
            <Card key={d.id} className="p-5">
              <div className="font-mono text-xs font-bold text-[#1b4327] dark:text-[#a3e635]">{d.code}</div>
              <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">{d.name}</div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={empModal} title="Yeni Personel Kaydı" onClose={() => setEmpModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addEmp.mutate(); }} className="space-y-3">
          <Input required placeholder="Sicil No (örn. EMP-205)" value={empForm.employee_no} onChange={(e) => setEmpForm({ ...empForm, employee_no: e.target.value })} />
          <Input required placeholder="Ad Soyad" value={empForm.full_name} onChange={(e) => setEmpForm({ ...empForm, full_name: e.target.value })} />
          <Input type="email" placeholder="E-Posta" value={empForm.email} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} />
          <Select value={empForm.department_id} onChange={(e) => setEmpForm({ ...empForm, department_id: e.target.value })}>
            <option value="">Departman Seçin</option>
            {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input type="number" required placeholder="Maaş" value={empForm.base_salary} onChange={(e) => setEmpForm({ ...empForm, base_salary: e.target.value })} />
            <Select value={empForm.shift_code} onChange={(e) => setEmpForm({ ...empForm, shift_code: e.target.value })}>
              <option value="DAY_08_17">DAY_08_17</option>
              <option value="SHIFT_A_07_15">SHIFT_A_07_15</option>
              <option value="SHIFT_B_15_23">SHIFT_B_15_23</option>
            </Select>
          </div>
          <Button type="submit" className="w-full">Kaydet</Button>
        </form>
      </Modal>
    </div>
  );
}
