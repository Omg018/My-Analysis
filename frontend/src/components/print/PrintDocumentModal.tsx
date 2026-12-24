import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { Printer, Download, X, MessageCircle, Mail, FileText } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { fileUrl } from '../../api/client';

export interface PrintDocumentPayload {
  docTitle: string;
  docNumber: string;
  docDate: string;
  dueDate?: string;
  client?: {
    companyName?: string;
    clientCode?: string;
    gstin?: string | null;
    fullAddress?: string | null;
    city?: string | null;
    state?: string | null;
    primaryMobile?: string;
    email?: string | null;
  };
  columns: { header: string; align?: 'left' | 'right' }[];
  rows: (string | number)[][];
  totals?: { label: string; value: string; bold?: boolean }[];
  payableAmount?: number;
  showPaymentQr?: boolean;
  notes?: string | null;
  terms?: string | null;
  pdfDownloadUrl?: string;
}

interface PrintDocumentModalProps {
  doc: PrintDocumentPayload | null;
  onClose: () => void;
}

export function PrintDocumentModal({ doc, onClose }: PrintDocumentModalProps) {
  const { settings, formatMoney } = useApp();
  const [bwMode, setBwMode] = useState(false);
  const [compactMode, setCompactMode] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const upiId = (settings?.upiId || '').trim();
  const companyNameForQr = settings?.companyName || 'Omniverse Logix';
  const showQr =
    Boolean(upiId) &&
    Boolean(doc) &&
    (doc?.showPaymentQr ?? /quotation|invoice|proforma|purchase order|statement|ledger/i.test(doc?.docTitle || ''));

  useEffect(() => {
    if (!doc || !showQr || !upiId) {
      setQrDataUrl('');
      return;
    }
    const amt = Number(doc.payableAmount || 0);
    const upiParams = new URLSearchParams({
      pa: upiId,
      pn: companyNameForQr,
      cu: 'INR',
      tn: `${doc.docTitle} ${doc.docNumber}`.slice(0, 50),
    });
    if (amt > 0) {
      upiParams.set('am', amt.toFixed(2));
    }
    const upiUri = `upi://pay?${upiParams.toString()}`;
    QRCode.toDataURL(upiUri, {
      width: 140,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [doc?.docNumber, doc?.docTitle, doc?.payableAmount, showQr, upiId, companyNameForQr]);

  // Lock the app behind the preview and flag <html> so print CSS can hide it.
  useEffect(() => {
    if (!doc) return;
    const root = document.documentElement;
    const previousOverflow = document.body.style.overflow;
    root.classList.add('printing-doc');
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      root.classList.remove('printing-doc');
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [doc, onClose]);

  if (!doc) return null;

  const companyName = settings?.companyName || 'Omniverse Logix';
  const contactLine = [settings?.phone, settings?.email].filter(Boolean).join('  •  ');
  const recipientLabel = /salary/i.test(doc.docTitle)
    ? 'Employee Details'
    : /client information/i.test(doc.docTitle)
    ? 'Client Details'
    : 'Bill / Issued To';

  const shareText = encodeURIComponent(
    `${doc.docTitle} (${doc.docNumber}) from ${companyName}.\nDate: ${doc.docDate}${
      doc.totals?.length ? `\n${doc.totals[doc.totals.length - 1].label}: ${doc.totals[doc.totals.length - 1].value}` : ''
    }`
  );

  const phoneDigits = (doc.client?.primaryMobile || '').replace(/[^0-9]/g, '');
  const waUrl = `https://wa.me/${phoneDigits}?text=${shareText}`;
  const mailUrl = `mailto:${doc.client?.email || ''}?subject=${encodeURIComponent(
    `${doc.docTitle} ${doc.docNumber} - ${companyName}`
  )}&body=${shareText}`;

  // Wait for logo / signature images so nothing prints half-loaded.
  const handlePrint = async () => {
    const sheet = document.querySelector('.print-sheet');
    const images = Array.from(sheet?.querySelectorAll('img') ?? []) as HTMLImageElement[];
    await Promise.all(
      images.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener('error', () => resolve(), { once: true });
            })
      )
    );
    window.print();
  };

  const content = (
    <div className="print-root fixed inset-0 z-[100] overflow-y-auto overflow-x-hidden bg-navy-950/80 p-4 backdrop-blur-sm md:p-8">
      {/* Non-printing toolbar */}
      <div className="no-print mx-auto mb-4 w-full max-w-[210mm]">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur dark:border-navy-700 dark:bg-navy-900/95">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <FileText className="h-3.5 w-3.5 text-brand-600" /> A4 Print Preview
            </span>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium">
              <input
                type="checkbox"
                checked={bwMode}
                onChange={(e) => setBwMode(e.target.checked)}
                className="accent-brand-600"
              />
              B&amp;W Printer Mode
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium">
              <input
                type="checkbox"
                checked={compactMode}
                onChange={(e) => setCompactMode(e.target.checked)}
                className="accent-brand-600"
              />
              Compact Preview
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {doc.client?.primaryMobile && (
              <a
                href={waUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </a>
            )}
            <a
              href={mailUrl}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Mail className="h-3.5 w-3.5" /> Email
            </a>
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
            >
              <Printer className="h-3.5 w-3.5" /> Print / Save PDF
            </button>
            {doc.pdfDownloadUrl && (
              <button
                onClick={async () => {
                  const { downloadFile } = await import('../../api/client');
                  downloadFile(doc.pdfDownloadUrl!, `${doc.docNumber}.pdf`);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-navy-600 dark:hover:bg-navy-800"
              >
                <Download className="h-3.5 w-3.5" /> PDF File
              </button>
            )}
            <button
              onClick={onClose}
              title="Close preview"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-navy-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* A4 printable sheet */}
      <div
        className={`print-sheet mx-auto max-w-full bg-white text-slate-900 shadow-2xl ${
          compactMode ? 'receipt-sheet' : ''
        } ${bwMode ? 'print-bw' : ''}`}
      >
        {/* Branded document header */}
        <header className="print-block mb-4 flex items-start justify-between gap-6 border-b-2 border-navy-900 pb-4">
          <div className="flex min-w-0 items-start gap-3">
            {settings?.logoUrl ? (
              <img src={fileUrl(settings.logoUrl)} alt="Logo" className="h-14 w-14 shrink-0 rounded object-contain" />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-lg font-bold text-white">
                OL
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-[17px] font-bold leading-tight tracking-tight text-navy-900">
                {companyName}
              </h1>
              {settings?.address && (
                <p className="mt-0.5 max-w-[80mm] text-[10px] leading-snug text-slate-600">{settings.address}</p>
              )}
              {contactLine && <p className="text-[10px] text-slate-600">{contactLine}</p>}
              {(settings?.gstin || settings?.pan) && (
                <p className="mt-0.5 text-[10px] font-semibold text-slate-700">
                  {settings?.gstin && <>GSTIN: {settings.gstin}</>}
                  {settings?.gstin && settings?.pan && <span className="px-1 text-slate-400">|</span>}
                  {settings?.pan && <>PAN: {settings.pan}</>}
                </p>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-brand-700">{doc.docTitle}</p>
            <p className="mt-1 text-[11px] font-semibold text-slate-900">Document No: {doc.docNumber}</p>
            <p className="text-[10px] text-slate-600">Date: {doc.docDate}</p>
            {doc.dueDate && <p className="text-[10px] text-slate-600">Due / Valid Till: {doc.dueDate}</p>}
          </div>
        </header>

        {/* Bill-to & bank details */}
        {doc.client && (
          <section className="print-block mb-4 flex justify-between gap-6 border border-slate-300 bg-slate-50 p-3">
            <div className="min-w-0">
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">
                {recipientLabel}
              </p>
              <p className="mt-1 text-[11px] font-bold text-slate-900">
                {doc.client.companyName}{' '}
                {doc.client.clientCode ? (
                  <span className="font-mono text-[9px] font-normal text-slate-500">({doc.client.clientCode})</span>
                ) : null}
              </p>
              {doc.client.fullAddress && (
                <p className="text-[10px] leading-snug text-slate-600">{doc.client.fullAddress}</p>
              )}
              {(doc.client.city || doc.client.state) && (
                <p className="text-[10px] leading-snug text-slate-600">
                  {[doc.client.city, doc.client.state].filter(Boolean).join(', ')}
                </p>
              )}
              {doc.client.primaryMobile && (
                <p className="text-[10px] text-slate-600">Ph: {doc.client.primaryMobile}</p>
              )}
              {doc.client.gstin && (
                <p className="mt-0.5 text-[10px] font-semibold text-slate-700">GSTIN: {doc.client.gstin}</p>
              )}
            </div>

            {(settings?.bankName || settings?.upiId) && (
              <div className="shrink-0 border-l border-slate-300 pl-4 text-right text-[10px] text-slate-600">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">
                  Bank &amp; Payment Details
                </p>
                {settings?.bankName && <p className="mt-1 font-semibold text-slate-800">{settings.bankName}</p>}
                {settings?.bankAccountNumber && <p>A/C: {settings.bankAccountNumber}</p>}
                {settings?.bankIfsc && <p>IFSC: {settings.bankIfsc}</p>}
                {settings?.upiId && <p className="font-semibold text-slate-800">UPI: {settings.upiId}</p>}
              </div>
            )}
          </section>
        )}

        {/* Line items */}
        <table className="print-table mb-4 w-full border border-slate-300 text-[10px]">
          <thead>
            <tr className="bg-navy-900 text-white">
              {doc.columns.map((c, idx) => (
                <th
                  key={idx}
                  className={`border-b border-slate-300 px-2.5 py-2 text-[9.5px] font-semibold uppercase tracking-wide ${
                    c.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {doc.rows.length === 0 ? (
              <tr>
                <td colSpan={doc.columns.length} className="px-2.5 py-4 text-center text-slate-500">
                  No records available.
                </td>
              </tr>
            ) : (
              doc.rows.map((r, rIdx) => (
                <tr key={rIdx} className="border-t border-slate-200 even:bg-slate-50">
                  {r.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-2.5 py-1.5 align-top ${
                        doc.columns[cIdx]?.align === 'right' ? 'text-right tabular-nums' : 'text-left'
                      }`}
                    >
                      {typeof cell === 'string' ? cell.replace(/_/g, ' ') : cell}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Totals */}
        {doc.totals && doc.totals.length > 0 && (
          <section className="print-block mb-4 flex justify-end">
            <div className="w-[75mm] max-w-full text-[10.5px]">
              {doc.totals.map((t, i) => (
                <div
                  key={i}
                  className={`flex justify-between gap-6 py-[3px] ${
                    t.bold
                      ? 'mt-1 border-t-2 border-navy-900 pt-1.5 text-[12px] font-bold text-navy-900'
                      : 'text-slate-700'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="tabular-nums">{t.value}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Terms & Conditions + Notes (Left) + Scannable UPI Payment QR Barcode (Right) */}
        {(() => {
          const isCommercial = /quotation|invoice|proforma|purchase order/i.test(doc.docTitle);
          const effectiveTerms = doc.terms || (isCommercial ? settings?.defaultTermsConditions : undefined);
          if (!doc.notes && !effectiveTerms && !qrDataUrl) return null;
          return (
            <section className="print-block mb-4 flex flex-wrap items-start justify-between gap-6 border-t border-slate-300 pt-3 text-[9.5px] leading-relaxed text-slate-600">
              <div className="min-w-[65mm] flex-1 space-y-2.5">
                {effectiveTerms && (
                  <div>
                    <p className="mb-1 font-bold uppercase tracking-[0.12em] text-slate-800">Terms &amp; Conditions</p>
                    <p className="whitespace-pre-line">{effectiveTerms}</p>
                  </div>
                )}
                {doc.notes && (
                  <div>
                    <p className="mb-1 font-bold uppercase tracking-[0.12em] text-slate-800">Notes</p>
                    <p className="whitespace-pre-line">{doc.notes}</p>
                  </div>
                )}
              </div>

              {qrDataUrl && upiId && (
                <div className="shrink-0 flex items-center gap-3 rounded border border-slate-300 bg-slate-50 p-2.5 text-left">
                  <img
                    src={qrDataUrl}
                    alt="UPI Payment QR Barcode"
                    className="h-[23mm] w-[23mm] shrink-0 border border-slate-200 bg-white p-0.5"
                  />
                  <div className="space-y-0.5 text-[9px]">
                    <p className="font-bold uppercase tracking-[0.1em] text-navy-900">Scan to Pay (UPI)</p>
                    <p className="font-semibold text-slate-800">{upiId}</p>
                    {Number(doc.payableAmount || 0) > 0 && (
                      <p className="font-bold text-slate-900">
                        Amount: {formatMoney(doc.payableAmount)}
                      </p>
                    )}
                    <p className="text-[8px] text-slate-500">GPay • PhonePe • Paytm • BHIM</p>
                  </div>
                </div>
              )}
            </section>
          );
        })()}

        {/* Signature & document footer */}
        <footer className="print-block mt-6 flex items-end justify-between gap-6 border-t border-slate-300 pt-3 text-[9.5px]">
          <div className="text-slate-500">
            <p className="font-medium text-slate-700">Thank you for your business.</p>
            <p className="mt-0.5">This is a computer-generated document and does not require a physical seal.</p>
            <p className="mt-0.5">
              {companyName} • {doc.docTitle} • {doc.docNumber}
            </p>
          </div>
          <div className="shrink-0 text-right">
            {settings?.signatureUrl && (
              <img
                src={fileUrl(settings.signatureUrl)}
                alt="Authorized Signature"
                className="mb-1 ml-auto h-10 object-contain"
              />
            )}
            <div className="min-w-[45mm] border-t border-slate-400 px-4 pt-1 text-[9px] font-semibold text-slate-800">
              Authorized Signatory
            </div>
          </div>
        </footer>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
