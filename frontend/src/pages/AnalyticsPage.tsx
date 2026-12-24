import React, { useEffect, useState } from 'react';
import { TrendingUp, AlertCircle, Lightbulb } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';
import { GeminiCopilotPanel } from '../components/ai/GeminiCopilotPanel';

export function AnalyticsPage() {
  const { formatMoney } = useApp();
  const [bi, setBi] = useState<any | null>(null);

  useEffect(() => {
    apiRequest('/analytics/intelligence').then(setBi);
  }, []);

  if (!bi) return <div className="py-12 text-center text-sm text-slate-400">Analyzing live database records...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Conversion Analytics, CLV & AI Business Assistant</h1>
        <p className="text-xs text-slate-500">All conversion metrics, insights, CLV & Gemini AI Copilot connected directly to live database records.</p>
      </div>

      {/* Owner's Gemini 4 Hydrogen AI Copilot */}
      <div className="rounded-2xl overflow-hidden border border-navy-700 shadow-xl h-[500px]">
        <GeminiCopilotPanel />
      </div>

      {/* Highlights & Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {bi.insights.map((ins: any, idx: number) => (
          <div key={idx} className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-4 flex gap-3 text-xs">
            <Lightbulb className={`w-5 h-5 shrink-0 ${ins.type === 'warning' ? 'text-amber-500' : 'text-brand-600'}`} />
            <div>
              <p className="font-bold text-sm">{ins.title}</p>
              <p className="text-slate-500 dark:text-slate-400 mt-1">{ins.message}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Conversion Breakdown Table by Category */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5">
          <h3 className="text-sm font-bold mb-3 flex items-center gap-2"><TrendingUp className="w-4 h-4 text-emerald-600" /> Category Conversion Performance</h3>
          <table className="w-full text-left">
            <thead className="border-b border-slate-200 dark:border-navy-700 text-slate-500">
              <tr>
                <th className="py-2">Category</th><th className="py-2 text-right">Leads</th><th className="py-2 text-right">Converted</th><th className="py-2 text-right">Conv %</th><th className="py-2 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {bi.breakdowns.byCategory.map((c: any) => (
                <tr key={c.key}>
                  <td className="py-2 font-semibold">{c.key.replace(/_/g, ' ')}</td>
                  <td className="py-2 text-right">{c.leads}</td>
                  <td className="py-2 text-right">{c.converted}</td>
                  <td className="py-2 text-right font-bold text-brand-600">{c.conversionRate}%</td>
                  <td className="py-2 text-right font-semibold">{formatMoney(c.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Lead Source Performance */}
        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5">
          <h3 className="text-sm font-bold mb-3">Lead Source Conversion & Revenue</h3>
          <table className="w-full text-left">
            <thead className="border-b border-slate-200 dark:border-navy-700 text-slate-500">
              <tr>
                <th className="py-2">Source</th><th className="py-2 text-right">Leads</th><th className="py-2 text-right">Converted</th><th className="py-2 text-right">Conv %</th><th className="py-2 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {bi.breakdowns.byLeadSource.map((c: any) => (
                <tr key={c.key}>
                  <td className="py-2 font-semibold">{c.key.replace(/_/g, ' ')}</td>
                  <td className="py-2 text-right">{c.leads}</td>
                  <td className="py-2 text-right">{c.converted}</td>
                  <td className="py-2 text-right font-bold text-emerald-600">{c.conversionRate}%</td>
                  <td className="py-2 text-right font-semibold">{formatMoney(c.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* CLV & Customer Risk Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5">
          <h3 className="text-sm font-bold mb-3">Top Customer Lifetime Value (CLV)</h3>
          <table className="w-full text-left">
            <thead className="border-b border-slate-200 dark:border-navy-700 text-slate-500">
              <tr><th className="py-2">Client</th><th className="py-2 text-right">Paid</th><th className="py-2 text-right">Annual Renewal</th><th className="py-2 text-right">Est. CLV</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {bi.clvList.map((c: any) => (
                <tr key={c.clientId}>
                  <td className="py-2 font-semibold">{c.companyName}</td>
                  <td className="py-2 text-right">{formatMoney(c.totalPaid)}</td>
                  <td className="py-2 text-right">{formatMoney(c.annualRenewalValue)}</td>
                  <td className="py-2 text-right font-bold text-emerald-600">{formatMoney(c.estimatedClv)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2"><AlertCircle className="w-4 h-4 text-amber-500" /> Customer Risk & Renewal Radar</h3>
          <div>
            <p className="font-semibold text-red-600">Delayed Payments ({bi.riskAnalysis.delayedPaymentClients.length})</p>
            {bi.riskAnalysis.delayedPaymentClients.map((d: any) => (
              <p key={d.invoiceNumber} className="text-slate-500">{d.invoiceNumber}: {d.overdueDays} days overdue ({formatMoney(d.balanceAmount)})</p>
            ))}
          </div>
          <div>
            <p className="font-semibold text-amber-600">Likely to Renew Soon ({bi.riskAnalysis.likelyToRenew.length})</p>
            {bi.riskAnalysis.likelyToRenew.map((r: any, i: number) => (
              <p key={i} className="text-slate-500">{r.companyName} — {r.productName} ({formatMoney(r.sellingPrice)})</p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

