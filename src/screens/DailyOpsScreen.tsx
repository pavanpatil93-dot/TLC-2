import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';

export const DailyOpsScreen: React.FC = () => {
  const {
    dailyReports,
    submitDailyReport,
    calls,
    leads,
    properties,
    currentEmployee,
  } = useTlcStore();

  const [reportType, setReportType] = useState<'POA' | 'EOD'>('POA');
  const [callsCount, setCallsCount] = useState(
    String(calls.filter((c) => c.status === 'Logged').length)
  );
  const [leadsContacted, setLeadsContacted] = useState(String(leads.length));
  const [siteVisits, setSiteVisits] = useState('2');
  const [propsTouched, setPropsTouched] = useState(
    String(properties.filter((p) => p.lastUpdated === '2026-12-01').length || 3)
  );
  const [planOrSummary, setPlanOrSummary] = useState('');
  const [blockers, setBlockers] = useState('');

  const istTimeStr = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date());

  // Phone-number scrubber check (prevents leaking raw client/owner mobile numbers into ops logs)
  const containsPhoneLeak = /\b[6-9]\d{9}\b/.test(`${planOrSummary} ${blockers}`);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!planOrSummary.trim()) return;
    submitDailyReport({
      date: new Date().toISOString().slice(0, 10),
      type: reportType,
      employeeId: currentEmployee.id,
      employeeName: currentEmployee.name,
      role: currentEmployee.role,
      callsCount: Number(callsCount) || 0,
      leadsContacted: Number(leadsContacted) || 0,
      siteVisitsPlannedOrDone: Number(siteVisits) || 0,
      propertiesAddedOrVerified: Number(propsTouched) || 0,
      planOrSummary: planOrSummary.trim(),
      blockers: blockers.trim() || undefined,
      phoneLeakFlagged: containsPhoneLeak,
    });
    setPlanOrSummary('');
    setBlockers('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Submission Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-1 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
          <div>
            <h2 className="text-base font-semibold">Submit Daily Log</h2>
            <div className="mt-0.5 text-[#646D72] dark:text-[#9AA3A8] inline-flex items-center gap-1 font-mono-num">
              <Clock className="w-3.5 h-3.5" />
              <span>IST {istTimeStr} · Cutoffs: 10:30 POA / 19:30 EOD</span>
            </div>
          </div>
        </div>

        <div className="flex items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
          <button
            type="button"
            onClick={() => setReportType('POA')}
            className={`flex-1 py-1.5 rounded-md font-medium ${
              reportType === 'POA'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72]'
            }`}
          >
            Morning POA
          </button>
          <button
            type="button"
            onClick={() => setReportType('EOD')}
            className={`flex-1 py-1.5 rounded-md font-medium ${
              reportType === 'EOD'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72]'
            }`}
          >
            Evening EOD
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block font-medium mb-1">Calls Logged</label>
            <input
              type="number"
              min="0"
              value={callsCount}
              onChange={(e) => setCallsCount(e.target.value)}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Leads Engaged</label>
            <input
              type="number"
              min="0"
              value={leadsContacted}
              onChange={(e) => setLeadsContacted(e.target.value)}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Site Visits</label>
            <input
              type="number"
              min="0"
              value={siteVisits}
              onChange={(e) => setSiteVisits(e.target.value)}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Units Verified / Added</label>
            <input
              type="number"
              min="0"
              value={propsTouched}
              onChange={(e) => setPropsTouched(e.target.value)}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
            />
          </div>
        </div>

        <div>
          <label className="block font-medium mb-1">
            {reportType === 'POA' ? 'Plan of Action *' : 'End-of-Day Summary *'}
          </label>
          <textarea
            rows={4}
            required
            placeholder="Summarize priority visits, owner verifications, and LOI follow-ups (omit raw phone numbers)..."
            value={planOrSummary}
            onChange={(e) => setPlanOrSummary(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-2.5"
          />
        </div>

        {containsPhoneLeak && (
          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-[#FEF3C7] dark:bg-[#3A2B12] text-[#92400E] dark:text-[#FCD34D]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              10-digit phone number detected in text. Remove confidential numbers before sharing externally.
            </span>
          </div>
        )}

        <div>
          <label className="block font-medium mb-1">Blockers / Support Needed</label>
          <input
            type="text"
            value={blockers}
            onChange={(e) => setBlockers(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
          />
        </div>

        <button
          type="submit"
          className="w-full py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
        >
          Submit {reportType} Report
        </button>
      </form>

      {/* Team Pulse Log */}
      <section className="lg:col-span-2 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4">
        <div className="pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
          <h2 className="text-base font-semibold">Team Ops Pulse ({dailyReports.length})</h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Chronological POA &amp; EOD activity across commercial and residential teams
          </p>
        </div>

        <div className="space-y-3">
          {dailyReports.map((rep) => (
            <div
              key={rep.id}
              className="p-4 rounded-xl border border-[#ECE9E3] dark:border-[#252C32] text-xs space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm">{rep.employeeName}</span>
                  <span className="text-[#646D72] dark:text-[#9AA3A8]">· {rep.role}</span>
                </div>
                <div className="flex items-center gap-2 font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                  <span className="font-semibold text-[#B84514] dark:text-[#F48A5D]">
                    {rep.type}
                  </span>
                  <span>·</span>
                  <span>
                    {rep.date} ({rep.submittedAtIst})
                  </span>
                </div>
              </div>

              <p className="text-[#3A4247] dark:text-[#C5CDD2] leading-relaxed">
                {rep.planOrSummary}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0EDE7] dark:border-[#232A30] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                <span>
                  Calls: {rep.callsCount} · Leads: {rep.leadsContacted} · Visits:{' '}
                  {rep.siteVisitsPlannedOrDone} · Units: {rep.propertiesAddedOrVerified}
                </span>
                {rep.phoneLeakFlagged ? (
                  <span className="text-[#D97706] inline-flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Phone scrub flagged
                  </span>
                ) : (
                  <span className="text-[#16A34A] inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Clean log
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
