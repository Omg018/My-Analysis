import React, { useEffect, useState } from 'react';
import { CalendarClock, Check, Plus, Pencil, Trash2 } from 'lucide-react';
import { ClientsPage } from './ClientsPage';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';
import { SearchableSelect } from '../components/ui/SearchableSelect';

export function LeadsPage() {
  const { notify } = useApp();
  const [followUps, setFollowUps] = useState<any[]>([]);
  const [clients, setClients] = useState<{ id: string; companyName: string; clientCode?: string }[]>([]);
  const [employees, setEmployees] = useState<{ id: string; fullName: string }[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingFollowUpId, setEditingFollowUpId] = useState<string | null>(null);
  const [form, setForm] = useState({
    clientId: '',
    type: 'FOLLOW_UP',
    title: '',
    description: '',
    dueDate: new Date().toISOString().slice(0, 10),
    priority: 'HIGH',
    status: 'PENDING',
    assignedToId: '',
  });

  const loadFollowUps = () => {
    apiRequest<any[]>('/clients/follow-ups/list?status=PENDING').then(setFollowUps).catch(() => {});
  };

  useEffect(() => {
    loadFollowUps();
    apiRequest<{ items: { id: string; companyName: string; clientCode?: string }[] }>('/clients').then((r) => setClients(r.items)).catch(() => {});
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

  const openEdit = (f: any) => {
    setEditingFollowUpId(f.id);
    setForm({
      clientId: f.clientId,
      type: f.type,
      title: f.title,
      description: f.description || '',
      dueDate: new Date(f.dueDate).toISOString().slice(0, 10),
      priority: f.priority,
      status: f.status,
      assignedToId: f.assignedToId || '',
    });
    setModalOpen(true);
  };

  const saveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingFollowUpId) {
      await apiRequest(`/clients/follow-ups/${editingFollowUpId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          type: form.type,
          title: form.title,
          description: form.description,
          dueDate: form.dueDate,
          priority: form.priority,
          status: form.status,
          assignedToId: form.assignedToId || null,
        }),
      });
      notify('Follow-up updated');
    } else {
      await apiRequest(`/clients/${form.clientId}/follow-ups`, {
        method: 'POST',
        body: JSON.stringify({ ...form, assignedToId: form.assignedToId || null }),
      });
      notify('Follow-up reminder scheduled');
    }
    setEditingFollowUpId(null);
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
            onClick={() => {
              setEditingFollowUpId(null);
              setForm({
                clientId: '',
                type: 'FOLLOW_UP',
                title: '',
                description: '',
                dueDate: new Date().toISOString().slice(0, 10),
                priority: 'HIGH',
                status: 'PENDING',
                assignedToId: '',
              });
              setModalOpen(true);
            }}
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
                    <div className="flex items-center gap-1">
                      <button onClick={() => openEdit(f)} title="Edit Follow-up" className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-navy-800 text-slate-600">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={async () => {
                          if (!confirm('Delete this follow-up reminder?')) return;
                          await apiRequest(`/clients/follow-ups/${f.id}`, { method: 'DELETE' });
                          notify('Follow-up deleted', 'info');
                          loadFollowUps();
                        }}
                        title="Delete Follow-up"
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => markDone(f.id)}
                        title="Complete"
                        className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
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

      <Modal open={modalOpen} onClose={() => { setModalOpen(false); setEditingFollowUpId(null); }} title={editingFollowUpId ? 'Edit CRM Follow-up' : 'Schedule CRM Follow-up'}>
        <form onSubmit={saveFollowUp} className="space-y-3 text-xs">
          {!editingFollowUpId && (
            <SearchableSelect
              label="Client / Lead"
              required
              value={form.clientId}
              onChange={(v) => setForm({ ...form, clientId: v })}
              options={clients.map((c) => ({ value: c.id, label: c.companyName, subLabel: c.clientCode }))}
            />
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Reminder Type</label>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['FOLLOW_UP', 'MEETING', 'DEMO', 'QUOTATION', 'PAYMENT', 'LICENSE_EXPIRY', 'MAINTENANCE'].map((t) => (
                  <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Priority</label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Reminder Title *</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Notes / Description</label>
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Due Date *</label>
              <input type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <SearchableSelect
              label="Assigned Employee"
              value={form.assignedToId}
              onChange={(v) => setForm({ ...form, assignedToId: v })}
              emptyOptionLabel="Unassigned"
              options={employees.map((e) => ({ value: e.id, label: e.fullName }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">{editingFollowUpId ? 'Update Follow-up' : 'Schedule'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
