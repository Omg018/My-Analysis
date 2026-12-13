import React, { useEffect, useState } from 'react';
import { Plus, LayoutGrid, List, Printer, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PrintDocumentModal, PrintDocumentPayload } from '../components/print/PrintDocumentModal';

const PROJECT_STATUSES = [
  'PLANNING', 'DESIGN', 'DEVELOPMENT', 'TESTING', 'CLIENT_REVIEW', 'DEPLOYMENT', 'COMPLETED', 'ON_HOLD',
];

export function ProjectsPage() {
  const { formatMoney, notify } = useApp();
  const { user } = useAuth();
  const [projects, setProjects] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [modalOpen, setModalOpen] = useState(false);
  const [taskModal, setTaskModal] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintDocumentPayload | null>(null);

  const [form, setForm] = useState({ name: '', clientId: '', projectValue: 50000, deadline: '', projectManagerId: '', status: 'PLANNING' });
  const [taskForm, setTaskForm] = useState({ title: '', assignedToId: '', priority: 'MEDIUM' });

  // Current user is always assignable ("Me"), even if their account has no employee profile yet.
  const assignable = user
    ? [
        { id: user.employeeId || 'me', fullName: `${user.fullName} (Me)` },
        ...employees.filter((e) => e.id !== user.employeeId),
      ]
    : employees;

  const load = () => apiRequest<any[]>('/projects').then(setProjects);

  useEffect(() => {
    load();
    apiRequest<{ items: any[] }>('/clients').then((r) => setClients(r.items)).catch(() => {});
    apiRequest<any[]>('/employees').then(setEmployees).catch(() => {});
  }, []);

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/projects', {
      method: 'POST',
      body: JSON.stringify({
        ...form,
        projectValue: Number(form.projectValue),
        projectManagerId: form.projectManagerId || null,
        deadline: form.deadline || null,
      }),
    });
    notify('Project created');
    setModalOpen(false);
    load();
  };

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskModal) return;
    await apiRequest(`/projects/${taskModal}/tasks`, {
      method: 'POST',
      body: JSON.stringify({ ...taskForm, assignedToId: taskForm.assignedToId || null }),
    });
    notify('Task added');
    setTaskModal(null);
    setTaskForm({ title: '', assignedToId: '', priority: 'MEDIUM' });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Projects, Tasks & Profitability</h1>
          <p className="text-xs text-slate-500">Kanban & List tracking with milestones, task completion, expenses & net project profit.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900 p-0.5 text-xs">
            <button onClick={() => setView('kanban')} className={`px-3 py-1.5 rounded-md inline-flex items-center gap-1 ${view === 'kanban' ? 'bg-brand-600 text-white' : ''}`}>
              <LayoutGrid className="w-3.5 h-3.5" /> Kanban
            </button>
            <button onClick={() => setView('list')} className={`px-3 py-1.5 rounded-md inline-flex items-center gap-1 ${view === 'list' ? 'bg-brand-600 text-white' : ''}`}>
              <List className="w-3.5 h-3.5" /> List
            </button>
          </div>
          <button onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold">
            <Plus className="w-4 h-4" /> New Project
          </button>
        </div>
      </div>

      {view === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {PROJECT_STATUSES.map((st) => {
            const colProjects = projects.filter((p) => p.status === st);
            return (
              <div key={st} className="w-72 shrink-0 bg-slate-100/70 dark:bg-navy-900/60 border border-slate-200 dark:border-navy-800 rounded-xl p-3 space-y-3">
                <div className="flex justify-between items-center text-xs font-bold text-slate-600 dark:text-slate-300">
                  <span>{st.replace(/_/g, ' ')}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white dark:bg-navy-800">{colProjects.length}</span>
                </div>
                {colProjects.map((p) => (
                  <div key={p.id} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-lg p-3.5 text-xs space-y-2 shadow-sm">
                    <div className="flex justify-between items-start">
                      <span className="font-mono text-[10px] text-brand-600 font-semibold">{p.projectCode}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() =>
                            setPrintDoc({
                              docTitle: 'PROJECT STATUS REPORT',
                              docNumber: p.projectCode,
                              docDate: new Date().toLocaleDateString('en-IN'),
                              client: p.client,
                              columns: [{ header: 'Task' }, { header: 'Assigned To' }, { header: 'Status' }],
                              rows: p.tasks.map((t: any) => [t.title, t.assignedTo?.fullName || '-', t.status]),
                              totals: [
                                { label: 'Project Value', value: formatMoney(p.projectValue) },
                                { label: 'Expenses', value: formatMoney(p.projectExpenses) },
                                { label: 'Profitability', value: formatMoney(p.profitability), bold: true },
                              ],
                            })
                          }
                        >
                          <Printer className="w-3.5 h-3.5 text-slate-400 hover:text-brand-600" />
                        </button>
                        <button
                          onClick={async () => {
                            if (!confirm(`Delete project ${p.name}?`)) return;
                            await apiRequest(`/projects/${p.id}`, { method: 'DELETE' });
                            notify('Project moved to trash', 'info');
                            load();
                          }}
                          title="Delete Project"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-500" />
                        </button>
                      </div>
                    </div>
                    <p className="font-bold text-sm">{p.name}</p>
                    <p className="text-slate-400">{p.client?.companyName}</p>
                    <div className="flex justify-between">
                      <span>Value: <b>{formatMoney(p.projectValue)}</b></span>
                      <span className={p.profitability >= 0 ? 'text-emerald-600 font-semibold' : 'text-red-600 font-semibold'}>
                        Profit: {formatMoney(p.profitability)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 dark:bg-navy-800 rounded-full overflow-hidden">
                      <div className="h-full bg-brand-600" style={{ width: `${p.completionPercentage}%` }} />
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <select
                        value={p.status}
                        onChange={async (e) => {
                          await apiRequest(`/projects/${p.id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) });
                          load();
                        }}
                        className="text-[11px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-navy-700 bg-transparent"
                      >
                        {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                      </select>
                      <button onClick={() => setTaskModal(p.id)} className="text-[11px] text-brand-600 font-semibold hover:underline">
                        + Task ({p.tasks?.length || 0})
                      </button>
                    </div>
                    {p.tasks?.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 dark:border-navy-800 space-y-1">
                        {p.tasks.map((t: any) => (
                          <div key={t.id} className="flex items-center justify-between text-[11px]">
                            <span className={t.status === 'DONE' ? 'line-through text-slate-400' : ''}>{t.title}</span>
                            <button
                              onClick={async () => {
                                await apiRequest(`/projects/tasks/${t.id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ status: t.status === 'DONE' ? 'TODO' : 'DONE' }),
                                });
                                load();
                              }}
                              className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-navy-800"
                            >
                              {t.status}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-navy-950/60 border-b border-slate-200 dark:border-navy-700 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Code</th><th className="px-4 py-3">Project</th><th className="px-4 py-3">Client</th>
                <th className="px-4 py-3 text-right">Value</th><th className="px-4 py-3 text-right">Expenses</th><th className="px-4 py-3 text-right">Profit</th>
                <th className="px-4 py-3">Progress</th><th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {projects.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono font-semibold text-brand-600">{p.projectCode}</td>
                  <td className="px-4 py-3 font-semibold">{p.name}</td>
                  <td className="px-4 py-3">{p.client?.companyName}</td>
                  <td className="px-4 py-3 text-right">{formatMoney(p.projectValue)}</td>
                  <td className="px-4 py-3 text-right text-rose-600">{formatMoney(p.projectExpenses)}</td>
                  <td className="px-4 py-3 text-right font-bold text-emerald-600">{formatMoney(p.profitability)}</td>
                  <td className="px-4 py-3">{p.completionPercentage}%</td>
                  <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Project">
        <form onSubmit={createProject} className="space-y-3 text-xs">
          <input required placeholder="Project Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          <div className="grid grid-cols-2 gap-3">
            <select required value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              <option value="">Select Client *</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
            </select>
            <input type="number" placeholder="Project Value (₹)" value={form.projectValue} onChange={(e) => setForm({ ...form, projectValue: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <input type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <select value={form.projectManagerId} onChange={(e) => setForm({ ...form, projectManagerId: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              <option value="">Project Manager</option>
              {assignable.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">Create Project</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!taskModal} onClose={() => setTaskModal(null)} title="Add Project Task">
        <form onSubmit={addTask} className="space-y-3 text-xs">
          <input required placeholder="Task Title *" value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          <div className="grid grid-cols-2 gap-3">
            <select value={taskForm.assignedToId} onChange={(e) => setTaskForm({ ...taskForm, assignedToId: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              <option value="">Assign Developer</option>
              {assignable.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
            </select>
            <select value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTaskModal(null)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">Add Task</button>
          </div>
        </form>
      </Modal>

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}

