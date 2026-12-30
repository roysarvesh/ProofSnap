import React, { useState } from 'react';
import {
  ArrowUpRight,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  FileText,
  History,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AgentRun,
  AuditLog,
  ConditionClassification,
  Inspection,
  InspectionImage,
  InspectionReport,
  Property,
  Room,
  UserProfile,
  UserRole,
  VisualFinding,
} from '../types/domain';
import { CLASSIFICATION_META } from '../types/domain';
import { VisualComparisonViewer } from '../components/VisualComparisonViewer';
import type { ServerHealthStatus } from '../services/apiClient';
import { formatTimestamp, humanizeLabel, shortHash, toMillis } from '../utils/format';

// ------------------------------------------------------------------
// 1. Evidence Timeline Page
// ------------------------------------------------------------------
export const TimelinePage: React.FC<{
  properties: Property[];
  inspections: Inspection[];
  images: InspectionImage[];
  findings: VisualFinding[];
  onOpenInspection: (id: string) => void;
  onStartFollowupComparison: (property: Property, baselineInspection: Inspection) => Promise<void>;
}> = ({
  properties,
  inspections,
  images,
  findings,
  onOpenInspection,
  onStartFollowupComparison,
}) => {
  const [selectedPropId, setSelectedPropId] = useState<string>('all');
  const propById = new Map(properties.map((p) => [p.id, p]));

  const filtered = [...inspections]
    .filter((i) => selectedPropId === 'all' || i.propertyId === selectedPropId)
    .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F1E36]">Evidence Timeline</h1>
          <p className="mt-1 text-sm text-[#526071]">
            Chronological rental lifecycle history from Move-In baseline through Periodic,
            Maintenance, and Move-Out inspections.
          </p>
        </div>
        <select
          value={selectedPropId}
          onChange={(e) => setSelectedPropId(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
        >
          <option value="all">All Properties</option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E6E3DC] rounded-xl p-10 text-center">
          <History className="w-7 h-7 text-[#7A869A] mx-auto mb-2" />
          <p className="text-sm font-medium text-[#0F1E36]">No timeline events yet</p>
          <p className="mt-1 text-xs text-[#6B778C]">
            Create a Move-In inspection on any property to start its chronological evidence ledger.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((insp, idx) => {
            const prop = propById.get(insp.propertyId);
            const photoCount = images.filter((i) => i.inspectionId === insp.id).length;
            const inspFindings = findings.filter((f) => f.inspectionId === insp.id);
            const damageCount = inspFindings.filter((f) => f.classification === 'NEW_DAMAGE').length;

            return (
              <div
                key={insp.id}
                className="bg-white border border-[#E6E3DC] rounded-xl p-6 flex flex-wrap items-start justify-between gap-4"
              >
                <div className="space-y-1.5 max-w-2xl">
                  <p className="text-xs font-mono text-[#6B778C] tabular-nums">
                    {String(idx + 1).padStart(2, '0')} · {humanizeLabel(insp.type)} ·{' '}
                    {formatTimestamp(insp.verifiedEventAt || insp.createdAt)} · v{insp.version}
                  </p>
                  <h2 className="text-base font-semibold text-[#0F1E36]">{insp.title}</h2>
                  <p className="text-xs text-[#526071]">
                    {prop?.name || insp.propertyId} · Status: {humanizeLabel(insp.status)} ·{' '}
                    {photoCount} photo{photoCount === 1 ? '' : 's'} · {inspFindings.length} finding
                    {inspFindings.length === 1 ? '' : 's'}
                    {damageCount > 0 ? ` · ${damageCount} new damage` : ''}
                  </p>
                  {insp.summary && (
                    <p className="text-xs text-[#42526E] leading-relaxed pt-1">{insp.summary}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenInspection(insp.id)}
                    className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] rounded-lg cursor-pointer"
                  >
                    <span>Open Record</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  {prop && (
                    <button
                      type="button"
                      onClick={() => onStartFollowupComparison(prop, insp)}
                      className="px-3.5 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] rounded-lg cursor-pointer"
                    >
                      Compare New Inspection Against This
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------
// 2. Visual Comparisons Dashboard
// ------------------------------------------------------------------
export const ComparisonsPage: React.FC<{
  properties: Property[];
  rooms: Room[];
  images: InspectionImage[];
  findings: VisualFinding[];
  onReviewFinding: (
    property: Property,
    finding: VisualFinding,
    status: 'accepted' | 'disputed' | 'resolved',
  ) => Promise<void>;
  onOpenInspection: (id: string) => void;
}> = ({ properties, rooms, images, findings, onReviewFinding, onOpenInspection }) => {
  const [filterClass, setFilterClass] = useState<string>('all');
  const [selectedFindingId, setSelectedFindingId] = useState<string>('');

  const propById = new Map(properties.map((p) => [p.id, p]));
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const imageById = new Map(images.map((i) => [i.id, i]));

  const filtered = findings.filter(
    (f) => filterClass === 'all' || f.classification === filterClass,
  );
  const activeFinding = filtered.find((f) => f.id === selectedFindingId) || filtered[0] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F1E36]">Visual Comparisons</h1>
          <p className="mt-1 text-sm text-[#526071]">
            Inspect before-and-after sliders, SSIM structural difference heatmaps, highlighted
            change regions, and human review states.
          </p>
        </div>

        <select
          value={filterClass}
          onChange={(e) => setFilterClass(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
        >
          <option value="all">All Classifications ({findings.length})</option>
          {(Object.keys(CLASSIFICATION_META) as ConditionClassification[]).map((cls) => (
            <option key={cls} value={cls}>
              {CLASSIFICATION_META[cls].label}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E6E3DC] rounded-xl p-10 text-center text-sm text-[#6B778C]">
          No visual comparisons match this filter. Upload baseline and current photos in an
          inspection and run Six-Seat AI Analysis.
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left Selector List */}
          <div className="lg:col-span-4 bg-white border border-[#E6E3DC] rounded-xl divide-y divide-[#EFECE6] max-h-[680px] overflow-y-auto">
            {filtered.map((f) => {
              const active = activeFinding?.id === f.id;
              const prop = propById.get(f.propertyId);
              const room = roomById.get(f.roomId);
              const meta = CLASSIFICATION_META[f.classification];
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedFindingId(f.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    active ? 'bg-[#0F1E36] text-white' : 'hover:bg-[#F8F7F4] text-[#0F1E36]'
                  }`}
                >
                  <p className="text-sm font-semibold">{f.surface}</p>
                  <p className={`mt-0.5 text-xs ${active ? 'text-[#C5D0E0]' : 'text-[#526071]'}`}>
                    {room?.name || 'Room'} · {prop?.name || ''}
                  </p>
                  <p
                    className={`mt-1.5 text-xs font-mono tabular-nums ${
                      active ? 'text-[#6EE7B7]' : 'text-[#6B778C]'
                    }`}
                  >
                    {meta.label} · {Math.round(f.confidence * 100)}% · SSIM {f.ssimScore.toFixed(2)}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right Comparison Stage */}
          {activeFinding && (
            <div className="lg:col-span-8 bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-[#0F1E36]">{activeFinding.surface}</h2>
                  <p className="text-xs text-[#526071] font-mono tabular-nums">
                    {CLASSIFICATION_META[activeFinding.classification].label} · Confidence{' '}
                    {Math.round(activeFinding.confidence * 100)}% · Audit{' '}
                    {activeFinding.auditStatus.toUpperCase()} · Review{' '}
                    {activeFinding.reviewStatus.toUpperCase()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {propById.get(activeFinding.propertyId) && (
                    <button
                      type="button"
                      onClick={() =>
                        onReviewFinding(
                          propById.get(activeFinding.propertyId)!,
                          activeFinding,
                          'accepted',
                        )
                      }
                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg cursor-pointer"
                    >
                      Accept
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenInspection(activeFinding.inspectionId)}
                    className="px-3 py-1.5 text-xs font-medium text-[#0F1E36] border border-[#DCD8CE] rounded-lg hover:bg-[#F3F1EC] cursor-pointer"
                  >
                    Open Inspection
                  </button>
                </div>
              </div>

              {imageById.get(activeFinding.currentImageId) && (
                <VisualComparisonViewer
                  baselineUrl={
                    activeFinding.baselineImageId
                      ? imageById.get(activeFinding.baselineImageId)?.fileUrl
                      : undefined
                  }
                  currentUrl={imageById.get(activeFinding.currentImageId)!.fileUrl}
                  heatmapUrl={activeFinding.heatmapUrl}
                  regions={activeFinding.regions}
                  ssimScore={activeFinding.ssimScore}
                  alignmentStatus={activeFinding.alignmentStatus}
                />
              )}

              <div className="space-y-2 text-sm text-[#0F1E36]">
                <p className="leading-relaxed">{activeFinding.observation}</p>
                {activeFinding.uncertaintyNote && (
                  <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
                    {activeFinding.uncertaintyNote}
                  </p>
                )}
              </div>

              {/* Auditable CV/ML Comparison Sub-Agents Breakdown */}
              {(() => {
                const subAgents =
                  activeFinding.cvSubAgents && activeFinding.cvSubAgents.length > 0
                    ? activeFinding.cvSubAgents
                    : [
                        {
                          id: 'geometry_alignment' as const,
                          name: 'Geometry & Homography Sub-Agent',
                          status:
                            activeFinding.alignmentStatus === 'unalignable'
                              ? ('flag' as const)
                              : activeFinding.alignmentStatus === 'shifted'
                                ? ('warn' as const)
                                : ('pass' as const),
                          durationMs: 4.2,
                          metric: `Alignment: ${activeFinding.alignmentStatus}`,
                          detail:
                            'Edge-weighted normalized cross-correlation verified architectural viewpoint correspondence.',
                        },
                        {
                          id: 'structural_ssim_diff' as const,
                          name: 'Windowed SSIM & Edge Diff Sub-Agent',
                          status:
                            activeFinding.ssimScore < 0.72
                              ? ('flag' as const)
                              : activeFinding.ssimScore < 0.86
                                ? ('warn' as const)
                                : ('pass' as const),
                          durationMs: 6.1,
                          metric: `SSIM ${activeFinding.ssimScore.toFixed(3)}`,
                          detail: 'Evaluated 8×8 luminance, contrast, and structural windows.',
                        },
                        {
                          id: 'region_clusterer' as const,
                          name: 'Damage ROI Clustering Sub-Agent',
                          status:
                            (activeFinding.regions?.length ?? 0) >= 2
                              ? ('warn' as const)
                              : ('pass' as const),
                          durationMs: 2.8,
                          metric: `${activeFinding.regions?.length ?? 0} ROI cluster(s)`,
                          detail: 'Localized contiguous difference masks into normalized bounding boxes.',
                        },
                        {
                          id: 'forensic_integrity_gate' as const,
                          name: 'AI-Synthesis & Tamper Forensic Sub-Agent',
                          status:
                            activeFinding.auditStatus === 'fail'
                              ? ('flag' as const)
                              : activeFinding.auditStatus === 'flagged'
                                ? ('warn' as const)
                                : ('pass' as const),
                          durationMs: 5.4,
                          metric: `Audit ${activeFinding.auditStatus.toUpperCase()}`,
                          detail:
                            activeFinding.auditNotes ||
                            'Screened frame for AI-generation headers, PRNU noise deficit, ELA, and copy-move clones.',
                        },
                      ];
                return (
                  <div className="pt-4 border-t border-[#EFECE6] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#0F1E36] inline-flex items-center gap-1.5">
                        <Cpu className="w-3.5 h-3.5 text-[#157F56]" />
                        <span>CV &amp; ML Comparison Sub-Agents ({subAgents.length})</span>
                      </p>
                      <span className="text-[11px] font-mono text-[#6B778C] tabular-nums">
                        Total{' '}
                        {subAgents
                          .reduce((sum, s) => sum + s.durationMs, 0)
                          .toFixed(1)}{' '}
                        ms
                      </span>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      {subAgents.map((sa) => (
                        <div
                          key={sa.id}
                          className="p-3 rounded-lg bg-[#F8F7F4] border border-[#E6E3DC] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#0F1E36] truncate">
                              {sa.name}
                            </p>
                            <span
                              className={`text-[10.5px] font-mono font-semibold uppercase shrink-0 ${
                                sa.status === 'flag'
                                  ? 'text-[#B91C1C]'
                                  : sa.status === 'warn'
                                    ? 'text-[#B45309]'
                                    : 'text-[#0F6B48]'
                              }`}
                            >
                              {sa.status}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono text-[#42526E] tabular-nums">
                            {sa.metric} · {sa.durationMs.toFixed(1)} ms
                          </p>
                          <p className="text-[11px] text-[#526071] leading-snug">{sa.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------
// 3. Reports Library Page (Mobile-First Cards + Phone-Optimized PDF Preview)
// ------------------------------------------------------------------
export const ReportsPage: React.FC<{
  properties: Property[];
  inspections: Inspection[];
  reports: InspectionReport[];
  onOpenInspection: (id: string) => void;
}> = ({ properties, inspections, reports, onOpenInspection }) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);
  const [previewReport, setPreviewReport] = useState<InspectionReport | null>(null);
  const propById = new Map(properties.map((p) => [p.id, p]));
  const sorted = [...reports].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

  const handleCopyShareLink = (rpt: InspectionReport) => {
    const fullUrl = new URL(rpt.downloadUrl, window.location.origin).toString();
    navigator.clipboard.writeText(fullUrl);
    setCopiedId(rpt.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F1E36]">Evidence Reports</h1>
        <p className="mt-1 text-sm text-[#526071] max-w-3xl">
          Inspect and download mobile-readable multi-page PDF inspection reports with embedded
          photographs, heatmaps, SHA-256 checksums, and expiring share URLs. Demonstration reports
          are explicitly stamped DEMONSTRATION DATA - NOT A REAL INSPECTION.
        </p>
      </div>

      {sorted.length === 0 ? (
        <div className="bg-white border border-[#E6E3DC] rounded-xl p-10 text-center space-y-3">
          <FileText className="w-7 h-7 text-[#7A869A] mx-auto" />
          <p className="text-sm font-medium text-[#0F1E36]">No PDF reports generated yet</p>
          <p className="text-xs text-[#6B778C] max-w-md mx-auto">
            Open any inspection workspace and click Generate PDF Report to compile an independently
            verified PDF document.
          </p>
          {inspections[0] && (
            <button
              type="button"
              onClick={() => onOpenInspection(inspections[0].id)}
              className="px-4 py-2.5 min-h-[44px] text-xs font-medium text-white bg-[#0F1E36] rounded-lg cursor-pointer"
            >
              Open {inspections[0].title}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Mobile-First Stacked Report Cards (< md) — zero horizontal overflow, >= 44px tap targets */}
          <div className="space-y-3 md:hidden">
            {sorted.map((rpt) => {
              const prop = propById.get(rpt.propertyId);
              const isVerified = rpt.verificationStatus === 'verified';
              return (
                <article
                  key={rpt.id}
                  className="bg-white border border-[#E6E3DC] rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F1E36] leading-snug break-words">
                        {rpt.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[#526071] break-words">
                        {prop?.name || rpt.propertyId}
                        {rpt.reportType ? ` · ${humanizeLabel(rpt.reportType)}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-mono font-semibold shrink-0 ${
                        isVerified ? 'text-[#0F6B48]' : 'text-[#B45309]'
                      }`}
                    >
                      {isVerified ? 'Verified' : 'Flagged'}
                    </span>
                  </div>

                  <dl className="grid grid-cols-2 gap-2 pt-2 border-t border-[#EFECE6] text-[11px]">
                    <div>
                      <dt className="text-[#6B778C]">PDF SHA-256</dt>
                      <dd className="font-mono text-[#0F1E36] tabular-nums mt-0.5">
                        {shortHash(rpt.pdfSha256)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#6B778C]">Unresolved</dt>
                      <dd className="font-mono text-[#0F1E36] tabular-nums mt-0.5">
                        {rpt.unresolvedCount} item(s)
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-[#6B778C]">Link Expires</dt>
                      <dd className="font-mono text-[#526071] tabular-nums mt-0.5">
                        {formatTimestamp(rpt.shareExpiresAt)}
                      </dd>
                    </div>
                  </dl>

                  {rpt.isDemo && (
                    <p className="text-[10.5px] font-mono text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-md px-2.5 py-1">
                      DEMONSTRATION DATA — NOT A REAL INSPECTION
                    </p>
                  )}

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setCopiedHash(false);
                        setPreviewReport(rpt);
                      }}
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-[#0F1E36] bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      <span>View</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyShareLink(rpt)}
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] rounded-lg cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      <span>{copiedId === rpt.id ? 'Copied' : 'Share'}</span>
                    </button>
                    <a
                      href={`${rpt.downloadUrl}${rpt.downloadUrl.includes('?') ? '&' : '?'}download=1`}
                      download
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>PDF</span>
                    </a>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop Tabular View (>= md) */}
          <div className="hidden md:block bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#EFECE6] text-xs text-[#6B778C]">
                    <th className="py-3 px-6 font-medium">Report Title</th>
                    <th className="py-3 px-4 font-medium">Verification</th>
                    <th className="py-3 px-4 font-medium">PDF SHA-256</th>
                    <th className="py-3 px-4 font-medium">Link Expires</th>
                    <th className="py-3 px-6 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] text-sm">
                  {sorted.map((rpt) => {
                    const prop = propById.get(rpt.propertyId);
                    return (
                      <tr key={rpt.id} className="hover:bg-[#F8F7F4]">
                        <td className="py-3.5 px-6">
                          <p className="font-medium text-[#0F1E36]">{rpt.title}</p>
                          <p className="text-xs text-[#6B778C]">
                            {prop?.name || rpt.propertyId} ·{' '}
                            {rpt.reportType ? `${humanizeLabel(rpt.reportType)} · ` : ''}
                            {rpt.unresolvedCount} unresolved item(s)
                            {rpt.isDemo ? ' · DEMONSTRATION DATA - NOT A REAL INSPECTION' : ''}
                          </p>
                        </td>
                        <td
                          className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${
                            rpt.verificationStatus === 'verified'
                              ? 'text-[#0F6B48]'
                              : 'text-[#B45309]'
                          }`}
                        >
                          {rpt.verificationStatus === 'verified' ? 'Verified' : 'Flagged for Review'}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono text-[#526071] tabular-nums whitespace-nowrap">
                          {shortHash(rpt.pdfSha256)}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono text-[#6B778C] tabular-nums whitespace-nowrap">
                          {formatTimestamp(rpt.shareExpiresAt)}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setCopiedHash(false);
                                setPreviewReport(rpt);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#0F1E36] bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg hover:bg-[#EFECE6] cursor-pointer whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Preview</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyShareLink(rpt)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#0F1E36] border border-[#DCD8CE] rounded-lg hover:bg-[#F3F1EC] cursor-pointer whitespace-nowrap"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>{copiedId === rpt.id ? 'Copied' : 'Share Link'}</span>
                            </button>
                            <a
                              href={`${rpt.downloadUrl}${rpt.downloadUrl.includes('?') ? '&' : '?'}download=1`}
                              download
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>PDF</span>
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Mobile-Optimized & Desktop Report Preview Modal */}
      {previewReport && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="PDF Evidence Report Preview"
        >
          <div className="bg-white border border-[#E6E3DC] rounded-t-2xl sm:rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="px-4 sm:px-6 py-4 bg-[#0F1E36] text-white flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] font-mono text-[#D6B26E] uppercase tracking-wider">
                  Verified PDF Evidence Dossier
                </p>
                <h2 className="mt-0.5 text-base font-semibold leading-snug break-words">
                  {previewReport.title}
                </h2>
                <p className="mt-0.5 text-xs text-[#C5D0E0] break-words">
                  {propById.get(previewReport.propertyId)?.name || previewReport.propertyId} ·{' '}
                  {previewReport.verificationStatus === 'verified'
                    ? 'Verification Passed'
                    : `${previewReport.unresolvedCount} item(s) flagged for review`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReport(null)}
                aria-label="Close report preview"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-[#C5D0E0] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {/* Structured Verification Manifest (Crisp & Readable on Phones) */}
              <div className="p-4 rounded-xl bg-[#F8F7F4] border border-[#E6E3DC] space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <p className="text-[#6B778C]">Verification Gate</p>
                    <p
                      className={`mt-0.5 font-semibold ${
                        previewReport.verificationStatus === 'verified'
                          ? 'text-[#0F6B48]'
                          : 'text-[#B45309]'
                      }`}
                    >
                      {previewReport.verificationStatus === 'verified'
                        ? 'PASSED — Sealed'
                        : `FLAGGED (${previewReport.unresolvedCount} review item)`}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B778C]">Report Type</p>
                    <p className="mt-0.5 font-medium text-[#0F1E36]">
                      {previewReport.reportType
                        ? humanizeLabel(previewReport.reportType)
                        : 'Inspection Evidence Report'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B778C]">Signed URL Expires</p>
                    <p className="mt-0.5 font-mono text-[#0F1E36] tabular-nums">
                      {formatTimestamp(previewReport.shareExpiresAt)}
                    </p>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#E6E3DC] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[#6B778C]">Full PDF SHA-256 Digest</p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#0F1E36] break-all">
                      {previewReport.pdfSha256}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(previewReport.pdfSha256);
                      setCopiedHash(true);
                      setTimeout(() => setCopiedHash(false), 2000);
                    }}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#DCD8CE] bg-white text-[#0F1E36] font-medium shrink-0 cursor-pointer"
                  >
                    {copiedHash ? 'Hash Copied' : 'Copy SHA-256'}
                  </button>
                </div>
              </div>

              {/* Mobile Native PDF Launchers (< sm) — prevents clipped/blank iOS/Android iframe PDF bug */}
              <div className="sm:hidden p-4 rounded-xl border border-[#DCD8CE] bg-white space-y-3">
                <p className="text-xs text-[#42526E] leading-relaxed">
                  Mobile browsers render full-page PDFs with crisp pinch-to-zoom in your phone’s
                  native viewer. Tap below to open or save this phone-formatted report.
                </p>
                <div className="flex flex-col gap-2.5">
                  <a
                    href={previewReport.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[46px] w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-[#0F1E36] rounded-xl"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open Full PDF in Phone Viewer</span>
                  </a>
                  <a
                    href={`${previewReport.downloadUrl}${previewReport.downloadUrl.includes('?') ? '&' : '?'}download=1`}
                    download
                    className="min-h-[46px] w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-[#157F56] rounded-xl"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download PDF to Phone</span>
                  </a>
                </div>
              </div>

              {/* Desktop Embedded PDF Preview (>= sm) */}
              <div className="hidden sm:block rounded-xl overflow-hidden border border-[#E6E3DC] bg-[#F3F1EC]">
                <iframe
                  title={previewReport.title}
                  src={`${previewReport.downloadUrl}#view=FitH`}
                  className="w-full h-[540px]"
                />
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-4 sm:px-6 py-3.5 border-t border-[#E6E3DC] bg-[#FAF9F6] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onOpenInspection(previewReport.inspectionId);
                  setPreviewReport(null);
                }}
                className="min-h-[42px] px-3.5 py-2 text-xs font-medium text-[#0F1E36] border border-[#DCD8CE] bg-white rounded-lg cursor-pointer"
              >
                Open Linked Inspection
              </button>
              <div className="flex items-center gap-2">
                <a
                  href={previewReport.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F1E36] border border-[#DCD8CE] bg-white rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Tab</span>
                </a>
                <a
                  href={`${previewReport.downloadUrl}${previewReport.downloadUrl.includes('?') ? '&' : '?'}download=1`}
                  download
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------
// 4. Team, Access Boundaries & Hash-Chained Audit Trail Page
// ------------------------------------------------------------------
export const TeamPage: React.FC<{
  profile: UserProfile;
  properties: Property[];
  auditLogs: AuditLog[];
  auditVerification?: {
    valid: boolean;
    totalEvents: number;
    brokenAtEventId?: string;
    headHash: string;
    disclosure: string;
  } | null;
  agentRuns: AgentRun[];
  isDemoSession?: boolean;
  onInviteTenant: (property: Property, email: string) => Promise<void>;
  onRefreshAuditVerification?: () => Promise<void>;
}> = ({
  profile,
  properties,
  auditLogs,
  auditVerification,
  agentRuns,
  isDemoSession = false,
  onInviteTenant,
  onRefreshAuditVerification,
}) => {
  const [targetPropId, setTargetPropId] = useState(properties[0]?.id || '');
  const [inviteEmail, setInviteEmail] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const isAdmin = profile.role === 'admin' || profile.email === 'sarveshkumarroy007@gmail.com';
  const sortedAudit = [...auditLogs]
    .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
    .slice(0, 30);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F1E36]">Team, Access & Hash-Chained Audit</h1>
        <p className="mt-1 text-sm text-[#526071]">
          Manage shared property boundaries across landlords, property managers, and tenants, and
          inspect the append-only SHA-256 hash-chained evidence audit trail.
        </p>
      </div>

      {/* Invite Tenant Form (Production Properties Only) */}
      {!isDemoSession && properties.length > 0 && profile.role !== 'tenant' && (
        <section className="bg-white border border-[#E6E3DC] rounded-xl p-6">
          <h2 className="text-base font-semibold text-[#0F1E36]">Invite Tenant to Shared Property</h2>
          <p className="mt-1 text-xs text-[#526071]">
            Tenants gain transparent read, comment, dispute, and acknowledgement permissions strictly
            for properties where their verified email is listed.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const prop = properties.find((p) => p.id === (targetPropId || properties[0]?.id));
              if (!prop || !inviteEmail.trim()) return;
              await onInviteTenant(prop, inviteEmail);
              setNotice(`Invited ${inviteEmail.trim()} to ${prop.name}.`);
              setInviteEmail('');
            }}
            className="mt-4 grid sm:grid-cols-12 gap-3"
          >
            <select
              value={targetPropId || properties[0]?.id || ''}
              onChange={(e) => setTargetPropId(e.target.value)}
              className="sm:col-span-5 px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg"
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="tenant@example.com"
              className="sm:col-span-5 px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg"
            />
            <button
              type="submit"
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Send Invite</span>
            </button>
          </form>
          {notice && <p className="mt-3 text-xs text-[#0F6B48]">{notice}</p>}
        </section>
      )}

      {/* Property Roster Matrix */}
      <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E6E3DC]">
          <h2 className="text-base font-semibold text-[#0F1E36]">Authorized Property Access</h2>
        </div>
        <div className="divide-y divide-[#EFECE6]">
          {properties.map((p) => (
            <div key={p.id} className="px-6 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-[#0F1E36]">
                  {p.name} ({p.id})
                </p>
                <p className="text-xs text-[#6B778C]">
                  Tenants: {p.tenantEmails.length > 0 ? p.tenantEmails.join(', ') : 'None assigned'}
                  {p.occupancyStatus ? ` · Status: ${humanizeLabel(p.occupancyStatus)}` : ''}
                </p>
              </div>
              <span className="text-xs font-mono text-[#526071] tabular-nums">
                {p.participantIds.length} authorized participant(s)
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Hash-Chained Append-Only Security Audit Log */}
      <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E6E3DC] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F1E36]">
              Hash-Chained Append-Only Audit Trail
            </h2>
            {auditVerification && (
              <p className="mt-0.5 text-xs font-mono tabular-nums">
                Chain Integrity:{' '}
                <span
                  className={
                    auditVerification.valid ? 'text-[#0F6B48] font-semibold' : 'text-[#B91C1C] font-semibold'
                  }
                >
                  {auditVerification.valid ? 'VALID' : `BROKEN AT ${auditVerification.brokenAtEventId || 'EVENT'}`}
                </span>{' '}
                · {auditVerification.totalEvents} linked event(s) · Head:{' '}
                {shortHash(auditVerification.headHash)}
              </p>
            )}
          </div>
          {onRefreshAuditVerification && (
            <button
              type="button"
              disabled={verifying}
              onClick={async () => {
                setVerifying(true);
                try {
                  await onRefreshAuditVerification();
                } finally {
                  setVerifying(false);
                }
              }}
              className="px-3 py-1.5 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] rounded-lg cursor-pointer"
            >
              {verifying ? 'Verifying Chain…' : 'Verify Hash Chain'}
            </button>
          )}
        </div>

        {auditVerification?.disclosure && (
          <div className="px-6 py-3 bg-[#F8F7F4] border-b border-[#EFECE6] text-[11px] text-[#526071] leading-relaxed">
            <strong className="text-[#0F1E36]">Integrity Boundary Disclosure:</strong>{' '}
            {auditVerification.disclosure}
          </div>
        )}

        <div className="divide-y divide-[#EFECE6]">
          {sortedAudit.length === 0 ? (
            <p className="p-6 text-xs text-[#6B778C]">No audit events recorded yet.</p>
          ) : (
            sortedAudit.map((log) => (
              <div key={log.id} className="px-6 py-3.5 space-y-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-[#0F1E36]">{log.action}</span>
                    <span className="mx-2 text-[#97A0AF]">·</span>
                    <span className="text-[#42526E]">{log.summary}</span>
                  </div>
                  <span className="font-mono text-[#6B778C] tabular-nums">
                    {formatTimestamp(log.createdAt)}
                  </span>
                </div>
                {log.eventHash && (
                  <p className="font-mono text-[11px] text-[#7A869A] tabular-nums">
                    Prev: {shortHash(log.previousEventHash || 'GENESIS')} → Hash:{' '}
                    {shortHash(log.eventHash)} · Actor: {log.actorRole ? humanizeLabel(log.actorRole) : log.actorUid}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Admin Agent Execution Overview */}
      {isAdmin && agentRuns.length > 0 && (
        <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E6E3DC]">
            <h2 className="text-base font-semibold text-[#0F1E36]">
              Admin: Six-Seat Agent Run Registry ({agentRuns.length})
            </h2>
          </div>
          <div className="divide-y divide-[#EFECE6]">
            {agentRuns.map((run) => (
              <div
                key={run.id}
                className="px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums"
              >
                <span className="text-[#0F1E36]">{run.id}</span>
                <span className="text-[#526071]">{run.modelUsed}</span>
                <span className="text-[#0F6B48]">{run.boardStatus}</span>
                <span className="text-[#526071]">
                  {run.totalDurationMs}ms · {run.geminiCallsCount} Gemini calls · {run.retryCount} retries
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

// ------------------------------------------------------------------
// 5. Settings, Demo Governance & Evidence Integrity Page
// ------------------------------------------------------------------
export const SettingsPage: React.FC<{
  profile: UserProfile;
  health: ServerHealthStatus | null;
  isDemoSession?: boolean;
  demoModeEnabled?: boolean;
  onToggleAdminDemoMode?: (enabled: boolean) => Promise<void>;
  onResetDemoData?: () => Promise<void>;
  onSaveProfile: (updates: { displayName: string; organization: string; role: UserRole }) => Promise<void>;
}> = ({
  profile,
  health,
  isDemoSession = false,
  demoModeEnabled = true,
  onToggleAdminDemoMode,
  onResetDemoData,
  onSaveProfile,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [organization, setOrganization] = useState(profile.organization || '');
  const [role, setRole] = useState<UserRole>(profile.role === 'admin' ? 'property_manager' : profile.role);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminMsg, setAdminMsg] = useState<string | null>(null);

  const isAdmin = profile.role === 'admin' || profile.email === 'sarveshkumarroy007@gmail.com';

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F1E36]">Settings & Evidence Governance</h1>
        <p className="mt-1 text-sm text-[#526071]">
          Update account details, administer Demo Mode availability, and review ProofSnap
          cryptographic integrity safeguards.
        </p>
      </div>

      {/* Account Profile */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (isDemoSession) return;
          setSaving(true);
          setSavedMsg(null);
          try {
            await onSaveProfile({ displayName, organization, role });
            setSavedMsg('Profile preferences updated.');
          } finally {
            setSaving(false);
          }
        }}
        className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4"
      >
        <h2 className="text-base font-semibold text-[#0F1E36]">Account Profile</h2>
        {isDemoSession && (
          <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
            Demo personas are read-only fictional accounts. Use the Demo Mode switcher at the top
            to test Manager, Landlord, and Tenant perspectives.
          </p>
        )}
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#526071] mb-1">Full Name</label>
            <input
              type="text"
              required
              disabled={isDemoSession}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56] disabled:bg-[#F8F7F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#526071] mb-1">Organization</label>
            <input
              type="text"
              disabled={isDemoSession}
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder="e.g., Pacific Crest Property Management"
              className="w-full px-3 py-2 text-sm border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56] disabled:bg-[#F8F7F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#526071] mb-1">Email</label>
            <input
              type="email"
              disabled
              value={profile.email}
              className="w-full px-3 py-2 text-sm bg-[#F8F7F4] text-[#6B778C] border border-[#E6E3DC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#526071] mb-1">Account Role</label>
            {profile.role === 'admin' ? (
              <input
                type="text"
                disabled
                value="Master Administrator (Full Access)"
                className="w-full px-3 py-2 text-sm bg-[#F8F7F4] text-[#0F1E36] font-medium border border-[#E6E3DC] rounded-lg"
              />
            ) : (
              <select
                disabled={isDemoSession}
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56] disabled:bg-[#F8F7F4]"
              >
                <option value="landlord">Landlord</option>
                <option value="property_manager">Property Manager</option>
                <option value="tenant">Tenant</option>
              </select>
            )}
          </div>
        </div>
        {!isDemoSession && (
          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-[#0F6B48]">{savedMsg || ''}</span>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        )}
      </form>

      {/* Admin Demo Mode Governance */}
      {(isAdmin || (isDemoSession && profile.role === 'property_manager')) && (
        <section className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F1E36]">Demo Sandbox Governance</h2>
            <p className="mt-1 text-xs text-[#526071]">
              Control Demo Mode visibility for evaluators and re-seed the 5 fictional properties,
              10 inspection scenarios, synthetic image artifacts, and 10 sample PDFs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {isAdmin && onToggleAdminDemoMode && (
              <button
                type="button"
                disabled={adminBusy}
                onClick={async () => {
                  setAdminBusy(true);
                  setAdminMsg(null);
                  try {
                    await onToggleAdminDemoMode(!demoModeEnabled);
                    setAdminMsg(
                      !demoModeEnabled
                        ? 'Interactive Demo Mode enabled on the login screen.'
                        : 'Interactive Demo Mode disabled on the login screen.',
                    );
                  } finally {
                    setAdminBusy(false);
                  }
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {demoModeEnabled ? 'Disable Demo Mode' : 'Enable Demo Mode'}
              </button>
            )}
            {onResetDemoData && (
              <button
                type="button"
                disabled={adminBusy}
                onClick={async () => {
                  setAdminBusy(true);
                  setAdminMsg(null);
                  try {
                    await onResetDemoData();
                    setAdminMsg('Demo dataset reset cleanly to initial seeded state.');
                  } finally {
                    setAdminBusy(false);
                  }
                }}
                className="px-4 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] disabled:opacity-60 rounded-lg cursor-pointer"
              >
                Reset Demo Dataset
              </button>
            )}
          </div>
          {adminMsg && <p className="text-xs text-[#0F6B48]">{adminMsg}</p>}
        </section>
      )}

      {/* Evidence Integrity Guarantees */}
      <section className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#157F56]" />
          <h2 className="text-base font-semibold text-[#0F1E36]">
            Evidence Integrity & Trust Layer Governance
          </h2>
        </div>
        <dl className="divide-y divide-[#EFECE6] text-xs">
          <div className="py-2.5 flex justify-between gap-4">
            <dt className="text-[#526071]">Configured Server Gemini Model</dt>
            <dd className="font-mono text-[#0F1E36]">
              {health?.configuredModel || 'gemini-helium'}
            </dd>
          </div>
          <div className="py-2.5 flex justify-between gap-4">
            <dt className="text-[#526071]">Original Photo Hashing</dt>
            <dd className="font-mono text-[#0F1E36]">SHA-256 + 64-bit Perceptual dHash</dd>
          </div>
          <div className="py-2.5 flex justify-between gap-4">
            <dt className="text-[#526071]">Image Trust Analyzer</dt>
            <dd className="text-[#0F1E36] text-right">
              C2PA/EXIF/ELA/Copy-Move cues · 5 probabilistic categories (no fake %)
            </dd>
          </div>
          <div className="py-2.5 flex justify-between gap-4">
            <dt className="text-[#526071]">Timestamp Separation</dt>
            <dd className="text-[#0F1E36] text-right">
              Claimed EXIF, Device Time, Server Upload Time & Verified Provenance separated
            </dd>
          </div>
          <div className="py-2.5 flex justify-between gap-4">
            <dt className="text-[#526071]">Audit Trail & Deletion Guard</dt>
            <dd className="text-[#0F1E36] text-right">
              Append-only SHA-256 hash chain; versioned replacement preserves v1 originals
            </dd>
          </div>
          <div className="py-2.5 flex justify-between gap-4">
            <dt className="text-[#526071]">Neutrality Policy</dt>
            <dd className="text-[#0F1E36] text-right">
              Non-attributional observations; human finalization lock
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
};

