import React, { useState } from 'react';
import {
  ArrowUpRight,
  Copy,
  Download,
  FileText,
  History,
  ShieldCheck,
  UserPlus,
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
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------
// 3. Reports Library Page
// ------------------------------------------------------------------
export const ReportsPage: React.FC<{
  properties: Property[];
  inspections: Inspection[];
  reports: InspectionReport[];
  onOpenInspection: (id: string) => void;
}> = ({ properties, inspections, reports, onOpenInspection }) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const propById = new Map(properties.map((p) => [p.id, p]));
  const sorted = [...reports].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F1E36]">Evidence Reports</h1>
        <p className="mt-1 text-sm text-[#526071]">
          Download compiled multi-page PDF inspection reports with embedded photographs, heatmaps,
          SHA-256 checksums, and expiring share URLs.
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
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F1E36] rounded-lg cursor-pointer"
            >
              Open {inspections[0].title}
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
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
                          {prop?.address || rpt.propertyId} · {rpt.unresolvedCount} unresolved item(s)
                        </p>
                      </td>
                      <td
                        className={`py-3.5 px-4 text-xs font-medium ${
                          rpt.verificationStatus === 'verified'
                            ? 'text-[#0F6B48]'
                            : 'text-[#B45309]'
                        }`}
                      >
                        {rpt.verificationStatus === 'verified' ? 'Verified' : 'Flagged for Review'}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-[#526071] tabular-nums">
                        {shortHash(rpt.pdfSha256)}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-[#6B778C] tabular-nums">
                        {formatTimestamp(rpt.shareExpiresAt)}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const fullUrl = new URL(rpt.downloadUrl, window.location.origin).toString();
                              navigator.clipboard.writeText(fullUrl);
                              setCopiedId(rpt.id);
                              setTimeout(() => setCopiedId(null), 2000);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#0F1E36] border border-[#DCD8CE] rounded-lg hover:bg-[#F3F1EC] cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{copiedId === rpt.id ? 'Copied' : 'Share Link'}</span>
                          </button>
                          <a
                            href={rpt.downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg"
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
      )}
    </div>
  );
};

// ------------------------------------------------------------------
// 4. Team & Access Boundaries Page
// ------------------------------------------------------------------
export const TeamPage: React.FC<{
  profile: UserProfile;
  properties: Property[];
  auditLogs: AuditLog[];
  agentRuns: AgentRun[];
  onInviteTenant: (property: Property, email: string) => Promise<void>;
}> = ({ profile, properties, auditLogs, agentRuns, onInviteTenant }) => {
  const [targetPropId, setTargetPropId] = useState(properties[0]?.id || '');
  const [inviteEmail, setInviteEmail] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const isAdmin = profile.role === 'admin' || profile.email === 'sarveshkumarroy007@gmail.com';
  const sortedAudit = [...auditLogs]
    .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
    .slice(0, 20);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F1E36]">Team & Access Boundaries</h1>
        <p className="mt-1 text-sm text-[#526071]">
          Manage shared property invitations across landlords, property managers, and tenants while
          enforcing strict per-property authorization.
        </p>
      </div>

      {/* Invite Tenant Form */}
      {properties.length > 0 && (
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
                <p className="text-sm font-medium text-[#0F1E36]">{p.name}</p>
                <p className="text-xs text-[#6B778C]">
                  Invited Tenants: {p.tenantEmails.length > 0 ? p.tenantEmails.join(', ') : 'None'}
                </p>
              </div>
              <span className="text-xs font-mono text-[#526071] tabular-nums">
                {p.participantIds.length} active member(s)
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Append-Only Security Audit Log */}
      <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E6E3DC] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#0F1E36]">Append-Only Audit Trail</h2>
          <span className="text-xs text-[#6B778C] font-mono tabular-nums">
            {sortedAudit.length} recent events
          </span>
        </div>
        <div className="divide-y divide-[#EFECE6]">
          {sortedAudit.length === 0 ? (
            <p className="p-6 text-xs text-[#6B778C]">No audit events recorded yet.</p>
          ) : (
            sortedAudit.map((log) => (
              <div key={log.id} className="px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-medium text-[#0F1E36]">{log.action}</span>
                  <span className="mx-2 text-[#97A0AF]">·</span>
                  <span className="text-[#42526E]">{log.summary}</span>
                </div>
                <span className="font-mono text-[#6B778C] tabular-nums">
                  {formatTimestamp(log.createdAt)}
                </span>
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
// 5. Settings & Evidence Integrity Page
// ------------------------------------------------------------------
export const SettingsPage: React.FC<{
  profile: UserProfile;
  health: ServerHealthStatus | null;
  onSaveProfile: (updates: { displayName: string; organization: string; role: UserRole }) => Promise<void>;
}> = ({ profile, health, onSaveProfile }) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [organization, setOrganization] = useState(profile.organization || '');
  const [role, setRole] = useState<UserRole>(profile.role === 'admin' ? 'property_manager' : profile.role);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F1E36]">Settings & Evidence Governance</h1>
        <p className="mt-1 text-sm text-[#526071]">
          Update account details and review ProofSnap cryptographic integrity safeguards.
        </p>
      </div>

      {/* Account Profile */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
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
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#526071] mb-1">Full Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#526071] mb-1">Organization</label>
            <input
              type="text"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder="e.g., Pacific Crest Property Management"
              className="w-full px-3 py-2 text-sm border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#526071] mb-1">Verified Email</label>
            <input
              type="email"
              disabled
              value={profile.email}
              className="w-full px-3 py-2 text-sm bg-[#F8F7F4] text-[#6B778C] border border-[#E6E3DC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#526071] mb-1">Account Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
            >
              <option value="landlord">Landlord</option>
              <option value="property_manager">Property Manager</option>
              <option value="tenant">Tenant</option>
            </select>
          </div>
        </div>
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
      </form>

      {/* Evidence Integrity Guarantees */}
      <section className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#157F56]" />
          <h2 className="text-base font-semibold text-[#0F1E36]">
            Evidence Integrity & AI Governance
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
            <dt className="text-[#526071]">Timestamp Distinction</dt>
            <dd className="text-[#0F1E36] text-right">
              Server upload UTC separated from client EXIF metadata
            </dd>
          </div>
          <div className="py-2.5 flex justify-between gap-4">
            <dt className="text-[#526071]">Signed Evidence Delivery</dt>
            <dd className="text-[#0F1E36] text-right">
              HMAC-SHA256 expiring URLs with path confinement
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
