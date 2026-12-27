'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X, Plus, LogIn, LogOut as LogOutIcon, ChevronRight } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs, statusTone } from '@/components/ui/primitives';

interface Emp { id: string; employee_no: string; full_name: string; email: string | null; department_name: string | null; hire_date: string; base_salary: string; currency: string; shift_code: string; status: string }
interface Leave { id: string; employee_name: string; leave_type: string; start_date: string; end_date: string; days: string; status: string; reason: string | null }
interface Dept { id: string; code: string; name: string }
interface Expense { id: string; employee_name: string; category: string; description: string; amount: string; currency: string; expense_date: string; status: string }
interface Attendance { id: string; employee_name: string; check_in: string; check_out: string | null; worked_hours: string | null; location: string }
interface Applicant { id: string; full_name: string; job_title: string; email: string | null; source: string; expected_salary: string; stage: string }

const ATS_STAGES = ['NEW', 'INTERVIEW', 'OFFER', 'HIRED'] as const;

export default function HrPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('employees');
  const [empModal, setEmpModal] = useState(false);
  const [expModal, setExpModal] = useState(false);
  const [appModal, setAppModal] = useState(false);
  const [empForm, setEmpForm] = useState({ employee_no: '', full_name: '', email: '', department_id: '', base_salary: '55000', shift_code: 'DAY_08_17' });
  const [expForm, setExpForm] = useState({ employee_name: 'Ahmet Yılmaz', category: 'TRAVEL', description: '', amount: '1250' });
  const [appForm, setAppForm] = useState({ full_name: '', job_title: '', email: '', source: 'LINKEDIN', expected_salary: '60000' });

  const { data: employees = [] } = useQuery({ queryKey: ['hr-emp'], queryFn: () => apiFetch<Emp[]>('/hr/employees') });
  const { data: leaves = [] } = useQuery({ queryKey: ['hr-leaves'], queryFn: () => apiFetch<Leave[]>('/hr/leaves') });
  const { data: depts = [] } = useQuery({ queryKey: ['hr-depts'], queryFn: () => apiFetch<Dept[]>('/hr/departments') });
  const { data: expenses = [] } = useQuery({ queryKey: ['hr-expenses'], queryFn: () => apiFetch<Expense[]>('/hr/expenses') });
  const { data: attendance = [] } = useQuery({ queryKey: ['hr-att'], queryFn: () => apiFetch<Attendance[]>('/hr/attendance') });
  const { data: applicants = [] } = useQuery({ queryKey: ['hr-app'], queryFn: () => apiFetch<Applicant[]>('/hr/applicants') });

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

  const addExp = useMutation({
    mutationFn: () => apiFetch('/hr/expenses', { method: 'POST', body: JSON.stringify({ ...expForm, amount: Number(expForm.amount) }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hr-expenses'] }); setExpModal(false); setExpForm({ ...expForm, description: '' }); showToast('Masraf fişi eklendi.'); },
  });
  const decideExp = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'APPROVED' | 'REJECTED' }) =>
      apiFetch(`/hr/expenses/${id}/decision`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hr-expenses'] }); showToast('Masraf durumu güncellendi.'); },
  });
  const checkIn = useMutation({
    mutationFn: () => apiFetch('/hr/attendance/check-in', { method: 'POST', body: JSON.stringify({ employee_name: 'Ahmet Yılmaz (Genel Müdür)', location: 'BOSB Ana Fabrika' }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hr-att'] }); showToast('Giriş (Check-In) kaydedildi.'); },
  });
  const checkOut = useMutation({
    mutationFn: (id: string) => apiFetch(`/hr/attendance/${id}/check-out`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hr-att'] }); showToast('Çıkış (Check-Out) kaydedildi.'); },
  });
  const addApp = useMutation({
    mutationFn: () => apiFetch('/hr/applicants', { method: 'POST', body: JSON.stringify({ ...appForm, expected_salary: Number(appForm.expected_salary) }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hr-app'] }); setAppModal(false); setAppForm({ full_name: '', job_title: '', email: '', source: 'LINKEDIN', expected_salary: '60000' }); showToast('Aday ATS havuzuna eklendi.'); },
  });
  const moveApp = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      apiFetch(`/hr/applicants/${id}/stage`, { method: 'PATCH', body: JSON.stringify({ stage }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['hr-app'] }); showToast('Aday aşaması güncellendi.'); },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="İnsan Kaynakları, Masraf & İşe Alım"
        subtitle="Odoo HR, Expenses, Attendance & Recruitment: Personel sicil, vardiya, izin, masraf, puantaj ve ATS aday hunisi."
        actions={
          <>
            {tab === 'expenses' && <Button onClick={() => setExpModal(true)}><Plus className="w-3.5 h-3.5" /> Masraf Gir</Button>}
            {tab === 'attendance' && <Button onClick={() => checkIn.mutate()}><LogIn className="w-3.5 h-3.5" /> Giriş (Check-In)</Button>}
            {tab === 'recruitment' && <Button onClick={() => setAppModal(true)}><Plus className="w-3.5 h-3.5" /> Yeni Aday</Button>}
            {(tab === 'employees' || tab === 'leaves' || tab === 'departments') && (
              <Button onClick={() => setEmpModal(true)}><Plus className="w-3.5 h-3.5" /> Personel Ekle</Button>
            )}
          </>
        }
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'employees', label: `Personel (${employees.length})` },
        { key: 'leaves', label: `İzinler (${leaves.length})` },
        { key: 'expenses', label: `Masraflar (${expenses.length})` },
        { key: 'attendance', label: `Puantaj (${attendance.length})` },
        { key: 'recruitment', label: `İşe Alım ATS (${applicants.length})` },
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

      {tab === 'expenses' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Personel</th>
                <th className="p-3.5">Kategori</th>
                <th className="p-3.5">Açıklama</th>
                <th className="p-3.5 text-right">Tutar</th>
                <th className="p-3.5">Durum</th>
                <th className="p-3.5 text-right">Onay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {expenses.map((ex) => (
                <tr key={ex.id}>
                  <td className="p-3.5 font-semibold">{ex.employee_name}</td>
                  <td className="p-3.5"><Badge tone="blue">{ex.category}</Badge></td>
                  <td className="p-3.5">{ex.description}</td>
                  <td className="p-3.5 text-right font-mono font-bold">{formatMoney(ex.amount, ex.currency, locale)}</td>
                  <td className="p-3.5"><Badge tone={statusTone(ex.status)}>{ex.status}</Badge></td>
                  <td className="p-3.5 text-right space-x-1 whitespace-nowrap">
                    {ex.status === 'SUBMITTED' && (
                      <>
                        <Button size="sm" onClick={() => decideExp.mutate({ id: ex.id, status: 'APPROVED' })}><Check className="w-3 h-3" /> Onayla</Button>
                        <Button size="sm" variant="danger" onClick={() => decideExp.mutate({ id: ex.id, status: 'REJECTED' })}><X className="w-3 h-3" /> Reddet</Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'attendance' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22] bg-slate-50/70 dark:bg-[#0e140f]">
                <th className="p-3.5">Personel</th>
                <th className="p-3.5">Lokasyon</th>
                <th className="p-3.5">Giriş</th>
                <th className="p-3.5">Çıkış</th>
                <th className="p-3.5 text-right">Süre</th>
                <th className="p-3.5 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {attendance.map((a) => (
                <tr key={a.id}>
                  <td className="p-3.5 font-semibold">{a.employee_name}</td>
                  <td className="p-3.5 text-slate-500">{a.location}</td>
                  <td className="p-3.5 font-mono text-[11px]">{formatDate(a.check_in, locale)}</td>
                  <td className="p-3.5 font-mono text-[11px]">{a.check_out ? formatDate(a.check_out, locale) : '—'}</td>
                  <td className="p-3.5 text-right font-mono font-bold">{a.worked_hours ? `${a.worked_hours}h` : 'İçeride'}</td>
                  <td className="p-3.5 text-right whitespace-nowrap">
                    {!a.check_out && (
                      <Button size="sm" variant="secondary" onClick={() => checkOut.mutate(a.id)}><LogOutIcon className="w-3 h-3" /> Check-Out</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'recruitment' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {ATS_STAGES.map((stage, idx) => {
            const col = applicants.filter((a) => a.stage === stage);
            return (
              <div key={stage} className="rounded-2xl bg-slate-100/70 dark:bg-[#0e140f] border border-slate-200/70 dark:border-[#1f2b22] p-3 space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <Badge tone={statusTone(stage === 'HIRED' ? 'COMPLETED' : stage)}>{stage}</Badge>
                  <span className="text-[11px] font-mono font-bold text-slate-500">{col.length}</span>
                </div>
                {col.map((a) => (
                  <Card key={a.id} className="p-3.5 space-y-2">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{a.full_name}</div>
                    <div className="text-[11px] text-slate-500">{a.job_title}</div>
                    <div className="flex items-center justify-between text-[11px]">
                      <Badge tone="neutral">{a.source}</Badge>
                      <span className="font-mono font-bold text-[#1b4327] dark:text-[#a3e635]">{formatMoney(a.expected_salary, 'TRY', locale)}</span>
                    </div>
                    {idx < ATS_STAGES.length - 1 && (
                      <button
                        onClick={() => moveApp.mutate({ id: a.id, stage: ATS_STAGES[idx + 1] })}
                        className="w-full py-1 rounded-lg bg-slate-100 dark:bg-[#1a241d] hover:bg-[#1b4327] hover:text-white text-[10px] font-bold flex items-center justify-center gap-1 transition"
                      >
                        {ATS_STAGES[idx + 1]} <ChevronRight className="w-3 h-3" />
                      </button>
                    )}
                  </Card>
                ))}
              </div>
            );
          })}
        </div>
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
      <Modal open={expModal} title="Yeni Masraf Fişi" onClose={() => setExpModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addExp.mutate(); }} className="space-y-3">
          <Input required placeholder="Çalışan adı" value={expForm.employee_name} onChange={(e) => setExpForm({ ...expForm, employee_name: e.target.value })} />
          <Select value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}>
            <option value="TRAVEL">TRAVEL (Seyahat)</option>
            <option value="MEAL">MEAL (Yemek)</option>
            <option value="EQUIPMENT">EQUIPMENT (Ekipman)</option>
          </Select>
          <Input required placeholder="Açıklama" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} />
          <Input type="number" required placeholder="Tutar (TRY)" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} />
          <Button type="submit" className="w-full">Masraf Kaydet</Button>
        </form>
      </Modal>

      <Modal open={appModal} title="Yeni İş Adayı (ATS)" onClose={() => setAppModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addApp.mutate(); }} className="space-y-3">
          <Input required placeholder="Ad Soyad" value={appForm.full_name} onChange={(e) => setAppForm({ ...appForm, full_name: e.target.value })} />
          <Input required placeholder="Pozisyon (örn. Kalite Mühendisi)" value={appForm.job_title} onChange={(e) => setAppForm({ ...appForm, job_title: e.target.value })} />
          <Input type="email" placeholder="E-Posta" value={appForm.email} onChange={(e) => setAppForm({ ...appForm, email: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Select value={appForm.source} onChange={(e) => setAppForm({ ...appForm, source: e.target.value })}>
              <option value="LINKEDIN">LINKEDIN</option>
              <option value="REFERRAL">REFERRAL</option>
              <option value="CAREER_PAGE">CAREER_PAGE</option>
            </Select>
            <Input type="number" placeholder="Beklenen Maaş" value={appForm.expected_salary} onChange={(e) => setAppForm({ ...appForm, expected_salary: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Aday Ekle</Button>
        </form>
      </Modal>
    </div>
  );
}
