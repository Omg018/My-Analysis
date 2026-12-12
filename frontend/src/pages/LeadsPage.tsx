import React, { useEffect, useState } from 'react';
import { CalendarClock, Check, Plus } from 'lucide-react';
import { ClientsPage } from './ClientsPage';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';

export function LeadsPage() {
  const { notify } = useApp();
  const [followUps, setFollowUps] = useState<any[]>([]);
  const [clients, setClients] = useState<{ id: string; companyName: string }[]>([]);
  const [employees, setEmployees] = useState<{ id: string; fullName: string }[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    clientId: '',
    type: 'FOLLOW_UP',
    title: '',
    dueDate: new Date().toISOString().slice(0, 10),
    priority: 'HIGH',
    assignedToId: '',
  });

  const loadFollowUps = () => {
    apiRequest<any[]>('/clients/follow-ups/list?status=PENDING').then(setFollowUps).catch(() => {});
  };

  useEffect(() => {
    loadFollowUps();
    apiRequest<{ items: { id: string; companyName: string }[] }>('/clients').then((r) => setClients(r.items)).catch(() => {});
    apiRequest<{ id: string; fullName: string }[]>('/employees').then(setEmployees).catch(() => {});
  }, []);

  const markDone = async (id: string) => {
    await apiRequest(`/clients/follow-ups/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    notify('Follow-up marked completed');
    loadFollowUps();
  };

  const createFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest(`/clients/${form.clientId}/follow-ups`, {
      method: 'POST',
      body: JSON.stringify({ ...form, assignedToId: form.assignedToId || null }),
    });
    notify('Follow-up reminder scheduled');
    setModalOpen(false);
    loadFollowUps();
  };

  const now = new Date();

  return (
    <div className="space-y-6">
      <ClientsPage leadsOnly />

      {/* Follow-up & Retention Queue */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-brand-600" />
            <h2 className="text-base font-bold">Follow-ups, Demos & Retention Reminders</h2>
          </div>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" /> Schedule Reminder
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {followUps.length === 0 ? (
            <p className="text-slate-400">No pending follow-ups.</p>
          ) : (
            followUps.map((f) => {
              const isOverdue = new Date(f.dueDate) < now;
              return (
                <div
                  key={f.id}
                  className={`p-3.5 rounded-xl border ${
                    isOverdue
                      ? 'border-red-300 bg-red-50/60 dark:border-red-800 dark:bg-red-950/20'
                      : 'border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950/50'
                  }`}
                >
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <p className="font-semibold">{f.title}</p>
                      <p className="text-slate-500 mt-0.5">{f.client?.companyName} • {f.client?.primaryMobile}</p>
                      <p className={`mt-1 font-medium ${isOverdue ? 'text-red-600' : 'text-slate-500'}`}>
                        {isOverdue ? 'OVERDUE: ' : 'Due: '}
                        {new Date(f.dueDate).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                    <button
                      onClick={() => markDone(f.id)}
                      title="Complete"
                      className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <StatusBadge status={f.priority} />
                    <span className="text-[11px] text-slate-400">{f.assignedTo?.fullName || 'Unassigned'}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Schedule CRM Follow-up">
        <form onSubmit={createFollowUp} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Client / Lead *</label>
            <select required value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              <option value="">Select Client / Lead</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Type</label>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['FOLLOW_UP', 'MEETING', 'DEMO', 'QUOTATION', 'PAYMENT', 'LICENSE_EXPIRY', 'MAINTENANCE'].map((t) => (
                  <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Priority</label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>
          <input required placeholder="Reminder Title *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          <div className="grid grid-cols-2 gap-3">
            <input type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            <select value={form.assignedToId} onChange={(e) => setForm({ ...form, assignedToId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
              <option value="">Assign Employee</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">Schedule</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

