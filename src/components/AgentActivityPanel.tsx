import React, { useState } from 'react';
import { ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import type { AgentEvent, AgentRun, AgentSeatId } from '../types/domain';
import { formatTimestamp } from '../utils/format';

interface AgentActivityPanelProps {
  runs: AgentRun[];
  events: AgentEvent[];
  isAdmin: boolean;
}

const SEAT_LABELS: Record<AgentSeatId, { title: string; archetype: string }> = {
  inspection_coordinator: { title: '01. Inspection Coordinator', archetype: 'Chief seat' },
  capture_quality: { title: '02. Capture Quality Agent', archetype: 'Deterministic CV' },
  visual_analysis: { title: '03. Visual Analysis Agent', archetype: 'CV + Gemini' },
  condition_classification: { title: '04. Condition Classification', archetype: 'Policy Guard' },
  evidence_auditor: { title: '05. Evidence Auditor', archetype: 'Checker Gate' },
  report_verification: { title: '06. Report & Verification', archetype: 'Release Gate' },
};

const SEAT_ORDER: AgentSeatId[] = [
  'inspection_coordinator',
  'capture_quality',
  'visual_analysis',
  'condition_classification',
  'evidence_auditor',
  'report_verification',
];

function statusTextTone(status: string): string {
  if (status === 'Done') return 'text-[#0F6B48]';
  if (status === 'Ready for Review') return 'text-[#0F1E36]';
  if (status === 'Working') return 'text-[#B45309]';
  if (status === 'Blocked' || status === 'Failed') return 'text-[#B91C1C]';
  return 'text-[#526071]';
}

export const AgentActivityPanel: React.FC<AgentActivityPanelProps> = ({
  runs,
  events,
  isAdmin,
}) => {
  const [showHistory, setShowHistory] = useState(false);
  const latestRun = runs[0];

  if (!latestRun) {
    return (
      <div className="bg-white border border-[#E6E3DC] rounded-xl p-6">
        <h3 className="text-base font-semibold text-[#0F1E36]">Six-Seat Agent Activity</h3>
        <p className="mt-1 text-sm text-[#526071]">
          No agent orchestration run has executed for this inspection yet. Upload room photographs
          and run Six-Seat Analysis to inspect each agent decision, duration, and audit gate.
        </p>
      </div>
    );
  }

  const latestEvents = events.filter((e) => e.runId === latestRun.id);

  return (
    <div className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-[#E6E3DC] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#0F1E36]">Six-Seat Agent Activity</h3>
          <p className="mt-0.5 text-xs text-[#526071] font-mono tabular-nums">
            Run {latestRun.id} · Board: {latestRun.boardStatus} · Model: {latestRun.modelUsed} ·{' '}
            {latestRun.totalDurationMs}ms · {latestRun.geminiCallsCount} Gemini call(s) ·{' '}
            {latestRun.retryCount} retries
          </p>
        </div>
        {isAdmin && runs.length > 0 && (
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F1E36] hover:text-[#157F56] cursor-pointer"
          >
            {showHistory ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            <span>Admin Execution History ({runs.length})</span>
          </button>
        )}
      </div>

      {/* Six Seat Status Table */}
      <div className="divide-y divide-[#EFECE6]">
        {SEAT_ORDER.map((seatId) => {
          const snap = latestRun.seatStatuses?.[seatId];
          const event = latestEvents.find((e) => e.seat === seatId);
          const meta = SEAT_LABELS[seatId];
          const status = snap?.status || event?.status || 'Todo';
          const duration = snap?.durationMs ?? event?.durationMs ?? 0;
          const retries = snap?.retries ?? event?.retries ?? 0;
          const summary = snap?.summary || event?.outputSummary || 'Awaiting coordinator dispatch.';
          const errorDetail = snap?.errorDetail || event?.errorDetail;

          return (
            <div key={seatId} className="px-6 py-4 grid md:grid-cols-12 gap-3 items-start">
              <div className="md:col-span-4">
                <p className="text-sm font-medium text-[#0F1E36]">{meta.title}</p>
                <p className="text-xs text-[#6B778C]">
                  {meta.archetype}
                  {event?.handoffTo ? ` · Handoff -> ${event.handoffTo}` : ''}
                </p>
              </div>
              <div className="md:col-span-6">
                <p className="text-xs text-[#526071] font-medium">
                  {snap?.task || event?.task || 'Pending'}
                </p>
                <p className="mt-1 text-xs text-[#0F1E36] leading-relaxed">{summary}</p>
                {errorDetail && (
                  <p className="mt-1.5 text-xs text-[#B91C1C] font-mono break-words">
                    Error: {errorDetail}
                  </p>
                )}
              </div>
              <div className="md:col-span-2 md:text-right font-mono tabular-nums text-xs space-y-0.5">
                <p className={`font-semibold ${statusTextTone(status)}`}>{status}</p>
                <p className="text-[#6B778C]">{duration}ms</p>
                {retries > 0 && (
                  <p className="text-[#B45309] inline-flex items-center gap-1">
                    <RefreshCw className="w-3 h-3" /> {retries} retry
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Admin Multi-Run Execution Log */}
      {isAdmin && showHistory && (
        <div className="border-t border-[#E6E3DC] bg-[#F8F7F4] px-6 py-4">
          <p className="text-xs font-semibold text-[#0F1E36] mb-3">
            Authorized Admin Execution History
          </p>
          <div className="space-y-2">
            {runs.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 text-xs py-2 border-b border-[#E6E3DC] last:border-0 font-mono tabular-nums"
              >
                <span className="text-[#0F1E36]">{r.id}</span>
                <span className="text-[#526071]">{r.modelUsed}</span>
                <span className={statusTextTone(r.boardStatus)}>{r.boardStatus}</span>
                <span className="text-[#526071]">
                  {r.totalDurationMs}ms · {r.geminiCallsCount} calls · {r.retryCount} retries
                </span>
                <span className="text-[#6B778C]">{formatTimestamp(r.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
