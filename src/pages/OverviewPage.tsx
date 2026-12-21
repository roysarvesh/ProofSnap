import React from 'react';
import { ArrowUpRight, CheckCircle2, FolderPlus, Layers } from 'lucide-react';
import type {
  Dispute,
  Inspection,
  Property,
  UserProfile,
  VisualFinding,
} from '../types/domain';
import { formatTimestamp, humanizeLabel, toMillis } from '../utils/format';

interface OverviewPageProps {
  profile: UserProfile;
  properties: Property[];
  invitedProperties: Property[];
  inspections: Inspection[];
  findings: VisualFinding[];
  disputes: Dispute[];
  seedingDemo: boolean;
  onLoadDemo: () => void;
  onAcceptInvite: (property: Property) => void;
  onOpenInspection: (inspectionId: string) => void;
  onOpenProperty: (propertyId: string) => void;
  onCreatePropertyNav: () => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  profile,
  properties,
  invitedProperties,
  inspections,
  findings,
  disputes,
  seedingDemo,
  onLoadDemo,
  onAcceptInvite,
  onOpenInspection,
  onOpenProperty,
  onCreatePropertyNav,
}) => {
  const activeInspections = inspections.filter((i) => i.status !== 'finalized');
  const completedInspections = inspections.filter((i) => i.status === 'finalized');
  const pendingReviews = findings.filter((f) => f.reviewStatus === 'pending').length;
  const openDisputes = disputes.filter((d) => d.status !== 'resolved').length;

  const recentInspections = [...inspections]
    .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt))
    .slice(0, 8);

  const propById = new Map(properties.map((p) => [p.id, p]));

  const kpis = [
    { label: 'Total Properties', value: properties.length, detail: 'Active portfolio' },
    { label: 'Active Inspections', value: activeInspections.length, detail: 'In progress or review' },
    { label: 'Completed Inspections', value: completedInspections.length, detail: 'Sealed & immutable' },
    { label: 'Pending Reviews', value: pendingReviews, detail: 'Findings awaiting decision' },
    {
      label: 'Disputed Findings',
      value: openDisputes,
      detail: openDisputes > 0 ? 'Requires resolution' : 'No active disputes',
      alert: openDisputes > 0,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Page Heading */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F1E36] tracking-tight">
            Portfolio Evidence Overview
          </h1>
          <p className="mt-1 text-sm text-[#526071]">
            Signed in as {profile.displayName} ({humanizeLabel(profile.role)}). Track inspections,
            pending visual reviews, and cryptographic evidence status.
          </p>
        </div>
        {!properties.some((p) => p.isDemo) && (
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

      {/* Incoming Tenant Invitations */}
      {invitedProperties.length > 0 && (
        <div className="bg-white border border-[#A7F3D0] rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[#0F1E36]">Shared Property Invitations</h2>
          <p className="mt-1 text-xs text-[#526071]">
            You have been invited as a tenant to review transparent inspection records for the
            following property.
          </p>
          <div className="mt-4 divide-y divide-[#EFECE6]">
            {invitedProperties.map((prop) => (
              <div key={prop.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[#0F1E36]">{prop.name}</p>
                  <p className="text-xs text-[#6B778C]">{prop.address}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onAcceptInvite(prop)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Accept Shared Access</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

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
                {recentInspections.length} records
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
                              {prop?.isDemo ? ' · Demo Workspace' : ''}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#526071] whitespace-nowrap">
                            {humanizeLabel(insp.type)}
                          </td>
                          <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${statusColor}`}>
                            {humanizeLabel(insp.status)}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#6B778C] font-mono tabular-nums text-right whitespace-nowrap">
                            {formatTimestamp(insp.updatedAt)}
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

          {/* Properties Snapshot */}
          <div className="lg:col-span-4 bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E6E3DC] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0F1E36]">Registered Properties</h2>
              <span className="text-xs text-[#6B778C] font-mono tabular-nums">
                {properties.length}
              </span>
            </div>
            <div className="divide-y divide-[#EFECE6]">
              {properties.slice(0, 5).map((prop) => {
                const count = inspections.filter((i) => i.propertyId === prop.id).length;
                return (
                  <button
                    key={prop.id}
                    type="button"
                    onClick={() => onOpenProperty(prop.id)}
                    className="w-full text-left px-6 py-4 hover:bg-[#F8F7F4] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#0F1E36] truncate">{prop.name}</p>
                      <p className="text-xs text-[#6B778C] truncate">
                        {prop.address} · {count} inspection{count === 1 ? '' : 's'}
                      </p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[#7A869A] shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
