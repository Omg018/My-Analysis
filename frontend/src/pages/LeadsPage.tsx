import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarClock,
  Check,
  Plus,
  Pencil,
  Trash2,
  MessageCircle,
  CalendarCheck,
  Phone,
  ThumbsUp,
  ThumbsDown,
  Clock,
  Search,
} from 'lucide-react';
import { ClientsPage } from './ClientsPage';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import {
  WhatsAppFollowUpModal,
  QuickFollowUpTrackerModal,
  FollowUpClientTarget,
} from '../components/crm/WhatsAppFollowUpModal';

type FollowUpFilterTab = 'ALL_PENDING' | 'OVERDUE' | 'TODAY' | 'UPCOMING' | 'COMPLETED';

export function LeadsPage() {
  const { notify } = useApp();
  const [followUps, setFollowUps] = useState<any[]>([]);
  const [clients, setClients] = useState<{ id: string; companyName: string; clientCode?: string }[]>([]);
  const [employees, setEmployees] = useState<{ id: string; fullName: string }[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingFollowUpId, setEditingFollowUpId] = useState<string | null>(null);

  const [tab, setTab] = useState<FollowUpFilterTab>('ALL_PENDING');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [empFilter, setEmpFilter] = useState('');
  const [leadsRefreshKey, setLeadsRefreshKey] = useState(0);

  const [waState, setWaState] = useState<{ target: FollowUpClientTarget; followUpId: string } | null>(null);
  const [trackState, setTrackState] = useState<{ target: FollowUpClientTarget; followUpId: string } | null>(null);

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
    apiRequest<any[]>('/clients/follow-ups/list').then(setFollowUps).catch(() => {});
  };

  const refreshAll = () => {
    loadFollowUps();
    setLeadsRefreshKey((k) => k + 1);
  };

  useEffect(() => {
    loadFollowUps();
    apiRequest<{ items: { id: string; companyName: string; clientCode?: string }[] }>('/clients?limit=200')
      .then((r) => setClients(r.items))
      .catch(() => {});
    apiRequest<{ id: string; fullName: string }[]>('/employees').then(setEmployees).catch(() => {});
  }, []);

  const markDone = async (id: string) => {
    await apiRequest(`/clients/follow-ups/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    notify('Follow-up marked completed');
    refreshAll();
  };

  const snoozeDays = async (f: any, days: number) => {
    const nextDate = new Date();
    nextDate.setDate(nextDate.getDate() + days);
    const iso = nextDate.toISOString().slice(0, 10);
    await apiRequest(`/clients/follow-ups/${f.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ dueDate: iso, status: 'PENDING' }),
    });
    if (f.client?.id) {
      await apiRequest(`/clients/${f.client.id}/interactions`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'CALL',
          subject: `Follow-up Check (${f.title})`,
          outcome: `Rescheduled +${days}d`,
        }),
      }).catch(() => {});
    }
    notify(`Logged today's check-in & moved due date to ${nextDate.toLocaleDateString('en-IN')}`);
    refreshAll();
  };

  const quickSetInterest = async (f: any, interested: boolean) => {
    if (!f.client?.id) return;
    await apiRequest(`/clients/${f.client.id}/interactions`, {
      method: 'POST',
      body: JSON.stringify({
        type: 'CALL',
        subject: interested ? 'Follow-up: Client Interested' : 'Follow-up: Not Interested',
        outcome: interested ? 'Interested' : 'Not Interested',
        clientStatus: interested ? 'INTERESTED' : 'NOT_INTERESTED',
        completeFollowUpId: interested ? undefined : f.id,
      }),
    });
    notify(
      interested
        ? `${f.client.companyName} marked INTERESTED & follow-up date logged`
        : `${f.client.companyName} marked NOT INTERESTED & reminder closed`,
      interested ? 'success' : 'info'
    );
    refreshAll();
  };

  const quickLogToday = async (f: any) => {
    if (!f.client?.id) return;
    await apiRequest(`/clients/${f.client.id}/interactions`, {
      method: 'POST',
      body: JSON.stringify({
        type: 'CALL',
        subject: `Followed up: ${f.title}`,
        outcome: 'Followed up today',
      }),
    });
    notify(`Logged follow-up date (${new Date().toLocaleDateString('en-IN')}) for ${f.client.companyName}`);
    refreshAll();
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
    refreshAll();
  };

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);
  const todayDateStr = new Date().toDateString();

  const pendingList = followUps.filter((f) => f.status === 'PENDING');
  const overdueList = pendingList.filter((f) => new Date(f.dueDate) < todayStart);
  const dueTodayList = pendingList.filter((f) => {
    const d = new Date(f.dueDate);
    return d >= todayStart && d <= todayEnd;
  });
  const upcomingList = pendingList.filter((f) => new Date(f.dueDate) > todayEnd);
  const completedList = followUps.filter((f) => f.status === 'COMPLETED');

  const followedTodayCount = new Set(
    followUps
      .filter((f) =>
        (f.client?.interactions || []).some(
          (i: any) => new Date(i.interactionDate).toDateString() === todayDateStr
        )
      )
      .map((f) => f.clientId)
  ).size;

  const baseForTab =
    tab === 'OVERDUE'
      ? overdueList
      : tab === 'TODAY'
      ? dueTodayList
      : tab === 'UPCOMING'
      ? upcomingList
      : tab === 'COMPLETED'
      ? completedList
      : pendingList;

  const filteredFollowUps = baseForTab.filter((f) => {
    if (typeFilter && f.type !== typeFilter) return false;
    if (empFilter && f.assignedToId !== empFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay = [
        f.title,
        f.description,
        f.client?.companyName,
        f.client?.ownerName,
        f.client?.primaryMobile,
        f.assignedTo?.fullName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <ClientsPage
        leadsOnly
        refreshKey={leadsRefreshKey}
        onFollowUpLogged={loadFollowUps}
      />

      {/* Follow-up & Retention Command Center */}
      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-brand-600" />
            <div>
              <h2 className="text-base font-bold">Follow-ups, WhatsApp Check-ins & Retention Reminders</h2>
              <p className="text-[11px] text-slate-500">
                1-click WhatsApp interest check, instant follow-up date logging, overdue alerts & snooze shortcuts.
              </p>
            </div>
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" /> Schedule Reminder
          </button>
        </div>

        {/* Clickable Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          {[
            { id: 'OVERDUE' as const, label: 'Overdue', count: overdueList.length, tone: 'border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300' },
            { id: 'TODAY' as const, label: 'Due Today', count: dueTodayList.length, tone: 'border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300' },
            { id: 'UPCOMING' as const, label: 'Upcoming', count: upcomingList.length, tone: 'border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300' },
            { id: 'ALL_PENDING' as const, label: 'Followed Today', count: followedTodayCount, tone: 'border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300' },
            { id: 'COMPLETED' as const, label: 'Completed', count: completedList.length, tone: 'border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950/50 text-slate-700 dark:text-slate-300' },
          ].map((k) => (
            <button
              key={k.label}
              type="button"
              onClick={() => setTab(k.id)}
              className={`p-3 rounded-xl border text-left transition-all ${k.tone} ${
                tab === k.id ? 'ring-2 ring-brand-500 shadow-sm' : 'opacity-90 hover:opacity-100'
              }`}
            >
              <p className="text-[11px] font-medium">{k.label}</p>
              <p className="text-xl font-bold mt-0.5">{k.count}</p>
            </button>
          ))}
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-end gap-2.5 text-xs pt-1">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['ALL_PENDING', `Pending (${pendingList.length})`],
                ['OVERDUE', `Overdue (${overdueList.length})`],
                ['TODAY', `Today (${dueTodayList.length})`],
                ['UPCOMING', `Upcoming (${upcomingList.length})`],
                ['COMPLETED', `Completed (${completedList.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3 py-1.5 rounded-lg font-semibold border ${
                  tab === id
                    ? 'bg-brand-600 text-white border-brand-600'
                    : 'bg-slate-50 dark:bg-navy-950 border-slate-200 dark:border-navy-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 min-w-[180px] relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search client, mobile, or reminder..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
          >
            <option value="">All Types</option>
            {['FOLLOW_UP', 'MEETING', 'DEMO', 'QUOTATION', 'PAYMENT', 'LICENSE_EXPIRY', 'MAINTENANCE'].map((t) => (
              <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
            ))}
          </select>

          <div className="w-44">
            <SearchableSelect
              value={empFilter}
              onChange={setEmpFilter}
              emptyOptionLabel="All Assignees"
              placeholder="Employee..."
              options={employees.map((e) => ({ value: e.id, label: e.fullName }))}
            />
          </div>
        </div>

        {/* Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-xs">
          {filteredFollowUps.length === 0 ? (
            <p className="text-slate-400 py-4">No follow-ups match the selected filter.</p>
          ) : (
            filteredFollowUps.map((f) => {
              const due = new Date(f.dueDate);
              const isOverdue = f.status === 'PENDING' && due < todayStart;
              const isToday = f.status === 'PENDING' && due >= todayStart && due <= todayEnd;
              const interactions: any[] = f.client?.interactions || [];

              return (
                <div
                  key={f.id}
                  className={`p-3.5 rounded-xl border space-y-2.5 flex flex-col justify-between ${
                    isOverdue
                      ? 'border-red-300 bg-red-50/50 dark:border-red-800 dark:bg-red-950/20'
                      : isToday
                      ? 'border-amber-300 bg-amber-50/40 dark:border-amber-800 dark:bg-amber-950/15'
                      : 'border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950/50'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm leading-snug">{f.title}</p>
                        {f.client ? (
                          <Link
                            to={`/clients/${f.client.id}`}
                            className="font-semibold text-brand-600 hover:underline inline-block mt-0.5"
                          >
                            {f.client.companyName}
                            {f.client.ownerName ? ` (${f.client.ownerName})` : ''}
                          </Link>
                        ) : null}
                        <p className="text-slate-500 text-[11px]">
                          Mob: {f.client?.primaryMobile || '-'}
                          {f.client?.whatsappNumber && f.client.whatsappNumber !== f.client.primaryMobile
                            ? ` • WA: ${f.client.whatsappNumber}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {f.client?.primaryMobile && (
                          <a
                            href={`tel:${f.client.primaryMobile}`}
                            title="Call Client"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200 dark:hover:bg-navy-800"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                        )}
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
                        {f.status !== 'COMPLETED' && (
                          <button
                            onClick={() => markDone(f.id)}
                            title="Mark Completed"
                            className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {f.description && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                        {f.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                          isOverdue
                            ? 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300'
                            : isToday
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                            : 'bg-slate-200/70 dark:bg-navy-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {f.status === 'COMPLETED'
                          ? `Completed: ${f.completedAt ? new Date(f.completedAt).toLocaleDateString('en-IN') : due.toLocaleDateString('en-IN')}`
                          : isOverdue
                          ? `OVERDUE: ${due.toLocaleDateString('en-IN')}`
                          : isToday
                          ? 'DUE TODAY'
                          : `Due: ${due.toLocaleDateString('en-IN')}`}
                      </span>
                      <StatusBadge status={f.priority} />
                      {f.client?.status && <StatusBadge status={f.client.status} />}
                    </div>

                    {/* Follow-up Dates History */}
                    <div className="px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-navy-900/70 border border-slate-200/70 dark:border-navy-800 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-brand-600" />
                          {interactions.length > 0
                            ? `Followed (${interactions.length}x):`
                            : 'Not followed up yet'}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {f.assignedTo?.fullName || 'Unassigned'}
                        </span>
                      </div>
                      {interactions.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {interactions.slice(0, 4).map((i) => (
                            <span
                              key={i.id}
                              title={`${i.type}: ${i.subject}${i.outcome ? ` (${i.outcome})` : ''}`}
                              className="px-1.5 py-0.5 rounded bg-brand-50 dark:bg-navy-800 text-brand-700 dark:text-brand-300 text-[10px] font-medium"
                            >
                              {new Date(i.interactionDate).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                              })}{' '}
                              • {i.type}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quick-Action Footer Buttons */}
                  {f.client && (
                    <div className="pt-2 border-t border-slate-200/80 dark:border-navy-800 space-y-1.5">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setWaState({ target: f.client, followUpId: f.id })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> WhatsApp (Interested?)
                        </button>
                        <button
                          type="button"
                          onClick={() => quickLogToday(f)}
                          title="Log that you followed up today"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-semibold"
                        >
                          <CalendarCheck className="w-3.5 h-3.5" /> Followed Today
                        </button>
                        <button
                          type="button"
                          onClick={() => setTrackState({ target: f.client, followUpId: f.id })}
                          className="px-2 py-1 rounded-lg border border-slate-300 dark:border-navy-700 hover:bg-slate-100 dark:hover:bg-navy-800 text-[11px] font-medium"
                        >
                          + Log / History
                        </button>
                      </div>

                      {f.status === 'PENDING' && (
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => quickSetInterest(f, true)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200 font-semibold"
                            >
                              <ThumbsUp className="w-3 h-3" /> Interested
                            </button>
                            <button
                              type="button"
                              onClick={() => quickSetInterest(f, false)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 hover:bg-red-200 font-semibold"
                            >
                              <ThumbsDown className="w-3 h-3" /> Not Interested
                            </button>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-slate-400">Next:</span>
                            {[1, 3, 7].map((d) => (
                              <button
                                key={d}
                                type="button"
                                onClick={() => snoozeDays(f, d)}
                                className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-navy-700 hover:bg-slate-200 dark:hover:bg-navy-800 font-semibold"
                              >
                                +{d}d
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Create / Edit Follow-up Reminder Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingFollowUpId(null);
        }}
        title={editingFollowUpId ? 'Edit CRM Follow-up' : 'Schedule CRM Follow-up'}
      >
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
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
              >
                {['FOLLOW_UP', 'MEETING', 'DEMO', 'QUOTATION', 'PAYMENT', 'LICENSE_EXPIRY', 'MAINTENANCE'].map((t) => (
                  <option key={t} value={t}>
                    {t.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Priority</label>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
              >
                {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Reminder Title *</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Notes / Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Due Date *</label>
              <input
                type="date"
                required
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
              />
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
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">
              {editingFollowUpId ? 'Update Follow-up' : 'Schedule'}
            </button>
          </div>
        </form>
      </Modal>

      <WhatsAppFollowUpModal
        target={waState?.target || null}
        followUpId={waState?.followUpId}
        onClose={() => setWaState(null)}
        onLogged={refreshAll}
      />

      <QuickFollowUpTrackerModal
        target={trackState?.target || null}
        followUpId={trackState?.followUpId}
        onClose={() => setTrackState(null)}
        onLogged={refreshAll}
      />
    </div>
  );
}
