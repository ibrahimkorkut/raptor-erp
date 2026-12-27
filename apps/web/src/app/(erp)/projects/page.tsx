'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ChevronRight, Clock } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useRaptor } from '@/lib/store';
import { OdooChatterButton } from '@/components/odoo/OdooChatter';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Tabs, statusTone } from '@/components/ui/primitives';

interface Project { id: string; code: string; name: string; customer_name: string | null; manager_name: string | null; status: string; budget: string; currency: string; deadline: string | null }
interface Task { id: string; project_id: string; project_name: string; title: string; assignee_name: string | null; stage: string; priority: string; planned_hours: string; logged_hours: string }
interface Timesheet { id: string; project_name: string; task_title: string | null; employee_name: string; work_date: string; hours: string; description: string; billable: boolean }

const STAGES = ['BACKLOG', 'IN_PROGRESS', 'REVIEW', 'DONE'] as const;

export default function ProjectsPage() {
  const qc = useQueryClient();
  const { locale, showToast } = useRaptor();
  const [tab, setTab] = useState('kanban');
  const [taskModal, setTaskModal] = useState(false);
  const [tsModal, setTsModal] = useState(false);
  const [taskForm, setTaskForm] = useState({ project_id: '', title: '', assignee_name: '', planned_hours: '8' });
  const [tsForm, setTsForm] = useState({ project_id: '', task_id: '', employee_name: 'Ahmet Yılmaz', hours: '2', description: '' });

  const { data: projects = [] } = useQuery({ queryKey: ['prj-list'], queryFn: () => apiFetch<Project[]>('/projects') });
  const { data: tasks = [] } = useQuery({ queryKey: ['prj-tasks'], queryFn: () => apiFetch<Task[]>('/projects/tasks') });
  const { data: timesheets = [] } = useQuery({ queryKey: ['prj-ts'], queryFn: () => apiFetch<Timesheet[]>('/projects/timesheets') });

  const moveStage = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      apiFetch(`/projects/tasks/${id}/stage`, { method: 'PATCH', body: JSON.stringify({ stage }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['prj-tasks'] }); showToast('Görev aşaması güncellendi.'); },
  });

  const addTask = useMutation({
    mutationFn: () => apiFetch('/projects/tasks', {
      method: 'POST',
      body: JSON.stringify({ ...taskForm, planned_hours: Number(taskForm.planned_hours) }),
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['prj-tasks'] }); setTaskModal(false); showToast('Görev eklendi.'); },
  });

  const addTs = useMutation({
    mutationFn: () => apiFetch('/projects/timesheets', {
      method: 'POST',
      body: JSON.stringify({ ...tsForm, task_id: tsForm.task_id || null, hours: Number(tsForm.hours) }),
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['prj-ts'] });
      qc.invalidateQueries({ queryKey: ['prj-tasks'] });
      setTsModal(false);
      showToast('Zaman çizelgesi kaydedildi.');
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Projeler, Görevler & Zaman Çizelgesi"
        subtitle="Odoo Project tarzı Kanban görev panosu, planlanan/gerçekleşen saat takibi ve Chatter entegrasyonu."
        actions={
          <>
            <OdooChatterButton entityType="project" />
            <Button variant="secondary" onClick={() => setTsModal(true)}><Clock className="w-3.5 h-3.5" /> Efor Gir</Button>
            <Button onClick={() => setTaskModal(true)}><Plus className="w-3.5 h-3.5" /> Yeni Görev</Button>
          </>
        }
      />

      <Tabs active={tab} onChange={setTab} items={[
        { key: 'kanban', label: `Görev Kanban (${tasks.length})` },
        { key: 'projects', label: `Projeler (${projects.length})` },
        { key: 'timesheets', label: `Timesheets (${timesheets.length})` },
      ]} />

      {tab === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {STAGES.map((stage, idx) => {
            const col = tasks.filter((t) => t.stage === stage);
            return (
              <div key={stage} className="rounded-2xl bg-slate-100/70 dark:bg-[#0e140f] border border-slate-200/70 dark:border-[#1f2b22] p-3 space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <Badge tone={statusTone(stage)}>{stage}</Badge>
                  <span className="text-[11px] font-mono font-bold text-slate-500">{col.length}</span>
                </div>
                {col.map((t) => (
                  <Card key={t.id} className="p-3.5 space-y-2">
                    <div className="text-[10px] font-mono text-slate-400">{t.project_name}</div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{t.title}</div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{t.assignee_name || 'Atanmadı'}</span>
                      <span className="font-mono font-semibold text-[#1b4327] dark:text-[#a3e635]">{t.logged_hours}/{t.planned_hours}h</span>
                    </div>
                    {idx < STAGES.length - 1 && (
                      <button
                        onClick={() => moveStage.mutate({ id: t.id, stage: STAGES[idx + 1] })}
                        className="w-full py-1 rounded-lg bg-slate-100 dark:bg-[#1a241d] hover:bg-[#1b4327] hover:text-white text-[10px] font-bold flex items-center justify-center gap-1 transition"
                      >
                        {STAGES[idx + 1]} <ChevronRight className="w-3 h-3" />
                      </button>
                    )}
                  </Card>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'projects' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {projects.map((p) => (
            <Card key={p.id} className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[#1b4327] dark:text-[#a3e635]">{p.code}</span>
                <Badge tone={statusTone(p.status)}>{p.status}</Badge>
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">{p.name}</div>
              <div className="text-xs text-slate-500">{p.customer_name} · Lider: {p.manager_name}</div>
              <div className="flex items-center justify-between pt-2 text-xs">
                <span className="font-mono font-bold">{formatMoney(p.budget, p.currency, locale)}</span>
                <span className="text-slate-400">Termin: {formatDate(p.deadline, locale)}</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === 'timesheets' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-[#1f2b22]">
                <th className="p-3.5">Tarih</th>
                <th className="p-3.5">Proje</th>
                <th className="p-3.5">Çalışan</th>
                <th className="p-3.5">Açıklama</th>
                <th className="p-3.5 text-right">Saat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1a241d]">
              {timesheets.map((ts) => (
                <tr key={ts.id}>
                  <td className="p-3.5 text-slate-500">{formatDate(ts.work_date, locale)}</td>
                  <td className="p-3.5 font-semibold">{ts.project_name}</td>
                  <td className="p-3.5">{ts.employee_name}</td>
                  <td className="p-3.5">{ts.description}</td>
                  <td className="p-3.5 text-right font-mono font-bold text-[#1b4327] dark:text-[#a3e635]">{ts.hours}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={taskModal} title="Yeni Görev Oluştur" onClose={() => setTaskModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addTask.mutate(); }} className="space-y-3">
          <Select required value={taskForm.project_id} onChange={(e) => setTaskForm({ ...taskForm, project_id: e.target.value })}>
            <option value="">Proje Seçin</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Input required placeholder="Görev başlığı" value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input placeholder="Atanan kişi" value={taskForm.assignee_name} onChange={(e) => setTaskForm({ ...taskForm, assignee_name: e.target.value })} />
            <Input type="number" placeholder="Plan saat" value={taskForm.planned_hours} onChange={(e) => setTaskForm({ ...taskForm, planned_hours: e.target.value })} />
          </div>
          <Button type="submit" className="w-full">Kaydet</Button>
        </form>
      </Modal>

      <Modal open={tsModal} title="Timesheet Efor Kaydı" onClose={() => setTsModal(false)}>
        <form onSubmit={(e) => { e.preventDefault(); addTs.mutate(); }} className="space-y-3">
          <Select required value={tsForm.project_id} onChange={(e) => setTsForm({ ...tsForm, project_id: e.target.value })}>
            <option value="">Proje Seçin</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select value={tsForm.task_id} onChange={(e) => setTsForm({ ...tsForm, task_id: e.target.value })}>
            <option value="">Görev (opsiyonel)</option>
            {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input required placeholder="Çalışan" value={tsForm.employee_name} onChange={(e) => setTsForm({ ...tsForm, employee_name: e.target.value })} />
            <Input type="number" step="0.5" required placeholder="Saat" value={tsForm.hours} onChange={(e) => setTsForm({ ...tsForm, hours: e.target.value })} />
          </div>
          <Input required placeholder="Yapılan iş açıklaması" value={tsForm.description} onChange={(e) => setTsForm({ ...tsForm, description: e.target.value })} />
          <Button type="submit" className="w-full">Efor Kaydet</Button>
        </form>
      </Modal>
    </div>
  );
}
