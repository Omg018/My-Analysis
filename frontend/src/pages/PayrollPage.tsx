import React, { useEffect, useState } from 'react';
import { Plus, CheckCircle2, Printer, Pencil, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { PrintDocumentModal, PrintDocumentPayload } from '../components/print/PrintDocumentModal';

export function PayrollPage() {
  const { formatMoney, notify } = useApp();
  const [records, setRecords] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintDocumentPayload | null>(null);

  const now = new Date();
  const makeBlankForm = () => ({
    employeeId: '',
    month: now.getMonth() + 1,
    year: now.getFullYear(),
    workingDays: 26,
    presentDays: 26,
    leaveDays: 0,
    incentives: 0,
    bonuses: 0,
    commissionAmount: 0,
    deductions: 0,
    advanceDeduction: 0,
  });
  const [form, setForm] = useState(makeBlankForm);

  const load = () => apiRequest<any[]>('/employees/payroll/list').then(setRecords);

  useEffect(() => {
    load();
    apiRequest<any[]>('/employees').then(setEmployees).catch(() => {});
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(makeBlankForm());
    setModalOpen(true);
  };

  const openEdit = (r: any) => {
    setEditingId(r.id);
    setForm({
      employeeId: r.employeeId,
      month: r.month,
      year: r.year,
      workingDays: r.workingDays,
      presentDays: r.presentDays,
      leaveDays: r.leaveDays,
      incentives: Number(r.incentives) || 0,
      bonuses: Number(r.bonuses) || 0,
      commissionAmount: Number(r.commissionAmount) || 0,
      deductions: Number(r.deductions) || 0,
      advanceDeduction: Number(r.advanceDeduction) || 0,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(editingId ? `/employees/payroll/${editingId}` : '/employees/payroll', {
        method: editingId ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...form,
          month: Number(form.month),
          year: Number(form.year),
          workingDays: Number(form.workingDays),
          presentDays: Number(form.presentDays),
          leaveDays: Number(form.leaveDays),
          incentives: Number(form.incentives),
          bonuses: Number(form.bonuses),
          commissionAmount: Number(form.commissionAmount),
          deductions: Number(form.deductions),
          advanceDeduction: Number(form.advanceDeduction),
        }),
      });
      notify(editingId ? 'Payroll record updated' : 'Payroll record generated');
      setModalOpen(false);
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payroll error', 'error');
    }
  };

  const handleDelete = async (r: any) => {
    if (!confirm(`Delete payroll ${r.payrollCode} for ${r.employee?.fullName}?`)) return;
    await apiRequest(`/employees/payroll/${r.id}`, { method: 'DELETE' });
    notify('Payroll record deleted', 'info');
    load();
  };

  const handlePay = async (id: string) => {
    await apiRequest(`/employees/payroll/${id}/pay`, {
      method: 'POST',
      body: JSON.stringify({ paymentMode: 'BANK_TRANSFER' }),
    });
    notify('Salary paid & expense logged');
    load();
  };

  const openSalarySlip = (r: any) => {
    setPrintDoc({
      docTitle: 'EMPLOYEE SALARY SLIP',
      docNumber: r.payrollCode,
      docDate: r.paymentDate ? new Date(r.paymentDate).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN'),
      client: {
        companyName: r.employee?.fullName,
        clientCode: r.employee?.employeeCode,
        fullAddress: `${r.employee?.roleTitle} • ${r.employee?.department}`,
      },
      columns: [{ header: 'Component' }, { header: 'Details' }, { header: 'Amount', align: 'right' }],
      rows: [
        ['Base Salary (Prorated)', `${r.presentDays}/${r.workingDays} days`, formatMoney(r.baseSalary)],
        ['Incentives & Bonuses', 'Performance', formatMoney(r.incentives + r.bonuses)],
        ['Commission', 'Sales / Referral', formatMoney(r.commissionAmount)],
        ['Deductions & Advance', `Leaves: ${r.leaveDays}`, `- ${formatMoney(r.deductions + r.advanceDeduction)}`],
      ],
      totals: [
        { label: `Net Salary (${r.month}/${r.year})`, value: formatMoney(r.finalPayable), bold: true },
      ],
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Payroll & Salary Slips</h1>
          <p className="text-xs text-slate-500">Attendance proration, incentives, commissions, advances & printable salary slips.</p>
        </div>
        <button onClick={openCreate} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold">
          <Plus className="w-4 h-4" /> Generate Payroll
        </button>
      </div>

      <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 dark:bg-navy-950/60 border-b border-slate-200 dark:border-navy-700 text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Code</th><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Period</th>
              <th className="px-4 py-3 text-right">Base</th><th className="px-4 py-3 text-right">Add-ons</th><th className="px-4 py-3 text-right">Deductions</th>
              <th className="px-4 py-3 text-right">Final Payable</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
            {records.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-mono font-semibold text-brand-600">{r.payrollCode}</td>
                <td className="px-4 py-3 font-semibold">{r.employee?.fullName}</td>
                <td className="px-4 py-3">{r.month}/{r.year} ({r.presentDays}/{r.workingDays}d)</td>
                <td className="px-4 py-3 text-right">{formatMoney(r.baseSalary)}</td>
                <td className="px-4 py-3 text-right text-emerald-600">{formatMoney(r.incentives + r.bonuses + r.commissionAmount)}</td>
                <td className="px-4 py-3 text-right text-rose-600">{formatMoney(r.deductions + r.advanceDeduction)}</td>
                <td className="px-4 py-3 text-right font-bold">{formatMoney(r.finalPayable)}</td>
                <td className="px-4 py-3"><StatusBadge status={r.paymentStatus} /></td>
                <td className="px-4 py-3 text-right space-x-1">
                  {r.paymentStatus !== 'PAID' && (
                    <button onClick={() => handlePay(r.id)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white">
                      <CheckCircle2 className="w-3 h-3" /> Pay
                    </button>
                  )}
                  <button onClick={() => openEdit(r)} title="Edit Payroll" className="p-1.5 rounded text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/30">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => openSalarySlip(r)} title="Print Salary Slip" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-800">
                    <Printer className="w-4 h-4 text-brand-600" />
                  </button>
                  <button onClick={() => handleDelete(r)} title="Delete Payroll" className="p-1.5 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Edit Payroll Record' : 'Generate Monthly Payroll'}>
        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <SearchableSelect
            label="Employee"
            required
            value={form.employeeId}
            onChange={(val) => setForm({ ...form, employeeId: val })}
            options={employees.map((e) => ({ value: e.id, label: e.fullName, subLabel: formatMoney(e.monthlySalary) }))}
            placeholder="Search employee..."
          />
          <div className="grid grid-cols-5 gap-2">
            <div><label className="block font-medium mb-1">Month</label><input type="number" min="1" max="12" value={form.month} onChange={(e) => setForm({ ...form, month: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" /></div>
            <div><label className="block font-medium mb-1">Year</label><input type="number" value={form.year} onChange={(e) => setForm({ ...form, year: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" /></div>
            <div><label className="block font-medium mb-1">Working</label><input type="number" value={form.workingDays} onChange={(e) => setForm({ ...form, workingDays: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" /></div>
            <div><label className="block font-medium mb-1">Present</label><input type="number" value={form.presentDays} onChange={(e) => setForm({ ...form, presentDays: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" /></div>
            <div><label className="block font-medium mb-1">Leaves</label><input type="number" value={form.leaveDays} onChange={(e) => setForm({ ...form, leaveDays: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" /></div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div><label className="block font-medium mb-1">Incentives (₹)</label><input type="number" value={form.incentives} onChange={(e) => setForm({ ...form, incentives: Number(e.target.value) })} className="w-full px-3 py-1.5 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" /></div>
            <div><label className="block font-medium mb-1">Bonuses (₹)</label><input type="number" value={form.bonuses} onChange={(e) => setForm({ ...form, bonuses: Number(e.target.value) })} className="w-full px-3 py-1.5 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" /></div>
            <div><label className="block font-medium mb-1">Commission (₹)</label><input type="number" value={form.commissionAmount} onChange={(e) => setForm({ ...form, commissionAmount: Number(e.target.value) })} className="w-full px-3 py-1.5 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" /></div>
            <div><label className="block font-medium mb-1">Deductions (₹)</label><input type="number" value={form.deductions} onChange={(e) => setForm({ ...form, deductions: Number(e.target.value) })} className="w-full px-3 py-1.5 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" /></div>
            <div><label className="block font-medium mb-1">Advance Deduction (₹)</label><input type="number" value={form.advanceDeduction} onChange={(e) => setForm({ ...form, advanceDeduction: Number(e.target.value) })} className="w-full px-3 py-1.5 rounded border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950" /></div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold">{editingId ? 'Save Changes' : 'Generate'}</button>
          </div>
        </form>
      </Modal>

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}

