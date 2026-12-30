import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  Download,
  FolderPlus,
  Landmark,
  Layers,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  CLASSIFICATION_META,
  computeInsurancePortfolioStats,
  computeRentPortfolioStats,
  TRUST_CATEGORY_META,
  type Comment,
  type Dispute,
  type Inspection,
  type InspectionImage,
  type InspectionReport,
  type InsuranceClaimCase,
  type PayoutAccount,
  type Property,
  type RentTransaction,
  type SecurityDepositLedger,
  type UserProfile,
  type VisualFinding,
} from '../types/domain';
import { formatMoney, formatTimestamp, humanizeLabel, toMillis } from '../utils/format';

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
  deposits?: SecurityDepositLedger[];
  insuranceClaims?: InsuranceClaimCase[];
  rentTransactions?: RentTransaction[];
  payoutAccounts?: PayoutAccount[];
  isDemoSession?: boolean;
  seedingDemo: boolean;
  onLoadDemo: () => void;
  onAcceptInvite: (property: Property) => void;
  onOpenInspection: (inspectionId: string) => void;
  onOpenProperty: (propertyId: string) => void;
  onOpenRent: () => void;
  onOpenDeposits: () => void;
  onOpenCfo?: () => void;
  onOpenSwarm?: () => void;
  onOpenClaims: () => void;
  onOpenTimeline: () => void;
  onOpenTrustAnalyzer: () => void;
  onOpenReports: () => void;
  onCreatePropertyNav: () => void;
}

/** Smoothly animates integer dashboard KPI counters when filters change. */
function useAnimatedCount(target: number): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }

    const startVal = currentRef.current;
    const delta = target - startVal;
    if (delta === 0) return;

    const duration = 260;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(startVal + delta * eased);
      currentRef.current = next;
      setDisplay(next);
      if (progress < 1) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [target]);

  return display;
}

