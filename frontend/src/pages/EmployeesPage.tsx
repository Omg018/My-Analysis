import React, { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { DataTable, ColumnDef } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { SearchableSelect } from '../components/ui/SearchableSelect';

const EMP_CATEGORIES = [
  'SOFTWARE_DEVELOPER', 'FULL_STACK_DEVELOPER', 'FRONTEND_DEVELOPER', 'BACKEND_DEVELOPER',
  'AI_ML_DEVELOPER', 'ANDROID_DEVELOPER', 'IOS_DEVELOPER', 'UI_UX_DESIGNER',
  'DIGITAL_MARKETER', 'SEO_SPECIALIST', 'SALES_EXECUTIVE', 'BUSINESS_DEVELOPMENT_EXECUTIVE',
  'CUSTOMER_SUPPORT', 'ACCOUNTANT', 'PROJECT_MANAGER', 'FREELANCER', 'OTHER',
];

const PAY_STRUCTURES = [
  'FIXED_SALARY', 'FIXED_PROJECT', 'COMMISSION_BASED',
  'SALARY_PLUS_COMMISSION', 'HOURLY', 'FREELANCE_CONTRACT',
];

export function EmployeesPage() {
  const { formatMoney, notify } = useApp();
  const [employees, setEmployees] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const makeBlankForm = () => ({
    fullName: '',
    phone: '',
    email: '',
    roleTitle: 'Full Stack Developer',
    category: 'FULL_STACK_DEVELOPER',
    department: 'Engineering',
    employmentType: 'FULL_TIME',
    paymentStructure: 'FIXED_SALARY',
    monthlySalary: 35000,
    commissionPercentage: 0,
  });
  const [form, setForm] = useState(makeBlankForm);

  const load = () => apiRequest<any[]>('/employees').then(setEmployees);
  useEffect(() => { load(); }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(makeBlankForm());
    setModalOpen(true);
  };

  const openEdit = (r: any) => {
    setEditingId(r.id);
    setForm({
      fullName: r.fullName,
      phone: r.phone,
      email: r.email,
      roleTitle: r.roleTitle,
      category: r.category,
      department: r.department,
      employmentType: r.employmentType,
      paymentStructure: r.paymentStructure,
      monthlySalary: r.monthlySalary,
      commissionPercentage: r.commissionPercentage,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(editingId ? `/employees/${editingId}` : '/employees', {
        method: editingId ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...form,
          monthlySalary: Number(form.monthlySalary),
          commissionPercentage: Number(form.commissionPercentage),
        }),
      });
      notify(editingId ? 'Team member updated' : 'Team member added');
      setModalOpen(false);
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save employee', 'error');
    }
  };

  const handleDelete = async (r: any) => {
    if (!confirm(`Move ${r.fullName} to trash?`)) return;
    await apiRequest(`/employees/${r.id}`, { method: 'DELETE' });
    notify('Team member moved to trash', 'info');
    load();
  };

  const columns: ColumnDef<any>[] = [
    { key: 'code', header: 'Emp ID', render: (r) => <span className="font-mono text-xs font-semibold text-brand-600">{r.employeeCode}</span>, csvValue: (r) => r.employeeCode },
    { key: 'name', header: 'Name & Role', render: (r) => <div><p className="font-semibold">{r.fullName}</p><p className="text-xs text-slate-400">{r.roleTitle} • {r.department}</p></div>, csvValue: (r) => r.fullName },
    { key: 'type', header: 'Type & Pay', render: (r) => <div className="text-xs"><p>{r.employmentType.replace(/_/g, ' ')}</p><p className="text-slate-400">{r.paymentStructure.replace(/_/g, ' ')}</p></div> },
    { key: 'salary', header: 'Monthly Base', align: 'right', render: (r) => <span className="font-semibold">{formatMoney(r.monthlySalary)}</span>, csvValue: (r) => r.monthlySalary },
    { key: 'perf', header: 'Performance', render: (r) => <div className="text-xs"><span>Conv: <b>{r.performance?.leadsConverted || 0}</b></span> • <span>Tasks: <b>{r.performance?.tasksCompleted || 0}</b></span> • <span>Rev: <b>{formatMoney(r.performance?.revenueGenerated || 0)}</b></span></div> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.employmentStatus} /> },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Employees, Developers & Contractors</h1>
          <p className="text-xs text-slate-500">Team directory with 6 payment structures and real conversion/delivery performance tracking.</p>
        </div>
        <button onClick={openCreate} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold">
          <Plus className="w-4 h-4" /> Add Team Member
        </button>
      </div>

      <DataTable
        data={employees}
        columns={columns}
        searchFilter={(r, q) =>
          r.fullName.toLowerCase().includes(q) ||
          r.employeeCode.toLowerCase().includes(q) ||
          r.roleTitle.toLowerCase().includes(q)
        }
        exportFilename="omniverse-employees"
        actions={(r) => (
          <div className="inline-flex items-center gap-1.5">
            <button onClick={() => openEdit(r)} title="Edit team member" className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/30">
              <Pencil className="w-4 h-4" />
            </button>
            <button onClick={() => handleDelete(r)} title="Move to trash" className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Edit Employee / Freelancer' : 'Add Employee / Freelancer'}>
        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Full Name *</label>
              <input required placeholder="Full Name *" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Phone *</label>
              <input required placeholder="Phone *" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Work Email *</label>
              <input required type="email" placeholder="Work Email *" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <div>
              <label className="block font-medium mb-1">Role Title *</label>
              <input required placeholder="Role Title *" value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
            <SearchableSelect
              label="Category"
              value={form.category}
              onChange={(val) => setForm({ ...form, category: val })}
              options={EMP_CATEGORIES.map((c) => ({ value: c, label: c.replace(/_/g, ' ') }))}
              placeholder="Search role category..."
            />
            <div>
              <label className="block font-medium mb-1">Employment Type</label>
              <select value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {['FULL_TIME', 'PART_TIME', 'FREELANCER', 'CONTRACTOR', 'COMMISSION_PARTNER'].map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Payment Structure</label>
              <select value={form.paymentStructure} onChange={(e) => setForm({ ...form, paymentStructure: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950">
                {PAY_STRUCTURES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Monthly Salary (₹)</label>
              <input type="number" placeholder="Monthly Salary (₹)" value={form.monthlySalary} onChange={(e) => setForm({ ...form, monthlySalary: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">{editingId ? 'Save Changes' : 'Save Member'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

