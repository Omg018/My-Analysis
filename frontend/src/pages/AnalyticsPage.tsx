import React, { useEffect, useState } from 'react';
import { Sparkles, Send, TrendingUp, AlertCircle, Lightbulb } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useApp } from '../context/AppContext';

const SUGGESTED_QUESTIONS = [
  'How much did I earn this month?',
  'Which software generated the highest profit?',
  'Which category has the best conversion?',
  'How much money is pending from customers?',
  'Which clients should I follow up with?',
  'How much commission do I owe?',
  'How much can I spend on marketing?',
  'Which city should I target next?',
  'Which projects are losing money?',
];

export function AnalyticsPage() {
  const { formatMoney } = useApp();
  const [bi, setBi] = useState<any | null>(null);
  const [question, setQuestion] = useState('');
  const [chat, setChat] = useState<{ role: 'user' | 'assistant'; text: string }[]>([
    {
      role: 'assistant',
      text: 'Hello! I am the Omniverse Logix Business Intelligence Assistant. Ask me any question about live revenue, conversion rates, pending receivables, commissions, cities, or project profitability.',
    },
  ]);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    apiRequest('/analytics/intelligence').then(setBi);
  }, []);

  const askAssistant = async (qText?: string) => {
    const prompt = (qText ?? question).trim();
    if (!prompt) return;
    setChat((c) => [...c, { role: 'user', text: prompt }]);
    if (!qText) setQuestion('');
    setAsking(true);
    try {
      const res = await apiRequest<{ answer: string }>('/analytics/assistant', {
        method: 'POST',
        body: JSON.stringify({ question: prompt }),
      });
      setChat((c) => [...c, { role: 'assistant', text: res.answer }]);
    } finally {
      setAsking(false);
    }
  };

  if (!bi) return <div className="py-12 text-center text-sm text-slate-400">Analyzing live database records...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Conversion Analytics, CLV & AI Business Assistant</h1>
        <p className="text-xs text-slate-500">All conversion metrics, insights, CLV & AI answers computed directly from live database records.</p>
      </div>

      {/* Owner's AI Business Intelligence Assistant */}
      <div className="bg-gradient-to-br from-navy-900 to-navy-800 text-white rounded-2xl p-5 shadow-xl border border-navy-700 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-brand-500" />
          <h2 className="text-base font-bold">Owner's Business Intelligence Assistant</h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              onClick={() => askAssistant(q)}
              className="text-[11px] px-2.5 py-1 rounded-full bg-navy-700/80 hover:bg-brand-600 transition-colors text-slate-200"
            >
              {q}
            </button>
          ))}
        </div>

        <div className="bg-navy-950/60 rounded-xl p-4 max-h-60 overflow-y-auto space-y-2.5 text-xs">
          {chat.map((m, idx) => (
            <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-2xl px-3.5 py-2.5 rounded-xl ${m.role === 'user' ? 'bg-brand-600 text-white' : 'bg-navy-800 text-slate-100 border border-navy-700'}`}>
                {m.text}
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askAssistant();
          }}
          className="flex gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a question about your business (e.g. How much did I earn this month?)..."
            className="flex-1 px-4 py-2.5 text-xs rounded-xl bg-navy-950 border border-navy-700 text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          <button disabled={asking} type="submit" className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-xs font-semibold inline-flex items-center gap-1.5">
            <Send className="w-3.5 h-3.5" /> Ask
          </button>
        </form>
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