const AnimatedKpiValue: React.FC<{ value: number; alert?: boolean }> = ({ value, alert }) => {
  const animated = useAnimatedCount(value);
  return (
    <p
      className={`mt-2 text-3xl font-semibold font-mono tabular-nums ${
        alert ? 'text-[#B42318] dark:text-[#F87171]' : 'text-[#0E0E11] dark:text-[#F5F3EE]'
      }`}
    >
      {animated}
    </p>
  );
};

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
  deposits = [],
  insuranceClaims = [],
  rentTransactions = [],
  payoutAccounts = [],
  isDemoSession = false,
  seedingDemo,
  onLoadDemo,
  onAcceptInvite,
  onOpenInspection,
  onOpenProperty,
  onOpenRent,
  onOpenDeposits,
  onOpenCfo,
  onOpenSwarm,
  onOpenClaims,
  onOpenTimeline,
  onOpenTrustAnalyzer,
  onOpenReports,
  onCreatePropertyNav,
}) => {
  const isTenant = profile.role === 'tenant';

  // Dynamic interactive dashboard filters
  const [selectedPropertyScope, setSelectedPropertyScope] = useState<string>('all');
  const [analyticsLens, setAnalyticsLens] = useState<'evidence' | 'rent' | 'deposits' | 'claims'>('evidence');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'finalized' | 'disputed'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const propById = useMemo(() => new Map(properties.map((p) => [p.id, p])), [properties]);

  // Dynamically scoped datasets based on selectedPropertyScope
  const scopedInspections = useMemo(
    () =>
      selectedPropertyScope === 'all'
        ? inspections
        : inspections.filter((i) => i.propertyId === selectedPropertyScope),
    [inspections, selectedPropertyScope],
  );

  const scopedImages = useMemo(
    () =>
      selectedPropertyScope === 'all'
        ? images
        : images.filter((im) => im.propertyId === selectedPropertyScope),
    [images, selectedPropertyScope],
  );

  const scopedFindings = useMemo(
    () =>
      selectedPropertyScope === 'all'
        ? findings
        : findings.filter((f) => f.propertyId === selectedPropertyScope),
    [findings, selectedPropertyScope],
  );

  const scopedDisputes = useMemo(
    () =>
      selectedPropertyScope === 'all'
        ? disputes
        : disputes.filter((d) => d.propertyId === selectedPropertyScope),
    [disputes, selectedPropertyScope],
  );

  const scopedDeposits = useMemo(
    () =>
      selectedPropertyScope === 'all'
        ? deposits
        : deposits.filter((d) => d.propertyId === selectedPropertyScope),
    [deposits, selectedPropertyScope],
  );

  const scopedClaims = useMemo(
    () =>
      selectedPropertyScope === 'all'
        ? insuranceClaims
        : insuranceClaims.filter((c) => c.propertyId === selectedPropertyScope),
    [insuranceClaims, selectedPropertyScope],
  );

  const activeInspections = scopedInspections.filter((i) => i.status !== 'finalized');
  const completedInspections = scopedInspections.filter((i) => i.status === 'finalized');
  const pendingReviews = scopedFindings.filter((f) => f.reviewStatus === 'pending');
  const openDisputes = scopedDisputes.filter((d) => d.status !== 'resolved');
  const newDamageFindings = scopedFindings.filter((f) => f.classification === 'NEW_DAMAGE');
  const flaggedTrustImages = scopedImages.filter(
    (im) =>
      im.trustAssessment?.category === 'INDICATORS_DETECTED' ||
      im.trustAssessment?.category === 'MANUAL_REVIEW_REQUIRED',
  );
  const verifiedImagesCount = Math.max(0, scopedImages.length - flaggedTrustImages.length);

  const filteredInspections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...scopedInspections]
      .filter((insp) => {
        if (statusFilter === 'active' && insp.status === 'finalized') return false;
        if (statusFilter === 'finalized' && insp.status !== 'finalized') return false;
        if (statusFilter === 'disputed' && insp.status !== 'disputed') return false;
        if (!q) return true;
        const propName = propById.get(insp.propertyId)?.name || '';
        return (
          insp.title.toLowerCase().includes(q) ||
          insp.type.toLowerCase().includes(q) ||
          propName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt))
      .slice(0, 10);
  }, [scopedInspections, statusFilter, searchQuery, propById]);

  const depositTotals = useMemo(
    () =>
      scopedDeposits.reduce(
        (acc, dep) => {
          acc.demanded += dep.demandedAmount;
          acc.paid += dep.paidAmount;
          acc.returned += dep.returnedAmount;
          return acc;
        },
        { demanded: 0, paid: 0, returned: 0 },
      ),
    [scopedDeposits],
  );

  const scopedRentTransactions = useMemo(
    () =>
      selectedPropertyScope === 'all'
        ? rentTransactions
        : rentTransactions.filter((t) => t.propertyId === selectedPropertyScope),
    [rentTransactions, selectedPropertyScope],
  );

  const rentStats = useMemo(
    () => computeRentPortfolioStats(scopedRentTransactions),
    [scopedRentTransactions],
  );

  const claimStats = useMemo(() => computeInsurancePortfolioStats(scopedClaims), [scopedClaims]);

  // Dynamic per-property analytics bar data
  const propertyBreakdown = useMemo(() => {
    return properties.map((p) => {
      const pInsps = inspections.filter((i) => i.propertyId === p.id);
      const pImgs = images.filter((im) => im.propertyId === p.id);
      const pDeposits = deposits.filter((d) => d.propertyId === p.id);
      const pClaims = insuranceClaims.filter((c) => c.propertyId === p.id);
      const pRent = rentTransactions.filter((t) => t.propertyId === p.id);
      const pRentStats = computeRentPortfolioStats(pRent);
      const paidDep = pDeposits.reduce((s, d) => s + d.paidAmount, 0);
      const claimedAmt = pClaims.reduce((s, c) => s + c.claimedAmount, 0);
      const hasAlert =
        pImgs.some((im) => im.trustAssessment?.category === 'INDICATORS_DETECTED') ||
        pClaims.some((c) => c.claimStage === 'siu_fraud_hold') ||
        pRentStats.overdueCount > 0;
      return {
        id: p.id,
        name: p.name,
        inspectionCount: pInsps.length,
        imageCount: pImgs.length,
        rentCollected: pRentStats.totalRentCollected,
        rentPending: pRentStats.pendingRentDue,
        paidDeposit: paidDep,
        claimedAmount: claimedAmt,
        hasAlert,
      };
    });
  }, [properties, inspections, images, deposits, insuranceClaims, rentTransactions]);

  const maxBreakdownMetric = useMemo(() => {
    const vals = propertyBreakdown.map((row) =>
      analyticsLens === 'evidence'
        ? Math.max(1, row.imageCount)
        : analyticsLens === 'rent'
          ? Math.max(1, row.rentCollected + row.rentPending)
          : analyticsLens === 'deposits'
            ? Math.max(1, row.paidDeposit)
            : Math.max(1, row.claimedAmount),
    );
    return Math.max(1, ...vals);
  }, [propertyBreakdown, analyticsLens]);

  // ------------------------------------------------------------------
  // TENANT TRANSPARENCY DASHBOARD
  // ------------------------------------------------------------------
  if (isTenant) {
    const assignedProp = properties[0] || null;
    const moveInInspections = scopedInspections.filter((i) => i.type === 'move_in');
    const moveInPhotos = scopedImages.filter((im) =>
      moveInInspections.some((mi) => mi.id === im.inspectionId),
    );
    const landlordComments = comments.filter(
      (c) => c.authorRole === 'landlord' || c.authorRole === 'property_manager',
    );
    const latestFindings = [...scopedFindings]
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt))
      .slice(0, 5);

    return (
      <div className="space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#9A742E] font-medium">
              Tenant Transparency Dashboard
            </p>
            <h1 className="mt-1 text-3xl font-medium text-[#0E0E11] tracking-tight font-editorial">
              Your Shared Property Evidence Record
            </h1>
            <p className="mt-1.5 text-sm text-[#43434A] max-w-2xl">
              Signed in as {profile.displayName} (Tenant). You view the exact same finalized
              move-in photographs, inspection findings, deposit ledgers, and verifiable PDF reports
              as your landlord and property manager.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenTimeline}
              className="px-4 py-2 text-xs font-medium text-[#F5F3EE] bg-[#0E0E11] hover:bg-[#222229] rounded-[9px] cursor-pointer"
            >
              View Chronological Timeline
            </button>
            <button
              type="button"
              onClick={onOpenReports}
              className="px-4 py-2 text-xs font-medium text-[#0E0E11] bg-white border border-[#DCD7CC] hover:bg-[#F0EDE5] rounded-[9px] cursor-pointer"
            >
              Download Reports ({reports.length})
            </button>
          </div>
        </div>

        {/* Incoming Tenant Invitations */}
        {invitedProperties.length > 0 && (
          <div className="bg-white border border-[#0F7652]/35 rounded-[12px] p-5">
            <h2 className="text-sm font-semibold text-[#0E0E11]">Shared Property Invitations</h2>
            <div className="mt-3 divide-y divide-[#EFECE6]">
              {invitedProperties.map((prop) => (
                <div key={prop.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#0E0E11]">{prop.name}</p>
                    <p className="text-xs text-[#686871]">{prop.address}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAcceptInvite(prop)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F7652] hover:bg-[#0B5D40] rounded-[9px] cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Accept Shared Access</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tenant 4-Column Dynamic KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E6E2D8] rounded-[12px] p-5">
            <p className="text-xs font-medium text-[#686871]">Assigned Property</p>
            <p className="mt-2 text-lg font-semibold text-[#0E0E11] truncate">
              {assignedProp ? assignedProp.name : 'None assigned'}
            </p>
            <p className="mt-1 text-xs text-[#686871] truncate">
              {assignedProp ? assignedProp.address : 'Await landlord invitation'}
            </p>
          </div>
          <div className="bg-white border border-[#E6E2D8] rounded-[12px] p-5">
            <p className="text-xs font-medium text-[#686871]">Preserved Move-In Photos</p>
            <AnimatedKpiValue value={moveInPhotos.length} />
            <p className="mt-1 text-xs text-[#686871]">Original baseline files intact</p>
          </div>
          <div className="bg-white border border-[#E6E2D8] rounded-[12px] p-5">
            <p className="text-xs font-medium text-[#686871]">Inspection Sessions</p>
            <AnimatedKpiValue value={scopedInspections.length} />
            <p className="mt-1 text-xs text-[#686871]">
              {completedInspections.length} sealed · {activeInspections.length} active
            </p>
          </div>
          <div className="bg-white border border-[#E6E2D8] rounded-[12px] p-5">
            <p className="text-xs font-medium text-[#686871]">Open Disputes</p>
            <AnimatedKpiValue value={openDisputes.length} alert={openDisputes.length > 0} />
            <p className="mt-1 text-xs text-[#686871]">
              {openDisputes.length > 0 ? 'Comment or request manual review' : 'No active disputes'}
            </p>
          </div>
        </section>

        {/* Rent, Security Deposit & Insurance Claims Summary Strip */}
        {(scopedRentTransactions.length > 0 || scopedDeposits.length > 0 || scopedClaims.length > 0) && (
          <section className="grid md:grid-cols-3 gap-4">
            <div className="ps-macro-card bg-white border border-[#E6E2D8] rounded-[12px] p-5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#686871]">Rent &amp; Owner Returns</p>
                <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0E0E11]">
                  Due {formatMoney(rentStats.pendingRentDue, 'INR')}
                </p>
                <p className="mt-0.5 text-xs text-[#686871] font-mono tabular-nums">
                  Paid {formatMoney(rentStats.totalRentCollected, 'INR')} · Returned{' '}
                  {formatMoney(rentStats.totalReturnedToTenants, 'INR')}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenRent}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#0E0E11] bg-white border border-[#DCD7CC] hover:bg-[#F0EDE5] rounded-[9px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Pay / UPI</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="ps-macro-card bg-white border border-[#E6E2D8] rounded-[12px] p-5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#686871]">Security Deposit Transparency</p>
                <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0E0E11]">
                  Paid {formatMoney(depositTotals.paid, 'INR')}
                </p>
                <p className="mt-0.5 text-xs text-[#686871] font-mono tabular-nums">
                  Returned {formatMoney(depositTotals.returned, 'INR')} · Demanded{' '}
                  {formatMoney(depositTotals.demanded, 'INR')}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenDeposits}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#0E0E11] bg-white border border-[#DCD7CC] hover:bg-[#F0EDE5] rounded-[9px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Open Deposits</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="ps-macro-card bg-white border border-[#E6E2D8] rounded-[12px] p-5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#686871]">
                  Insurance Pre-Policy &amp; FNOL
                </p>
                <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0E0E11]">
                  {formatMoney(claimStats.totalClaimed, 'INR')} Claimed
                </p>
                <p className="mt-0.5 text-xs text-[#686871] font-mono tabular-nums">
                  {claimStats.totalClaims} dossier{claimStats.totalClaims === 1 ? '' : 's'} ·{' '}
                  {claimStats.siuCount} SIU hold{claimStats.siuCount === 1 ? '' : 's'}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenClaims}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#0E0E11] bg-white border border-[#DCD7CC] hover:bg-[#F0EDE5] rounded-[9px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Open Claims</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>
        )}

        {/* Active Disputes Spotlight */}
        {openDisputes.length > 0 && (
          <section className="bg-white border border-[#F5B7B1] rounded-[12px] p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#B42318] inline-flex items-center gap-2">
                <ShieldAlert className="w-4 h-4" />
                <span>Active Dispute Workflow Requiring Attention ({openDisputes.length})</span>
              </h2>
              <button
                type="button"
                onClick={() => onOpenInspection(openDisputes[0].inspectionId)}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-[#B42318] hover:bg-[#911C13] rounded-[9px] cursor-pointer"
              >
                <span>Open Dispute &amp; Respond</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {openDisputes.map((d) => (
              <div key={d.id} className="text-xs text-[#43434A] border-t border-[#FEE2E2] pt-3">
                <p className="font-semibold text-[#0E0E11]">
                  {d.id} · Status: {humanizeLabel(d.status)} · Inspection {d.inspectionId}
                </p>
                <p className="mt-1 leading-relaxed">{d.reason}</p>
              </div>
            ))}
          </section>
        )}

        {/* Move-In Baseline Evidence + Latest Findings & Landlord Comments */}
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-[#E6E2D8] rounded-[12px] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E6E2D8] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0E0E11]">Move-In Baseline Photographs</h2>
              <button
                type="button"
                onClick={onOpenTimeline}
                className="text-xs font-medium text-[#9A742E] hover:underline cursor-pointer"
              >
                Open Full Timeline
              </button>
            </div>
            {moveInPhotos.length === 0 ? (
              <p className="p-6 text-xs text-[#686871]">No move-in photographs recorded yet.</p>
            ) : (
              <div className="p-5 grid sm:grid-cols-2 gap-4">
                {moveInPhotos.slice(0, 4).map((im) => (
                  <div
                    key={im.id}
                    className="border border-[#E6E2D8] rounded-[10px] overflow-hidden bg-[#F6F4EF]"
                  >
                    <img
                      src={im.fileUrl}
                      alt={im.viewpointLabel}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-[4/3] object-cover"
                    />
                    <div className="p-3 bg-white text-xs space-y-0.5">
                      <p className="font-semibold text-[#0E0E11] truncate">{im.viewpointLabel}</p>
                      <p className="font-mono text-[11px] text-[#686871] tabular-nums">
                        {im.id} · {formatTimestamp(im.serverUploadedAt, Boolean(im.isDemo))}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-[#E6E2D8] rounded-[12px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E6E2D8]">
                <h2 className="text-sm font-semibold text-[#0E0E11]">Latest Inspection Findings</h2>
              </div>
              <div className="divide-y divide-[#EFECE6]">
                {latestFindings.length === 0 ? (
                  <p className="p-5 text-xs text-[#686871]">No findings recorded yet.</p>
                ) : (
                  latestFindings.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onOpenInspection(f.inspectionId)}
                      className="w-full text-left px-5 py-3.5 hover:bg-[#F6F4EF] transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-[#0E0E11]">
                        {f.surface} · {CLASSIFICATION_META[f.classification].label}
                      </p>
                      <p className="mt-1 text-xs text-[#43434A] line-clamp-2">{f.observation}</p>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white border border-[#E6E2D8] rounded-[12px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E6E2D8]">
                <h2 className="text-sm font-semibold text-[#0E0E11]">
                  Landlord &amp; Manager Comments ({landlordComments.length})
                </h2>
              </div>
              <div className="divide-y divide-[#EFECE6] max-h-56 overflow-y-auto">
                {landlordComments.length === 0 ? (
                  <p className="p-5 text-xs text-[#686871]">No landlord comments yet.</p>
                ) : (
                  landlordComments.slice(0, 5).map((c) => (
                    <div key={c.id} className="px-5 py-3 text-xs">
                      <p className="font-medium text-[#0E0E11]">
                        {c.authorName} ({humanizeLabel(c.authorRole)}) ·{' '}
                        <span className="font-mono text-[11px] text-[#686871]">
                          {formatTimestamp(c.createdAt, isDemoSession)}
                        </span>
                      </p>
                      <p className="mt-1 text-[#43434A] leading-relaxed">{c.body}</p>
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
  // DYNAMIC LANDLORD / PROPERTY MANAGER COMMAND DASHBOARD
  // ------------------------------------------------------------------
  const kpis = [
    {
      label: selectedPropertyScope === 'all' ? 'Authorized Properties' : 'Selected Property',
      value: selectedPropertyScope === 'all' ? properties.length : 1,
      detail:
        selectedPropertyScope === 'all'
          ? 'Live portfolio scope'
          : propById.get(selectedPropertyScope)?.name || selectedPropertyScope,
    },
    {
      label: 'Active Inspections',
      value: activeInspections.length,
      detail: `${completedInspections.length} finalized`,
    },
    {
      label: 'New Damage Observations',
      value: newDamageFindings.length,
      detail: 'Across room reviews',
    },
    {
      label: 'Pending Reviews',
      value: pendingReviews.length,
      detail: 'Awaiting human sign-off',
    },
    {
      label: 'Disputes & Trust Flags',
      value: openDisputes.length + flaggedTrustImages.length,
      detail: `${openDisputes.length} dispute(s) · ${flaggedTrustImages.length} trust flag(s)`,
      alert: openDisputes.length + flaggedTrustImages.length > 0,
    },
  ];

  const verifiedPct =
    scopedImages.length > 0 ? Math.round((verifiedImagesCount / scopedImages.length) * 100) : 100;

  return (
    <div className="space-y-7">
      {/* Page Heading + Dynamic Property Scope Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[#9A742E] font-medium">
            {profile.role === 'admin'
              ? 'Master Administrator Command Center'
              : profile.role === 'property_manager'
                ? 'Property Manager Command Center'
                : 'Landlord Evidence Command Center'}
          </p>
          <h1 className="mt-1 text-3xl font-medium text-[#0E0E11] tracking-tight font-editorial">
            Portfolio Evidence &amp; Trust Overview
          </h1>
          <p className="mt-1.5 text-sm text-[#43434A]">
            Signed in as {profile.displayName} ({humanizeLabel(profile.role)}). Filter by property
            or analytics lens below to inspect live integrity, deposits, and insurance claims.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenSwarm && (
            <button
              type="button"
              onClick={onOpenSwarm}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0E0E11] bg-white border border-[#DCD7CC] hover:bg-[#F0EDE5] dark:bg-[#14141A] dark:text-[#F5F3EE] dark:border-white/15 dark:hover:bg-[#1E1E26] rounded-[9px] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Cpu className="w-3.5 h-3.5 text-[#9A742E] dark:text-[#D6B26E]" />
              <span>12-Agent Swarm</span>
            </button>
          )}
          {onOpenCfo && (
            <button
              type="button"
              onClick={onOpenCfo}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#F5F3EE] bg-[#0E0E11] hover:bg-[#222229] dark:bg-[#D6B26E] dark:text-[#070708] dark:hover:bg-[#E2C383] rounded-[9px] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Landmark className="w-3.5 h-3.5 text-[#D6B26E] dark:text-[#070708]" />
              <span>Agentic CFO &amp; Stripe</span>
            </button>
          )}
          {!isDemoSession && !properties.some((p) => p.isDemo) && (
            <button
              type="button"
              disabled={seedingDemo}
              onClick={onLoadDemo}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0E0E11] bg-white border border-[#DCD7CC] hover:bg-[#F0EDE5] disabled:opacity-60 rounded-[9px] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#9A742E]" />
              <span>
                {seedingDemo ? 'Preparing Sample Workspace…' : 'Load Sample Property (The Cedars 4B)'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Dynamic Property Scope Selector */}
      {properties.length > 1 && (
        <div
          className="flex items-center gap-1.5 p-1 bg-[#EAE6DC] rounded-[11px] overflow-x-auto"
          role="tablist"
          aria-label="Filter dashboard by property"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedPropertyScope === 'all'}
            onClick={() => setSelectedPropertyScope('all')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-[8px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedPropertyScope === 'all'
                ? 'bg-[#0E0E11] text-[#F5F3EE]'
                : 'text-[#43434A] hover:text-[#0E0E11]'
            }`}
          >
            All Properties ({properties.length})
          </button>
          {properties.map((p) => {
            const active = selectedPropertyScope === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedPropertyScope(p.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-[8px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0E0E11] text-[#F5F3EE]'
                    : 'text-[#43434A] hover:text-[#0E0E11]'
                }`}
              >
                {p.name}
              </button>
            );
          })}
        </div>
      )}

      {/* 5-Column Animated KPI Strip */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="ps-macro-card bg-white border border-[#E6E2D8] rounded-[12px] p-5 hover:border-[#9A742E]/55 dark:hover:border-[#D6B26E]/45"
          >
            <p className="text-xs font-medium text-[#686871]">{kpi.label}</p>
            <AnimatedKpiValue value={kpi.value} alert={kpi.alert} />
            <p className="mt-1 text-xs text-[#686871] truncate">{kpi.detail}</p>
          </div>
        ))}
      </section>

      {/* Dynamic Interactive Portfolio Intelligence & Breakdown Panel */}
      {properties.length > 0 && (
        <section className="bg-[#0C0C0F] text-[#F5F3EE] border border-white/10 rounded-[14px] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-mono text-[#D6B26E]">Live Portfolio Telemetry</p>
              <h2 className="mt-0.5 text-lg font-medium font-editorial text-[#F5F3EE]">
                {analyticsLens === 'evidence'
                  ? 'Evidence Integrity & Photo Volume by Property'
                  : analyticsLens === 'rent'
                    ? 'Monthly Rent Collection & Owner Returns by Property'
                    : analyticsLens === 'deposits'
                      ? 'Security Deposit Capital Paid vs. Returned'
                      : 'Insurance FNOL Exposure & Fraud Hold Distribution'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#16161C] border border-white/10 rounded-[9px]">
              {(
                [
                  { id: 'evidence', label: 'Evidence & Trust' },
                  { id: 'rent', label: 'Rent & Payouts' },
                  { id: 'deposits', label: 'Deposits' },
                  { id: 'claims', label: 'Insurance FNOL' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAnalyticsLens(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-[7px] transition-colors whitespace-nowrap cursor-pointer ${
                    analyticsLens === tab.id
                      ? 'bg-[#D6B26E] text-[#070708]'
                      : 'text-[#A3A09A] hover:text-[#F5F3EE]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Bar Visualizer + Summary Column */}
          <div className="grid lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 space-y-3">
              {propertyBreakdown.map((row) => {
                const rawValue =
                  analyticsLens === 'evidence'
                    ? row.imageCount
                    : analyticsLens === 'rent'
                      ? row.rentCollected + row.rentPending
                      : analyticsLens === 'deposits'
                        ? row.paidDeposit
                        : row.claimedAmount;
                const pct = Math.max(6, Math.round((rawValue / maxBreakdownMetric) * 100));
                const isSelected = selectedPropertyScope === row.id;

                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() =>
                      setSelectedPropertyScope((prev) => (prev === row.id ? 'all' : row.id))
                    }
                    className={`w-full text-left p-2.5 rounded-[9px] border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#191921] border-[#D6B26E]/60'
                        : 'bg-[#121217] border-white/[0.06] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5 gap-3">
                      <span className="font-medium text-[#F5F3EE] truncate">
                        {row.name}{' '}
                        <span className="font-mono text-[11px] text-[#84817B]">· {row.id}</span>
                      </span>
                      <span className="font-mono tabular-nums text-[#D6B26E] shrink-0">
                        {analyticsLens === 'evidence'
                          ? `${row.imageCount} photo${row.imageCount === 1 ? '' : 's'} · ${row.inspectionCount} insp.`
                          : analyticsLens === 'rent'
                            ? `${formatMoney(row.rentCollected, 'INR')} paid · ${formatMoney(row.rentPending, 'INR')} due`
                            : analyticsLens === 'deposits'
                              ? formatMoney(row.paidDeposit, 'INR')
                              : formatMoney(row.claimedAmount, 'INR')}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-white/[0.07] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: row.hasAlert
                            ? '#D6B26E'
                            : analyticsLens === 'claims' || analyticsLens === 'rent'
                              ? '#45C494'
                              : '#D6B26E',
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Dynamic Lens Summary Box */}
            <div className="lg:col-span-4 bg-[#14141A] border border-white/10 rounded-[12px] p-5 space-y-4">
              {analyticsLens === 'evidence' && (
                <>
                  <div>
                    <p className="text-xs text-[#9C9992]">Verified Photo Integrity</p>
                    <p className="mt-1 text-3xl font-semibold font-mono tabular-nums text-[#45C494]">
                      {verifiedPct}%
                    </p>
                    <p className="mt-1 text-xs text-[#9C9992] font-mono tabular-nums">
                      {verifiedImagesCount} clean · {flaggedTrustImages.length} flagged of{' '}
                      {scopedImages.length} total
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenTrustAnalyzer}
                    className="w-full py-2 px-3 text-xs font-medium text-[#070708] bg-[#D6B26E] hover:bg-[#E5C585] rounded-[8px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Open Image Trust Analyzer</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {analyticsLens === 'rent' && (
                <>
                  <div>
                    <p className="text-xs text-[#9C9992]">Rent Collected &amp; Owner Returns</p>
                    <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#F5F3EE]">
                      {formatMoney(rentStats.totalRentCollected, 'INR')}
                    </p>
                    <p className="mt-1 text-xs text-[#45C494] font-mono tabular-nums">
                      Pending: {formatMoney(rentStats.pendingRentDue, 'INR')} · Returned:{' '}
                      {formatMoney(rentStats.totalReturnedToTenants, 'INR')}
                    </p>
                    <p className="mt-1 text-[11px] text-[#9C9992] font-mono">
                      {payoutAccounts.length} verified UPI / Bank rails active
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenRent}
                    className="w-full py-2 px-3 text-xs font-medium text-[#070708] bg-[#D6B26E] hover:bg-[#E5C585] rounded-[8px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Open Rent &amp; Payouts</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {analyticsLens === 'deposits' && (
                <>
                  <div>
                    <p className="text-xs text-[#9C9992]">Security Deposits Paid / Returned</p>
                    <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#F5F3EE]">
                      {formatMoney(depositTotals.paid, 'INR')}
                    </p>
                    <p className="mt-1 text-xs text-[#45C494] font-mono tabular-nums">
                      Returned: {formatMoney(depositTotals.returned, 'INR')} · Demanded:{' '}
                      {formatMoney(depositTotals.demanded, 'INR')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenDeposits}
                    className="w-full py-2 px-3 text-xs font-medium text-[#070708] bg-[#D6B26E] hover:bg-[#E5C585] rounded-[8px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Open Security Deposits</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {analyticsLens === 'claims' && (
                <>
                  <div>
                    <p className="text-xs text-[#9C9992]">Claimed Exposure / SIU Fraud Hold</p>
                    <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#F5F3EE]">
                      {formatMoney(claimStats.totalClaimed, 'INR')}
                    </p>
                    <p className="mt-1 text-xs text-[#F87171] font-mono tabular-nums">
                      SIU Held: {formatMoney(claimStats.fraudHoldExposure, 'INR')} (
                      {claimStats.siuCount} flagged)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenClaims}
                    className="w-full py-2 px-3 text-xs font-medium text-[#070708] bg-[#D6B26E] hover:bg-[#E5C585] rounded-[8px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Open Insurance Claims</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Active Dispute & Image Trust Alerts Strip */}
      {(openDisputes.length > 0 || flaggedTrustImages.length > 0) && (
        <div className="grid lg:grid-cols-2 gap-6">
          {openDisputes.length > 0 && (
            <section className="bg-white border border-[#F5B7B1] rounded-[12px] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#B42318] inline-flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Active Dispute Workflow ({openDisputes.length})</span>
                </h2>
                <button
                  type="button"
                  onClick={() => onOpenInspection(openDisputes[0].inspectionId)}
                  className="text-xs font-medium text-[#B42318] hover:underline cursor-pointer"
                >
                  Open Inspection
                </button>
              </div>
              {openDisputes.slice(0, 2).map((d) => {
                const prop = propById.get(d.propertyId);
                return (
                  <div key={d.id} className="text-xs border-t border-[#FEE2E2] pt-2.5 space-y-1">
                    <p className="font-semibold text-[#0E0E11]">
                      {prop?.name || d.propertyId} · {d.id} · {humanizeLabel(d.status)}
                    </p>
                    <p className="text-[#43434A] line-clamp-2 leading-relaxed">{d.reason}</p>
                  </div>
                );
              })}
            </section>
          )}

          {flaggedTrustImages.length > 0 && (
            <section className="bg-white border border-[#D6B26E]/55 rounded-[12px] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#7D5D22] inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Image Trust Analyzer Alerts ({flaggedTrustImages.length})</span>
                </h2>
                <button
                  type="button"
                  onClick={onOpenTrustAnalyzer}
                  className="text-xs font-medium text-[#7D5D22] hover:underline cursor-pointer"
                >
                  Inspect Trust Layer
                </button>
              </div>
              {flaggedTrustImages.slice(0, 2).map((im) => {
                const cat = im.trustAssessment?.category ?? 'MANUAL_REVIEW_REQUIRED';
                return (
                  <div key={im.id} className="text-xs border-t border-[#F0EDE5] pt-2.5 space-y-1">
                    <p className="font-semibold text-[#0E0E11]">
                      {im.id} · {TRUST_CATEGORY_META[cat].label}
                    </p>
                    <p className="text-[#43434A] line-clamp-2 leading-relaxed">
                      {im.trustAssessment?.summary}
                    </p>
                  </div>
                );
              })}
            </section>
          )}
        </div>
      )}

      {/* Empty State or Dynamic Searchable Activity + Portfolio Grid */}
      {properties.length === 0 ? (
        <div className="bg-white border border-[#E6E2D8] rounded-[14px] p-10 text-center max-w-2xl mx-auto">
          <FolderPlus className="w-8 h-8 text-[#9A742E] mx-auto mb-3" />
          <h2 className="text-xl font-medium font-editorial text-[#0E0E11]">
            Start your first evidence record
          </h2>
          <p className="mt-2 text-sm text-[#43434A] max-w-md mx-auto">
            Register a rental property with rooms and fixtures, or load our clearly marked sample
            workspace with real before-and-after move-in/move-out photographs and CV heatmaps.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onCreatePropertyNav}
              className="px-4 py-2.5 text-sm font-medium text-[#F5F3EE] bg-[#0E0E11] hover:bg-[#222229] rounded-[9px] transition-colors cursor-pointer"
            >
              Register a Property
            </button>
            <button
              type="button"
              disabled={seedingDemo}
              onClick={onLoadDemo}
              className="px-4 py-2.5 text-sm font-medium text-[#0E0E11] bg-white border border-[#DCD7CC] hover:bg-[#F0EDE5] disabled:opacity-60 rounded-[9px] transition-colors cursor-pointer"
            >
              {seedingDemo ? 'Loading Sample…' : 'Load Sample Workspace'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Dynamic Filterable Inspection Activity Table */}
          <div className="lg:col-span-8 bg-white border border-[#E6E2D8] rounded-[12px] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E6E2D8] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#0E0E11]">Inspection Activity</h2>
                <p className="text-xs text-[#686871] font-mono tabular-nums">
                  Showing {filteredInspections.length} of {scopedInspections.length} records
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-0.5 p-0.5 bg-[#F0EDE5] rounded-[8px]">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'active', label: 'Active' },
                      { id: 'finalized', label: 'Finalized' },
                      { id: 'disputed', label: 'Disputed' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setStatusFilter(st.id)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-[6px] transition-colors cursor-pointer ${
                        statusFilter === st.id
                          ? 'bg-white text-[#0E0E11] shadow-xs'
                          : 'text-[#686871] hover:text-[#0E0E11]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#686871] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter inspections…"
                    aria-label="Filter inspections"
                    className="pl-8 pr-3 py-1.5 text-xs bg-[#F6F4EF] border border-[#DCD7CC] rounded-[8px] text-[#0E0E11] w-44 focus:outline-none focus:border-[#9A742E]"
                  />
                </div>
              </div>
            </div>

            {filteredInspections.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#686871]">
                No inspections match the active filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#EFECE6] text-xs text-[#686871]">
                      <th className="py-3 px-6 font-medium">Inspection</th>
                      <th className="py-3 px-4 font-medium">Type</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Updated</th>
                      <th className="py-3 px-6 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6] text-sm">
                    {filteredInspections.map((insp) => {
                      const prop = propById.get(insp.propertyId);
                      const statusColor =
                        insp.status === 'finalized'
                          ? 'text-[#0F7652]'
                          : insp.status === 'disputed'
                            ? 'text-[#B42318]'
                            : 'text-[#9A742E]';
                      return (
                        <tr key={insp.id} className="hover:bg-[#F6F4EF]/80 transition-colors">
                          <td className="py-3.5 px-6">
                            <p className="font-medium text-[#0E0E11]">{insp.title}</p>
                            <p className="text-xs text-[#686871]">
                              {prop?.name || insp.propertyId}
                              {insp.isDemo ? ' · SAMPLE' : ''}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#43434A] whitespace-nowrap">
                            {humanizeLabel(insp.type)}
                          </td>
                          <td
                            className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${statusColor}`}
                          >
                            {humanizeLabel(insp.status)}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#686871] font-mono tabular-nums text-right whitespace-nowrap">
                            {formatTimestamp(insp.updatedAt, Boolean(insp.isDemo))}
                          </td>
                          <td className="py-3.5 px-6 text-right">
                            <button
                              type="button"
                              onClick={() => onOpenInspection(insp.id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#0E0E11] hover:text-[#9A742E] cursor-pointer whitespace-nowrap"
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
            <div className="bg-white border border-[#E6E2D8] rounded-[12px] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E2D8] flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#0E0E11]">Registered Properties</h2>
                <span className="text-xs text-[#686871] font-mono tabular-nums">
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
                      className="w-full text-left px-6 py-3.5 hover:bg-[#F6F4EF] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#0E0E11] truncate">{prop.name}</p>
                        <p className="text-xs text-[#686871] truncate">
                          {prop.address} ·{' '}
                          {prop.occupancyStatus
                            ? humanizeLabel(prop.occupancyStatus)
                            : `${count} insp.`}
                        </p>
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-[#686871] shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>

            {reports.length > 0 && (
              <div className="bg-white border border-[#E6E2D8] rounded-[12px] p-5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#0E0E11]">Downloadable PDF Reports</p>
                  <p className="text-xs text-[#686871]">
                    {reports.length} compiled evidence report{reports.length === 1 ? '' : 's'} ready
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenReports}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F5F3EE] bg-[#0E0E11] hover:bg-[#222229] rounded-[9px] cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-[#D6B26E]" />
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
