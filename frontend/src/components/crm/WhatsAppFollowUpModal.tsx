import React, { useEffect, useState } from 'react';
import { MessageCircle, CalendarCheck, PhoneCall, ExternalLink, Clock, CheckCircle2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { apiRequest } from '../../api/client';
import { useApp } from '../../context/AppContext';
import {
  WHATSAPP_FOLLOWUP_TEMPLATES,
  buildWhatsAppUrl,
  formatWhatsAppDigits,
} from '../../utils/whatsapp';

export interface FollowUpClientTarget {
  id: string;
  companyName: string;
  ownerName?: string | null;
  primaryMobile?: string | null;
  whatsappNumber?: string | null;
  status?: string;
  notes?: string | null;
  interactions?: {
    id: string;
    type: string;
    subject: string;
    outcome?: string | null;
    interactionDate: string;
  }[];
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function WhatsAppFollowUpModal({
  target,
  followUpId,
  defaultTemplateId = 'interested_check',
  onClose,
  onLogged,
}: {
  target: FollowUpClientTarget | null;
  followUpId?: string | null;
  defaultTemplateId?: string;
  onClose: () => void;
  onLogged: () => void;
}) {
  const { settings, notify } = useApp();
  const [phone, setPhone] = useState('');
  const [selectedTplId, setSelectedTplId] = useState(defaultTemplateId);
  const [message, setMessage] = useState('');
  const [logFollowUp, setLogFollowUp] = useState(true);
  const [markReminderDone, setMarkReminderDone] = useState(Boolean(followUpId));
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [clientStatus, setClientStatus] = useState('');
  const [sending, setSending] = useState(false);

  const myCompany = settings?.companyName || 'Omniverse Logix';

  const applyTemplate = (tplId: string, client: FollowUpClientTarget) => {
    const tpl =
      WHATSAPP_FOLLOWUP_TEMPLATES.find((t) => t.id === tplId) || WHATSAPP_FOLLOWUP_TEMPLATES[0];
    setSelectedTplId(tpl.id);
    setMessage(
      tpl.buildMessage({
        contactName: client.ownerName || client.companyName,
        companyName: client.companyName,
        myCompany,
        requirement: client.notes,
      })
    );
  };

  useEffect(() => {
    if (!target) return;
    setPhone(target.whatsappNumber || target.primaryMobile || '');
    setLogFollowUp(true);
    setMarkReminderDone(Boolean(followUpId));
    setNextFollowUpDate('');
    setClientStatus('');
    applyTemplate(defaultTemplateId, target);
  }, [target?.id, followUpId, defaultTemplateId]);

  if (!target) return null;

  const waUrl = buildWhatsAppUrl(phone, message);
  const tplTitle =
    WHATSAPP_FOLLOWUP_TEMPLATES.find((t) => t.id === selectedTplId)?.subject ||
    'WhatsApp Follow-up';

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formatWhatsAppDigits(phone)) {
      notify('Enter a valid WhatsApp/Mobile number first', 'error');
      return;
    }

    window.open(waUrl, '_blank', 'noopener,noreferrer');

    if (logFollowUp) {
      setSending(true);
      try {
        await apiRequest(`/clients/${target.id}/interactions`, {
          method: 'POST',
          body: JSON.stringify({
            type: 'WHATSAPP',
            subject: tplTitle,
            summary: message,
            outcome: 'WhatsApp Sent',
            nextFollowUpDate: nextFollowUpDate || null,
            clientStatus: clientStatus || undefined,
            completeFollowUpId: markReminderDone && followUpId ? followUpId : undefined,
          }),
        });
        notify(`WhatsApp opened & follow-up date (${new Date().toLocaleDateString('en-IN')}) logged!`);
        onLogged();
      } catch (err) {
        notify(err instanceof Error ? err.message : 'WhatsApp opened, failed to log follow-up', 'error');
      } finally {
        setSending(false);
      }
    }
    onClose();
  };

  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={`WhatsApp Follow-up: ${target.companyName}`}
      subtitle="Send a 1-click message and automatically track today's follow-up date."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSend} className="space-y-3.5 text-xs">
        <div>
          <label className="block font-semibold mb-1">WhatsApp / Mobile Number *</label>
          <input
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g. 9876543210"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950 font-mono"
          />
        </div>

        <div>
          <label className="block font-semibold mb-1.5">Quick Message Templates</label>
          <div className="flex flex-wrap gap-1.5">
            {WHATSAPP_FOLLOWUP_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl.id, target)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  selectedTplId === tpl.id
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-navy-800 border-slate-200 dark:border-navy-700 hover:border-emerald-500'
                }`}
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block font-semibold mb-1">Message Text (Editable) *</label>
          <textarea
            required
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
          />
        </div>

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950/60 border border-slate-200 dark:border-navy-800 space-y-2.5">
          <label className="flex items-center gap-2 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={logFollowUp}
              onChange={(e) => setLogFollowUp(e.target.checked)}
            />
            Log today&apos;s date ({new Date().toLocaleDateString('en-IN')}) in Follow-up History
          </label>

          {logFollowUp && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block font-medium mb-1">Schedule Next Follow-up</label>
                <div className="flex flex-wrap gap-1 mb-1.5">
                  {[
                    { label: 'None', val: '' },
                    { label: 'Tomorrow', val: addDaysIso(1) },
                    { label: '+3 Days', val: addDaysIso(3) },
                    { label: '+7 Days', val: addDaysIso(7) },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setNextFollowUpDate(opt.val)}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                        nextFollowUpDate === opt.val
                          ? 'bg-brand-600 text-white border-brand-600'
                          : 'border-slate-300 dark:border-navy-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <input
                  type="date"
                  value={nextFollowUpDate}
                  onChange={(e) => setNextFollowUpDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Update Lead Status (Optional)</label>
                <select
                  value={clientStatus}
                  onChange={(e) => setClientStatus(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900"
                >
                  <option value="">Keep current ({target.status?.replace(/_/g, ' ') || 'unchanged'})</option>
                  {[
                    'CONTACTED',
                    'INTERESTED',
                    'MEETING_SCHEDULED',
                    'DEMO_GIVEN',
                    'QUOTATION_SENT',
                    'NEGOTIATION',
                    'FOLLOW_UP_REQUIRED',
                    'NOT_INTERESTED',
                    'CONVERTED_CUSTOMER',
                  ].map((s) => (
                    <option key={s} value={s}>
                      {s.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {followUpId && (
            <label className="flex items-center gap-2 text-[11px] cursor-pointer text-emerald-700 dark:text-emerald-400">
              <input
                type="checkbox"
                checked={markReminderDone}
                onChange={(e) => setMarkReminderDone(e.target.checked)}
              />
              Mark this pending reminder as completed
            </label>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border">
            Cancel
          </button>
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
          >
            <MessageCircle className="w-4 h-4" />
            Send WhatsApp &amp; Track
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>
    </Modal>
  );
}

const OUTCOME_CHIPS = [
  { label: 'Interested', outcome: 'Interested', status: 'INTERESTED', subject: 'Follow-up: Client Interested' },
  { label: 'No Answer', outcome: 'No Answer / Busy', status: 'FOLLOW_UP_REQUIRED', subject: 'Follow-up Call: No Answer' },
  { label: 'Call Later', outcome: 'Asked to Call Later', status: 'FOLLOW_UP_REQUIRED', subject: 'Follow-up: Call Back Requested' },
  { label: 'Demo Scheduled', outcome: 'Demo Booked', status: 'DEMO_GIVEN', subject: 'Demo Follow-up' },
  { label: 'Quote Sent', outcome: 'Quotation Shared', status: 'QUOTATION_SENT', subject: 'Quotation Follow-up' },
  { label: 'Not Interested', outcome: 'Not Interested', status: 'NOT_INTERESTED', subject: 'Follow-up: Not Interested' },
  { label: 'Converted', outcome: 'Converted Customer', status: 'CONVERTED_CUSTOMER', subject: 'Lead Converted!' },
];

export function QuickFollowUpTrackerModal({
  target,
  followUpId,
  onClose,
  onLogged,
}: {
  target: FollowUpClientTarget | null;
  followUpId?: string | null;
  onClose: () => void;
  onLogged: () => void;
}) {
  const { notify } = useApp();
  const [type, setType] = useState<'CALL' | 'WHATSAPP' | 'MEETING' | 'NOTE'>('CALL');
  const [subject, setSubject] = useState('Follow-up Check-in');
  const [outcome, setOutcome] = useState('');
  const [summary, setSummary] = useState('');
  const [followDate, setFollowDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [clientStatus, setClientStatus] = useState('');
  const [markDone, setMarkDone] = useState(Boolean(followUpId));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    setType('CALL');
    setSubject('Follow-up Check-in');
    setOutcome('');
    setSummary('');
    setFollowDate(new Date().toISOString().slice(0, 10));
    setNextFollowUpDate('');
    setClientStatus('');
    setMarkDone(Boolean(followUpId));
  }, [target?.id, followUpId]);

  if (!target) return null;

  const saveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest(`/clients/${target.id}/interactions`, {
        method: 'POST',
        body: JSON.stringify({
          type,
          subject: subject.trim() || 'Follow-up Check-in',
          outcome: outcome.trim() || undefined,
          summary: summary.trim() || undefined,
          interactionDate: followDate ? new Date(`${followDate}T12:00:00`).toISOString() : undefined,
          nextFollowUpDate: nextFollowUpDate || null,
          clientStatus: clientStatus || undefined,
          completeFollowUpId: markDone && followUpId ? followUpId : undefined,
        }),
      });
      notify(`Follow-up tracked for ${new Date(followDate).toLocaleDateString('en-IN')}`);
      onLogged();
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to log follow-up', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={`Track Follow-up: ${target.companyName}`}
      subtitle="Log follow-up date & outcome in one click, and review previous follow-up dates."
      maxWidth="max-w-xl"
    >
      <form onSubmit={saveLog} className="space-y-3.5 text-xs">
        {/* Previous Follow-up History Strip */}
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-navy-950/60 border border-slate-200 dark:border-navy-800">
          <p className="font-semibold text-[11px] flex items-center gap-1.5 mb-2 text-slate-600 dark:text-slate-300">
            <Clock className="w-3.5 h-3.5 text-brand-600" /> Previous Follow-up Dates ({target.interactions?.length || 0})
          </p>
          {!target.interactions?.length ? (
            <p className="text-[11px] text-slate-400">No follow-ups recorded for this client yet.</p>
          ) : (
            <div className="space-y-1 max-h-28 overflow-y-auto">
              {target.interactions.map((i) => (
                <div key={i.id} className="flex items-center justify-between gap-2 text-[11px] py-0.5 border-b border-slate-100 dark:border-navy-800 last:border-0">
                  <span className="truncate font-medium">
                    <span className="text-brand-600 font-semibold">[{i.type}]</span> {i.subject}
                    {i.outcome ? ` (${i.outcome})` : ''}
                  </span>
                  <span className="shrink-0 font-mono text-slate-500">
                    {new Date(i.interactionDate).toLocaleDateString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* One-Click Outcome Chips */}
        <div>
          <label className="block font-semibold mb-1.5">Quick Outcome Buttons</label>
          <div className="flex flex-wrap gap-1.5">
            {OUTCOME_CHIPS.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => {
                  setOutcome(c.outcome);
                  setSubject(c.subject);
                  setClientStatus(c.status);
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  outcome === c.outcome
                    ? 'bg-brand-600 text-white border-brand-600'
                    : 'bg-slate-50 dark:bg-navy-800 border-slate-200 dark:border-navy-700 hover:border-brand-500'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold mb-1">Channel</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as any)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
            >
              <option value="CALL">Phone Call</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="MEETING">In-Person / Shop Visit</option>
              <option value="NOTE">Internal Note</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Followed Up On Date *</label>
            <input
              type="date"
              required
              value={followDate}
              onChange={(e) => setFollowDate(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Lead Status</label>
            <select
              value={clientStatus}
              onChange={(e) => setClientStatus(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
            >
              <option value="">Unchanged ({target.status?.replace(/_/g, ' ') || '-'})</option>
              {[
                'CONTACTED',
                'INTERESTED',
                'MEETING_SCHEDULED',
                'DEMO_GIVEN',
                'QUOTATION_SENT',
                'NEGOTIATION',
                'FOLLOW_UP_REQUIRED',
                'NOT_INTERESTED',
                'LOST',
                'CONVERTED_CUSTOMER',
              ].map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold mb-1">Follow-up Subject *</label>
            <input
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Next Follow-up Date (Optional)</label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={nextFollowUpDate}
                onChange={(e) => setNextFollowUpDate(e.target.value)}
                className="flex-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
              />
              <button
                type="button"
                onClick={() => setNextFollowUpDate(addDaysIso(2))}
                className="px-2 py-2 rounded border border-slate-200 dark:border-navy-700 text-[10px] font-semibold"
              >
                +2d
              </button>
              <button
                type="button"
                onClick={() => setNextFollowUpDate(addDaysIso(7))}
                className="px-2 py-2 rounded border border-slate-200 dark:border-navy-700 text-[10px] font-semibold"
              >
                +7d
              </button>
            </div>
          </div>
        </div>

        <div>
          <label className="block font-semibold mb-1">Notes / What Client Said</label>
          <textarea
            rows={2}
            placeholder="e.g. Interested in Jewellery ERP, asked to call on Monday..."
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950"
          />
        </div>

        {followUpId && (
          <label className="flex items-center gap-2 text-[11px] font-medium text-emerald-600 cursor-pointer">
            <input type="checkbox" checked={markDone} onChange={(e) => setMarkDone(e.target.checked)} />
            Also mark the current follow-up reminder completed
          </label>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold"
          >
            <CalendarCheck className="w-4 h-4" /> Save Follow-up Date
          </button>
        </div>
      </form>
    </Modal>
  );
}

