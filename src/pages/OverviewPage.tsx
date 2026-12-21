import React from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  FolderPlus,
  Layers,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  CLASSIFICATION_META,
  TRUST_CATEGORY_META,
  type Comment,
  type Dispute,
  type Inspection,
  type InspectionImage,
  type InspectionReport,
  type Property,
  type UserProfile,
  type VisualFinding,
} from '../types/domain';
import { formatTimestamp, humanizeLabel, toMillis } from '../utils/format';

interface OverviewPageProps {
  profile: UserProfile;
  properties: Property[];
  invitedProperties: Property[];
  inspections: Inspection[];
  images: InspectionImage[];
  findings: VisualFinding[];
  comments: Comment[];
  disputes: Dispute[];
  reports: InspectionReport[];
  isDemoSession?: boolean;
  seedingDemo: boolean;
  onLoadDemo: () => void;
  onAcceptInvite: (property: Property) => void;
  onOpenInspection: (inspectionId: string) => void;
  onOpenProperty: (propertyId: string) => void;
  onOpenTimeline: () => void;
  onOpenTrustAnalyzer: () => void;
  onOpenReports: () => void;
  onCreatePropertyNav: () => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  profile,
  properties,
  invitedProperties,
  inspections,
  images,
  findings,
  comments,
  disputes,
  reports,
  isDemoSession = false,
  seedingDemo,
  onLoadDemo,
  onAcceptInvite,
  onOpenInspection,
  onOpenProperty,
  onOpenTimeline,
  onOpenTrustAnalyzer,
  onOpenReports,
  onCreatePropertyNav,
}) => {
  const isTenant = profile.role === 'tenant';
  const propById = new Map(properties.map((p) => [p.id, p]));
  const activeInspections = inspections.filter((i) => i.status !== 'finalized');
  const completedInspections = inspections.filter((i) => i.status === 'finalized');
  const pendingReviews = findings.filter((f) => f.reviewStatus === 'pending');
  const openDisputes = disputes.filter((d) => d.status !== 'resolved');
  const newDamageFindings = findings.filter((f) => f.classification === 'NEW_DAMAGE');
  const flaggedTrustImages = images.filter(
    (im) =>
      im.trustAssessment?.category === 'INDICATORS_DETECTED' ||
      im.trustAssessment?.category === 'MANUAL_REVIEW_REQUIRED',
  );

  const recentInspections = [...inspections]
    .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt))
    .slice(0, 8);

  // ------------------------------------------------------------------
  // TENANT TRANSPARENCY DASHBOARD
  // ------------------------------------------------------------------
  if (isTenant) {
    const assignedProp = properties[0] || null;
    const moveInInspections = inspections.filter((i) => i.type === 'move_in');
    const moveInPhotos = images.filter((im) =>
      moveInInspections.some((mi) => mi.id === im.inspectionId),
    );
    const landlordComments = comments.filter(
      (c) => c.authorRole === 'landlord' || c.authorRole === 'property_manager',
    );
    const latestFindings = [...findings]
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt))
      .slice(0, 5);

    return (
      <div className="space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono uppercase tracking-wide text-[#157F56] font-semibold">
              Tenant Transparency Dashboard
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-[#0F1E36] tracking-tight">
              Your Shared Property Evidence Record
            </h1>
            <p className="mt-1 text-sm text-[#526071] max-w-2xl">
              Signed in as {profile.displayName} (Tenant). You have transparent access to the exact
              same finalized move-in photographs, periodic inspections, findings, and PDF reports
              seen by your landlord and property manager.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenTimeline}
              className="px-3.5 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] rounded-lg cursor-pointer"
            >
              View Chronological Timeline
            </button>
            <button
              type="button"
              onClick={onOpenReports}
              className="px-3.5 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] rounded-lg cursor-pointer"
            >
              Download Reports ({reports.length})
            </button>
          </div>
        </div>

        {/* Incoming Tenant Invitations */}
        {invitedProperties.length > 0 && (
          <div className="bg-white border border-[#A7F3D0] rounded-xl p-5">
            <h2 className="text-sm font-semibold text-[#0F1E36]">Shared Property Invitations</h2>
            <div className="mt-3 divide-y divide-[#EFECE6]">
              {invitedProperties.map((prop) => (
                <div key={prop.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#0F1E36]">{prop.name}</p>
                    <p className="text-xs text-[#6B778C]">{prop.address}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAcceptInvite(prop)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Accept Shared Access</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tenant 4-Column KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E6E3DC] rounded-xl p-5">
            <p className="text-xs font-medium text-[#6B778C]">Assigned Property</p>
            <p className="mt-2 text-lg font-semibold text-[#0F1E36] truncate">
              {assignedProp ? assignedProp.name : 'None assigned'}
            </p>
            <p className="mt-1 text-xs text-[#7A869A] truncate">
              {assignedProp ? assignedProp.address : 'Await landlord invitation'}
            </p>
          </div>
          <div className="bg-white border border-[#E6E3DC] rounded-xl p-5">
            <p className="text-xs font-medium text-[#6B778C]">Preserved Move-In Photos</p>
            <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-[#0F1E36]">
              {moveInPhotos.length}
            </p>
            <p className="mt-1 text-xs text-[#7A869A]">Original baseline files intact</p>
          </div>
          <div className="bg-white border border-[#E6E3DC] rounded-xl p-5">
            <p className="text-xs font-medium text-[#6B778C]">Inspection Sessions</p>
            <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-[#0F1E36]">
              {inspections.length}
            </p>
            <p className="mt-1 text-xs text-[#7A869A]">
              {completedInspections.length} sealed · {activeInspections.length} active
            </p>
          </div>
          <div className="bg-white border border-[#E6E3DC] rounded-xl p-5">
            <p className="text-xs font-medium text-[#6B778C]">Open Disputes</p>
            <p
              className={`mt-2 text-3xl font-semibold font-mono tabular-nums ${
                openDisputes.length > 0 ? 'text-[#B91C1C]' : 'text-[#0F6B48]'
              }`}
            >
              {openDisputes.length}
            </p>
            <p className="mt-1 text-xs text-[#7A869A]">
              {openDisputes.length > 0 ? 'Comment or request manual review' : 'No active disputes'}
            </p>
          </div>
        </section>

        {/* Active Disputes Spotlight */}
        {openDisputes.length > 0 && (
          <section className="bg-white border border-[#FECACA] rounded-xl p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#991B1B] inline-flex items-center gap-2">
                <ShieldAlert className="w-4 h-4" />
                <span>Active Dispute Workflow Requiring Attention ({openDisputes.length})</span>
              </h2>
              <button
                type="button"
                onClick={() => onOpenInspection(openDisputes[0].inspectionId)}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-[#991B1B] hover:bg-[#7F1D1D] rounded-lg cursor-pointer"
              >
                <span>Open Dispute & Respond</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {openDisputes.map((d) => (
              <div key={d.id} className="text-xs text-[#42526E] border-t border-[#FEE2E2] pt-3">
                <p className="font-semibold text-[#0F1E36]">
                  {d.id} · Status: {humanizeLabel(d.status)} · Inspection {d.inspectionId}
                </p>
                <p className="mt-1 leading-relaxed">{d.reason}</p>
              </div>
            ))}
          </section>
        )}

        {/* Move-In Baseline Evidence + Latest Findings & Landlord Comments */}
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E6E3DC] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0F1E36]">Move-In Baseline Photographs</h2>
              <button
                type="button"
                onClick={onOpenTimeline}
                className="text-xs font-medium text-[#157F56] hover:underline cursor-pointer"
              >
                Open Full Timeline
              </button>
            </div>
            {moveInPhotos.length === 0 ? (
              <p className="p-6 text-xs text-[#6B778C]">No move-in photographs recorded yet.</p>
            ) : (
              <div className="p-5 grid sm:grid-cols-2 gap-4">
                {moveInPhotos.slice(0, 4).map((im) => (
                  <div
                    key={im.id}
                    className="border border-[#E6E3DC] rounded-lg overflow-hidden bg-[#F8F7F4]"
                  >
                    <img
                      src={im.fileUrl}
                      alt={im.viewpointLabel}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-[4/3] object-cover"
                    />
                    <div className="p-3 bg-white text-xs space-y-0.5">
                      <p className="font-semibold text-[#0F1E36] truncate">{im.viewpointLabel}</p>
                      <p className="font-mono text-[11px] text-[#6B778C] tabular-nums">
                        {im.id} · {formatTimestamp(im.serverUploadedAt, Boolean(im.isDemo))}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-6">
            {/* Latest Inspection Findings */}
            <div className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E6E3DC]">
                <h2 className="text-sm font-semibold text-[#0F1E36]">Latest Inspection Findings</h2>
              </div>
              <div className="divide-y divide-[#EFECE6]">
                {latestFindings.length === 0 ? (
                  <p className="p-5 text-xs text-[#6B778C]">No findings recorded yet.</p>
                ) : (
                  latestFindings.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onOpenInspection(f.inspectionId)}
                      className="w-full text-left px-5 py-3.5 hover:bg-[#F8F7F4] transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-[#0F1E36]">
                        {f.surface} · {CLASSIFICATION_META[f.classification].label}
                      </p>
                      <p className="mt-1 text-xs text-[#526071] line-clamp-2">{f.observation}</p>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Landlord / Manager Comments */}
            <div className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E6E3DC]">
                <h2 className="text-sm font-semibold text-[#0F1E36]">
                  Landlord & Manager Comments ({landlordComments.length})
                </h2>
              </div>
              <div className="divide-y divide-[#EFECE6] max-h-56 overflow-y-auto">
                {landlordComments.length === 0 ? (
                  <p className="p-5 text-xs text-[#6B778C]">No landlord comments yet.</p>
                ) : (
                  landlordComments.slice(0, 5).map((c) => (
                    <div key={c.id} className="px-5 py-3 text-xs">
                      <p className="font-medium text-[#0F1E36]">
                        {c.authorName} ({humanizeLabel(c.authorRole)}) ·{' '}
                        <span className="font-mono text-[11px] text-[#6B778C]">
                          {formatTimestamp(c.createdAt, isDemoSession)}
                        </span>
                      </p>
                      <p className="mt-1 text-[#42526E] leading-relaxed">{c.body}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // LANDLORD / PROPERTY MANAGER DASHBOARD
  // ------------------------------------------------------------------
  const kpis = [
    { label: 'Authorized Properties', value: properties.length, detail: 'Active portfolio' },
    { label: 'Active Inspections', value: activeInspections.length, detail: 'In progress or review' },
    { label: 'New Damage Observations', value: newDamageFindings.length, detail: 'Across room reviews' },
    { label: 'Pending Reviews', value: pendingReviews.length, detail: 'Awaiting human decision' },
    {
      label: 'Disputes & Trust Flags',
      value: openDisputes.length + flaggedTrustImages.length,
      detail: `${openDisputes.length} dispute(s) · ${flaggedTrustImages.length} trust flag(s)`,
      alert: openDisputes.length + flaggedTrustImages.length > 0,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Page Heading */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wide text-[#157F56] font-semibold">
            {profile.role === 'property_manager'
              ? 'Property Manager Evidence Dashboard'
              : 'Landlord Evidence Dashboard'}
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-[#0F1E36] tracking-tight">
            Portfolio Evidence & Trust Overview
          </h1>
          <p className="mt-1 text-sm text-[#526071]">
            Signed in as {profile.displayName} ({humanizeLabel(profile.role)}). Monitor inspection
            schedules, visual comparisons, Image Trust Analyzer alerts, and tenant dispute
            workflows.
          </p>
        </div>
        {!isDemoSession && !properties.some((p) => p.isDemo) && (
          <button
            type="button"
            disabled={seedingDemo}
            onClick={onLoadDemo}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-[#157F56]" />
            <span>{seedingDemo ? 'Preparing Demo Workspace…' : 'Load Demo Workspace (The Cedars 4B)'}</span>
          </button>
        )}
      </div>

      {/* 5-Column KPI Strip */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E6E3DC] rounded-xl p-5">
            <p className="text-xs font-medium text-[#6B778C]">{kpi.label}</p>
            <p
              className={`mt-2 text-3xl font-semibold font-mono tabular-nums ${
                kpi.alert ? 'text-[#B91C1C]' : 'text-[#0F1E36]'
              }`}
            >
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-[#7A869A]">{kpi.detail}</p>
          </div>
        ))}
      </section>

      {/* Active Dispute & Image Trust Alerts Strip */}
      {(openDisputes.length > 0 || flaggedTrustImages.length > 0) && (
        <div className="grid lg:grid-cols-2 gap-6">
          {openDisputes.length > 0 && (
            <section className="bg-white border border-[#FECACA] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#991B1B] inline-flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Active Dispute Workflow ({openDisputes.length})</span>
                </h2>
                <button
                  type="button"
                  onClick={() => onOpenInspection(openDisputes[0].inspectionId)}
                  className="text-xs font-medium text-[#991B1B] hover:underline cursor-pointer"
                >
                  Open Inspection
                </button>
              </div>
              {openDisputes.slice(0, 2).map((d) => {
                const prop = propById.get(d.propertyId);
                return (
                  <div key={d.id} className="text-xs border-t border-[#FEE2E2] pt-2.5 space-y-1">
                    <p className="font-semibold text-[#0F1E36]">
                      {prop?.name || d.propertyId} · {d.id} · {humanizeLabel(d.status)}
                    </p>
                    <p className="text-[#526071] line-clamp-2 leading-relaxed">{d.reason}</p>
                  </div>
                );
              })}
            </section>
          )}

          {flaggedTrustImages.length > 0 && (
            <section className="bg-white border border-[#FDE68A] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#92400E] inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Image Trust Analyzer Alerts ({flaggedTrustImages.length})</span>
                </h2>
                <button
                  type="button"
                  onClick={onOpenTrustAnalyzer}
                  className="text-xs font-medium text-[#92400E] hover:underline cursor-pointer"
                >
                  Inspect Trust Layer
                </button>
              </div>
              {flaggedTrustImages.slice(0, 2).map((im) => {
                const cat = im.trustAssessment?.category ?? 'MANUAL_REVIEW_REQUIRED';
                return (
                  <div key={im.id} className="text-xs border-t border-[#FEF3C7] pt-2.5 space-y-1">
                    <p className="font-semibold text-[#0F1E36]">
                      {im.id} · {TRUST_CATEGORY_META[cat].label}
                    </p>
                    <p className="text-[#526071] line-clamp-2 leading-relaxed">
                      {im.trustAssessment?.summary}
                    </p>
                  </div>
                );
              })}
            </section>
          )}
        </div>
      )}

      {/* Empty State or Activity + Portfolio Grid */}
      {properties.length === 0 ? (
        <div className="bg-white border border-[#E6E3DC] rounded-xl p-10 text-center max-w-2xl mx-auto">
          <FolderPlus className="w-8 h-8 text-[#157F56] mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-[#0F1E36]">Start your first evidence record</h2>
          <p className="mt-2 text-sm text-[#526071] max-w-md mx-auto">
            Register a rental property with rooms and fixtures, or load our clearly marked demo
            workspace with real before-and-after move-in/move-out photographs and CV heatmaps.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onCreatePropertyNav}
              className="px-4 py-2.5 text-sm font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] rounded-lg transition-colors cursor-pointer"
            >
              Register a Property
            </button>
            <button
              type="button"
              disabled={seedingDemo}
              onClick={onLoadDemo}
              className="px-4 py-2.5 text-sm font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {seedingDemo ? 'Loading Demo…' : 'Load Demo Workspace'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Recent Inspection Activity Table */}
          <div className="lg:col-span-8 bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E6E3DC] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0F1E36]">Recent Inspection Activity</h2>
              <span className="text-xs text-[#6B778C] font-mono tabular-nums">
                {recentInspections.length} of {inspections.length} records
              </span>
            </div>
            {recentInspections.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#6B778C]">
                No inspections recorded yet. Open a property to start a Move-In or Move-Out
                inspection.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#EFECE6] text-xs text-[#6B778C]">
                      <th className="py-3 px-6 font-medium">Inspection</th>
                      <th className="py-3 px-4 font-medium">Type</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Updated</th>
                      <th className="py-3 px-6 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6] text-sm">
                    {recentInspections.map((insp) => {
                      const prop = propById.get(insp.propertyId);
                      const statusColor =
                        insp.status === 'finalized'
                          ? 'text-[#0F6B48]'
                          : insp.status === 'disputed'
                            ? 'text-[#B91C1C]'
                            : 'text-[#B45309]';
                      return (
                        <tr key={insp.id} className="hover:bg-[#F8F7F4]/80 transition-colors">
                          <td className="py-3.5 px-6">
                            <p className="font-medium text-[#0F1E36]">{insp.title}</p>
                            <p className="text-xs text-[#6B778C]">
                              {prop?.name || insp.propertyId}
                              {insp.isDemo ? ' · DEMO DATA' : ''}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#526071] whitespace-nowrap">
                            {humanizeLabel(insp.type)}
                          </td>
                          <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${statusColor}`}>
                            {humanizeLabel(insp.status)}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#6B778C] font-mono tabular-nums text-right whitespace-nowrap">
                            {formatTimestamp(insp.updatedAt, Boolean(insp.isDemo))}
                          </td>
                          <td className="py-3.5 px-6 text-right">
                            <button
                              type="button"
                              onClick={() => onOpenInspection(insp.id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F1E36] hover:text-[#157F56] cursor-pointer whitespace-nowrap"
                            >
                              <span>Open</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Properties Snapshot + Quick Reports Link */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E3DC] flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#0F1E36]">Registered Properties</h2>
                <span className="text-xs text-[#6B778C] font-mono tabular-nums">
                  {properties.length}
                </span>
              </div>
              <div className="divide-y divide-[#EFECE6]">
                {properties.slice(0, 6).map((prop) => {
                  const count = inspections.filter((i) => i.propertyId === prop.id).length;
                  return (
                    <button
                      key={prop.id}
                      type="button"
                      onClick={() => onOpenProperty(prop.id)}
                      className="w-full text-left px-6 py-3.5 hover:bg-[#F8F7F4] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#0F1E36] truncate">{prop.name}</p>
                        <p className="text-xs text-[#6B778C] truncate">
                          {prop.address} · {prop.occupancyStatus ? humanizeLabel(prop.occupancyStatus) : `${count} insp.`}
                        </p>
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-[#7A869A] shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>

            {reports.length > 0 && (
              <div className="bg-white border border-[#E6E3DC] rounded-xl p-5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#0F1E36]">Downloadable PDF Reports</p>
                  <p className="text-xs text-[#6B778C]">
                    {reports.length} compiled evidence report{reports.length === 1 ? '' : 's'} ready
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenReports}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Reports</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

