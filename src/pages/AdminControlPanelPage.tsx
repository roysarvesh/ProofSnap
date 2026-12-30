import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  Building2,
  CheckCircle2,
  Cpu,
  FileText,
  Landmark,
  LifeBuoy,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  AuditChainVerification,
  AuditLog,
  Dispute,
  Inspection,
  InspectionImage,
  InsuranceClaimCase,
  PayoutAccount,
  Property,
  PropertyType,
  PropertyVerificationChecklist,
  PropertyVerificationStatus,
  RentTransaction,
  Room,
  SecurityDepositLedger,
  SupportCase,
  SupportCaseStatus,
  UserProfile,
} from '../types/domain';
import { formatMoney, formatTimestamp, humanizeLabel } from '../utils/format';

type AdminTab = 'properties' | 'transactions' | 'issues' | 'users' | 'governance';
type PropertyFilter = 'all' | 'pending_review' | 'changes_requested' | 'verified' | 'suspended';
type TransactionFilter = 'all' | 'rent' | 'deposit' | 'needs_verification' | 'overdue';
type IssueFilter = 'all' | 'disputes' | 'support' | 'insurance' | 'trust';

interface AdminControlPanelPageProps {
  profile: UserProfile;
  users: UserProfile[];
  properties: Property[];
  rooms: Room[];
  inspections: Inspection[];
  images: InspectionImage[];
  disputes: Dispute[];
  deposits: SecurityDepositLedger[];
  rentTransactions: RentTransaction[];
  payoutAccounts: PayoutAccount[];
  insuranceClaims: InsuranceClaimCase[];
  supportCases: SupportCase[];
  auditLogs: AuditLog[];
  auditVerification: AuditChainVerification | null;
  demoModeEnabled: boolean;
  onVerifyProperty: (
    property: Property,
    payload: {
      verificationStatus: PropertyVerificationStatus;
      verificationNote: string;
      verificationChecklist: PropertyVerificationChecklist;
      name: string;
      address: string;
      unitNumber: string;
      propertyType: PropertyType;
      country: string;
      timezone: string;
    },
  ) => Promise<void>;
  onUpdateSupportCase: (
    supportCase: SupportCase,
    status: SupportCaseStatus,
    adminResolutionNote: string,
  ) => Promise<void>;
  onResolveDispute: (property: Property, dispute: Dispute, note: string) => Promise<void>;
  onGenerateDisputePdf?: (dispute: Dispute) => Promise<string>;
  onVerifyRentTransaction: (tx: RentTransaction) => Promise<void>;
  onVerifyDepositPayment: (deposit: SecurityDepositLedger) => Promise<void>;
  onVerifyAuditChain: () => Promise<void>;
  onToggleDemoMode: (enabled: boolean) => Promise<void>;
  onResetDemoData?: () => Promise<void>;
  onOpenProperty: (propertyId: string) => void;
  onOpenInspection: (inspectionId: string) => void;
  onOpenRent: () => void;
  onOpenDeposits: () => void;
  onOpenClaims: () => void;
  onOpenTrust: () => void;
  onOpenSwarm: () => void;
}

const VERIFICATION_META: Record<
  PropertyVerificationStatus,
  { label: string; textClass: string }
> = {
  verified: {
    label: 'Verified',
    textClass: 'text-emerald-700 dark:text-emerald-400',
  },
  pending_review: {
    label: 'Pending Verification',
    textClass: 'text-amber-700 dark:text-amber-400',
  },
  changes_requested: {
    label: 'Changes Requested',
    textClass: 'text-orange-700 dark:text-orange-400',
  },
  suspended: {
    label: 'Suspended / Hold',
    textClass: 'text-rose-700 dark:text-rose-400',
  },
};

const DEFAULT_CHECKLIST: PropertyVerificationChecklist = {
  addressVerified: false,
  ownershipVerified: false,
  photosBaselineChecked: false,
  tenantRosterChecked: false,
};

export const AdminControlPanelPage: React.FC<AdminControlPanelPageProps> = ({
  profile,
  users,
  properties,
  rooms,
  inspections,
  images,
  disputes,
  deposits,
  rentTransactions,
  payoutAccounts,
  insuranceClaims,
  supportCases,
  auditLogs,
  auditVerification,
  demoModeEnabled,
  onVerifyProperty,
  onUpdateSupportCase,
  onResolveDispute,
  onGenerateDisputePdf,
  onVerifyRentTransaction,
  onVerifyDepositPayment,
  onVerifyAuditChain,
  onToggleDemoMode,
  onResetDemoData,
  onOpenProperty,
  onOpenInspection,
  onOpenRent,
  onOpenDeposits,
  onOpenClaims,
  onOpenTrust,
  onOpenSwarm,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('properties');

  // Property Verification Queue state
  const [propQuery, setPropQuery] = useState('');
  const [propFilter, setPropFilter] = useState<PropertyFilter>('all');
  const [selectedPropId, setSelectedPropId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const [editType, setEditType] = useState<PropertyType>('apartment');
  const [editCountry, setEditCountry] = useState('');
  const [editTimezone, setEditTimezone] = useState('');
  const [editNote, setEditNote] = useState('');
  const [checklist, setChecklist] = useState<PropertyVerificationChecklist>(DEFAULT_CHECKLIST);
  const [savingProp, setSavingProp] = useState(false);

  // Transactions Ledger state
  const [txQuery, setTxQuery] = useState('');
  const [txFilter, setTxFilter] = useState<TransactionFilter>('all');
  const [verifyingTxId, setVerifyingTxId] = useState<string | null>(null);

  // Ongoing Issues Triage state
  const [issueFilter, setIssueFilter] = useState<IssueFilter>('all');
  const [disputeNotes, setDisputeNotes] = useState<Record<string, string>>({});
  const [caseNotes, setCaseNotes] = useState<Record<string, string>>({});
  const [busyIssueId, setBusyIssueId] = useState<string | null>(null);

  // Users Directory state
  const [userQuery, setUserQuery] = useState('');

  // Action feedback banner
  const [feedback, setFeedback] = useState<{ tone: 'emerald' | 'rose'; text: string } | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);
  const [togglingDemo, setTogglingDemo] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);

  const propById = useMemo(
    () => new Map(properties.map((p) => [p.id, p])),
    [properties],
  );

  const flaggedImages = useMemo(
    () =>
      images.filter(
        (img) =>
          img.trustAssessment?.category === 'MANUAL_REVIEW_REQUIRED' ||
          img.trustAssessment?.category === 'INDICATORS_DETECTED',
      ),
    [images],
  );

  const openDisputes = useMemo(
    () => disputes.filter((d) => d.status !== 'resolved'),
    [disputes],
  );

  const activeSupportCases = useMemo(
    () => supportCases.filter((c) => c.status !== 'resolved'),
    [supportCases],
  );

  const siuOrActiveClaims = useMemo(
    () =>
      insuranceClaims.filter(
        (c) =>
          c.claimStage === 'siu_fraud_hold' ||
          c.claimStage === 'adjuster_review' ||
          c.claimStage === 'fnol_submitted',
      ),
    [insuranceClaims],
  );

  // Derived user directory combining explicit user records + any accounts referenced on properties/cases
  const directoryUsers = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of users) {
      map.set(u.uid, u);
    }
    if (!map.has(profile.uid)) {
      map.set(profile.uid, profile);
    }
    for (const prop of properties) {
      if (prop.ownerId && !map.has(prop.ownerId)) {
        map.set(prop.ownerId, {
          uid: prop.ownerId,
          email: 'owner@workspace.local',
          displayName: prop.landlordName || `Owner (${prop.ownerId.slice(0, 8)})`,
          role: 'landlord',
        });
      }
      for (let i = 0; i < prop.tenantIds.length; i++) {
        const tid = prop.tenantIds[i];
        if (!map.has(tid)) {
          map.set(tid, {
            uid: tid,
            email: prop.tenantEmails[i] || 'tenant@workspace.local',
            displayName: prop.tenantName || `Tenant (${tid.slice(0, 8)})`,
            role: 'tenant',
          });
        }
      }
    }
    for (const sc of supportCases) {
      if (sc.userId && !map.has(sc.userId)) {
        map.set(sc.userId, {
          uid: sc.userId,
          email: sc.userEmail,
          displayName: sc.userName,
          role: 'tenant',
          phone: sc.contactNumber,
        });
      }
    }
    return Array.from(map.values());
  }, [users, profile, properties, supportCases]);

  // Platform KPIs
  const pendingPropsCount = useMemo(
    () =>
      properties.filter((p) => {
        const st = p.verificationStatus || 'pending_review';
        return st === 'pending_review' || st === 'changes_requested';
      }).length,
    [properties],
  );
  const verifiedPropsCount = useMemo(
    () => properties.filter((p) => p.verificationStatus === 'verified').length,
    [properties],
  );

  const primaryCurrency = useMemo(() => {
    return (
      rentTransactions[0]?.currency ||
      deposits[0]?.currency ||
      properties[0]?.defaultCurrency ||
      'INR'
    );
  }, [rentTransactions, deposits, properties]);

  const totalPlatformVolume = useMemo(() => {
    const rentPaid = rentTransactions
      .filter((t) => t.currency === primaryCurrency)
      .reduce((acc, t) => acc + (t.amountPaid || 0), 0);
    const depositPaid = deposits
      .filter((d) => d.currency === primaryCurrency)
      .reduce((acc, d) => acc + (d.paidAmount || 0), 0);
    return rentPaid + depositPaid;
  }, [rentTransactions, deposits, primaryCurrency]);

  const pendingVerificationTxCount = useMemo(() => {
    const pendingRent = rentTransactions.filter((t) => t.status === 'payment_submitted').length;
    const pendingDep = deposits.filter((d) => d.status === 'payment_submitted').length;
    return pendingRent + pendingDep;
  }, [rentTransactions, deposits]);

  const overdueTxCount = useMemo(
    () => rentTransactions.filter((t) => t.status === 'overdue').length,
    [rentTransactions],
  );

  const totalActiveIssues =
    openDisputes.length +
    activeSupportCases.length +
    siuOrActiveClaims.length +
    flaggedImages.length;

  // Filtered Properties Queue
  const filteredProperties = useMemo(() => {
    const q = propQuery.trim().toLowerCase();
    return properties
      .filter((p) => {
        const status = p.verificationStatus || 'pending_review';
        if (propFilter !== 'all' && status !== propFilter) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.address.toLowerCase().includes(q) ||
          (p.unitNumber || '').toLowerCase().includes(q) ||
          (p.landlordName || '').toLowerCase().includes(q) ||
          (p.tenantName || '').toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rank: Record<PropertyVerificationStatus, number> = {
          pending_review: 0,
          changes_requested: 1,
          suspended: 2,
          verified: 3,
        };
        return (
          rank[a.verificationStatus || 'pending_review'] -
          rank[b.verificationStatus || 'pending_review']
        );
      });
  }, [properties, propQuery, propFilter]);

  const selectedProperty = useMemo(() => {
    if (selectedPropId) {
      const exact = properties.find((p) => p.id === selectedPropId);
      if (exact) return exact;
    }
    return filteredProperties[0] || properties[0] || null;
  }, [selectedPropId, properties, filteredProperties]);

  // Sync inspector fields when selected property changes
  useEffect(() => {
    if (!selectedProperty) return;
    setEditName(selectedProperty.name);
    setEditAddress(selectedProperty.address);
    setEditUnit(selectedProperty.unitNumber || '');
    setEditType(selectedProperty.propertyType);
    setEditCountry(selectedProperty.country || '');
    setEditTimezone(selectedProperty.timezone || '');
    setEditNote(selectedProperty.verificationNote || '');
    setChecklist(selectedProperty.verificationChecklist || DEFAULT_CHECKLIST);
  }, [
    selectedProperty?.id,
    selectedProperty?.updatedAt,
    selectedProperty?.verificationStatus,
  ]);

  const selectedPropRooms = useMemo(
    () => (selectedProperty ? rooms.filter((r) => r.propertyId === selectedProperty.id) : []),
    [rooms, selectedProperty],
  );
  const selectedPropInspections = useMemo(
    () =>
      selectedProperty ? inspections.filter((i) => i.propertyId === selectedProperty.id) : [],
    [inspections, selectedProperty],
  );
  const selectedPropImages = useMemo(
    () => (selectedProperty ? images.filter((im) => im.propertyId === selectedProperty.id) : []),
    [images, selectedProperty],
  );
  const selectedPropFlaggedImages = useMemo(
    () =>
      selectedPropImages.filter(
        (im) =>
          im.trustAssessment?.category === 'MANUAL_REVIEW_REQUIRED' ||
          im.trustAssessment?.category === 'INDICATORS_DETECTED',
      ),
    [selectedPropImages],
  );

  // Unified Cross-User Transactions Ledger
  interface UnifiedTxRow {
    id: string;
    kind: 'rent' | 'deposit';
    propertyId: string;
    propertyName: string;
    label: string;
    payer: string;
    payee: string;
    currency: RentTransaction['currency'];
    amountExpected: number;
    amountSettled: number;
    rail: string;
    reference: string;
    status: string;
    needsVerification: boolean;
    isOverdue: boolean;
    dateLabel: string;
    rawRent?: RentTransaction;
    rawDeposit?: SecurityDepositLedger;
  }

  const unifiedTransactions = useMemo<UnifiedTxRow[]>(() => {
    const rentRows: UnifiedTxRow[] = rentTransactions.map((tx) => {
      const prop = propById.get(tx.propertyId);
      return {
        id: tx.id,
        kind: 'rent',
        propertyId: tx.propertyId,
        propertyName: prop?.name || tx.propertyId,
        label: `${humanizeLabel(tx.category)} · ${tx.billingPeriod}`,
        payer: tx.payerName,
        payee: tx.payeeName,
        currency: tx.currency,
        amountExpected: tx.amountDue + (tx.lateFee || 0),
        amountSettled: tx.amountPaid,
        rail: tx.paymentMethod ? humanizeLabel(tx.paymentMethod) : 'Not recorded',
        reference: tx.utrReference || tx.gatewaySessionId || tx.receiptHash?.slice(0, 12) || '—',
        status: tx.status,
        needsVerification: tx.status === 'payment_submitted',
        isOverdue: tx.status === 'overdue',
        dateLabel: formatTimestamp(tx.paidAt || tx.dueDate || tx.createdAt),
        rawRent: tx,
      };
    });

    const depositRows: UnifiedTxRow[] = deposits.map((dep) => {
      const prop = propById.get(dep.propertyId);
      return {
        id: dep.id,
        kind: 'deposit',
        propertyId: dep.propertyId,
        propertyName: prop?.name || dep.propertyId,
        label: `Security Deposit · ${dep.leaseReference}`,
        payer: dep.tenantName || 'Tenant',
        payee: dep.landlordName,
        currency: dep.currency,
        amountExpected: dep.demandedAmount,
        amountSettled: dep.paidAmount,
        rail: dep.paymentMethod ? humanizeLabel(dep.paymentMethod) : humanizeLabel(dep.custodyType),
        reference: dep.paymentReference || dep.refundReference || '—',
        status: dep.status,
        needsVerification: dep.status === 'payment_submitted',
        isOverdue: false,
        dateLabel: formatTimestamp(dep.paidAt || dep.demandedAt || dep.createdAt),
        rawDeposit: dep,
      };
    });

    const combined = [...rentRows, ...depositRows];
    const q = txQuery.trim().toLowerCase();
    return combined.filter((row) => {
      if (txFilter === 'rent' && row.kind !== 'rent') return false;
      if (txFilter === 'deposit' && row.kind !== 'deposit') return false;
      if (txFilter === 'needs_verification' && !row.needsVerification) return false;
      if (txFilter === 'overdue' && !row.isOverdue) return false;
      if (!q) return true;
      return (
        row.propertyName.toLowerCase().includes(q) ||
        row.label.toLowerCase().includes(q) ||
        row.payer.toLowerCase().includes(q) ||
        row.payee.toLowerCase().includes(q) ||
        row.reference.toLowerCase().includes(q) ||
        row.status.toLowerCase().includes(q)
      );
    });
  }, [rentTransactions, deposits, propById, txQuery, txFilter]);

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    if (!q) return directoryUsers;
    return directoryUsers.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        (u.organization || '').toLowerCase().includes(q) ||
        (u.city || '').toLowerCase().includes(q),
    );
  }, [directoryUsers, userQuery]);

  const handlePropertyDecision = async (status: PropertyVerificationStatus) => {
    if (!selectedProperty) return;
    setSavingProp(true);
    setFeedback(null);
    try {
      await onVerifyProperty(selectedProperty, {
        verificationStatus: status,
        verificationNote: editNote.trim(),
        verificationChecklist: checklist,
        name: editName.trim() || selectedProperty.name,
        address: editAddress.trim() || selectedProperty.address,
        unitNumber: editUnit.trim(),
        propertyType: editType,
        country: editCountry.trim(),
        timezone: editTimezone.trim(),
      });
      setFeedback({
        tone: 'emerald',
        text: `${editName.trim() || selectedProperty.name} marked "${VERIFICATION_META[status].label}" and recorded to the cryptographic audit trail.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'rose',
        text: err instanceof Error ? err.message : 'Unable to save property verification.',
      });
    } finally {
      setSavingProp(false);
    }
  };

  const handleVerifyTx = async (row: UnifiedTxRow) => {
    setVerifyingTxId(row.id);
    setFeedback(null);
    try {
      if (row.kind === 'rent' && row.rawRent) {
        await onVerifyRentTransaction(row.rawRent);
      } else if (row.kind === 'deposit' && row.rawDeposit) {
        await onVerifyDepositPayment(row.rawDeposit);
      }
      setFeedback({
        tone: 'emerald',
        text: `Verified ${row.kind === 'rent' ? 'rent receipt' : 'security deposit payment'} for ${row.propertyName}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'rose',
        text: err instanceof Error ? err.message : 'Unable to verify transaction.',
      });
    } finally {
      setVerifyingTxId(null);
    }
  };

  const handleSupportCaseTransition = async (sc: SupportCase, nextStatus: SupportCaseStatus) => {
    setBusyIssueId(sc.id);
    setFeedback(null);
    try {
      const note = (caseNotes[sc.id] ?? sc.adminResolutionNote ?? '').trim();
      await onUpdateSupportCase(sc, nextStatus, note);
      setFeedback({
        tone: 'emerald',
        text: `Support case ${sc.caseNumber} updated to "${humanizeLabel(nextStatus)}".`,
      });
    } catch (err) {
      setFeedback({
        tone: 'rose',
        text: err instanceof Error ? err.message : 'Unable to update support case.',
      });
    } finally {
      setBusyIssueId(null);
    }
  };

  const handleDisputeResolve = async (dispute: Dispute) => {
    const prop = propById.get(dispute.propertyId);
    if (!prop) return;
    const note = (disputeNotes[dispute.id] || '').trim();
    if (note.length < 4) {
      setFeedback({
        tone: 'rose',
        text: 'Enter a neutral resolution note (at least 4 characters) before resolving a dispute.',
      });
      return;
    }
    setBusyIssueId(dispute.id);
    setFeedback(null);
    try {
      await onResolveDispute(prop, dispute, note);
      setDisputeNotes((prev) => ({ ...prev, [dispute.id]: '' }));
      setFeedback({
        tone: 'emerald',
        text: `Dispute on ${prop.name} resolved with neutral audit entry.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'rose',
        text: err instanceof Error ? err.message : 'Unable to resolve dispute.',
      });
    } finally {
      setBusyIssueId(null);
    }
  };

  const handleRunAuditCheck = async () => {
    setVerifyingChain(true);
    setFeedback(null);
    try {
      await onVerifyAuditChain();
      setFeedback({
        tone: 'emerald',
        text: 'Cryptographic audit chain re-verified across all platform events.',
      });
    } catch (err) {
      setFeedback({
        tone: 'rose',
        text: err instanceof Error ? err.message : 'Audit chain verification failed.',
      });
    } finally {
      setVerifyingChain(false);
    }
  };

  const statusToneClass = (status: string): string => {
    if (['verified', 'returned', 'held', 'resolved', 'approved_for_payout'].includes(status)) {
      return 'text-emerald-700 dark:text-emerald-400';
    }
    if (['overdue', 'siu_fraud_hold', 'rejected', 'suspended', 'open'].includes(status)) {
      return 'text-rose-700 dark:text-rose-400';
    }
    return 'text-amber-700 dark:text-amber-400';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#E6E3DC] dark:border-white/10">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9A742E] dark:text-[#D6B26E]">
            Master Administrator Control Panel
          </p>
          <h1 className="mt-1 text-2xl sm:text-[28px] font-semibold tracking-tight text-[#0E0E11] dark:text-[#F5F3EE]">
            Platform Verification, Transactions &amp; Issue Triage
          </h1>
          <p className="mt-1 text-sm text-[#526071] dark:text-[#9CA3AF]">
            Cross-user visibility across every property, financial ledger, and active incident — with manual verification controls and immutable audit logging.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={verifyingChain}
            onClick={handleRunAuditCheck}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E6E3DC] dark:border-white/15 bg-white dark:bg-[#141419] text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE] hover:border-[#0E0E11] dark:hover:border-[#D6B26E] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${verifyingChain ? 'animate-spin' : ''}`} />
            Verify Audit Chain
          </button>
          <button
            type="button"
            onClick={onOpenSwarm}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#050506] text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5" />
            12-Agent Swarm
          </button>
        </div>
      </div>

      {/* Action Feedback */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
            feedback.tone === 'emerald'
              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/50 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 5-Card Single-Elevation KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <button
          type="button"
          onClick={() => {
            setActiveTab('properties');
            setPropFilter(pendingPropsCount > 0 ? 'pending_review' : 'all');
          }}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 hover:border-[#0E0E11]/40 dark:hover:border-[#D6B26E]/60 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
            Property Queue
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
            {pendingPropsCount}
          </p>
          <p className="mt-1 text-xs text-[#526071] dark:text-[#9CA3AF] font-mono tabular-nums">
            <span className="text-emerald-700 dark:text-emerald-400">{verifiedPropsCount} verified</span> · {properties.length} total
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('transactions')}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 hover:border-[#0E0E11]/40 dark:hover:border-[#D6B26E]/60 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
            Settled Volume
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
            {formatMoney(totalPlatformVolume, primaryCurrency)}
          </p>
          <p className="mt-1 text-xs text-[#526071] dark:text-[#9CA3AF] font-mono tabular-nums">
            {pendingVerificationTxCount} pending check · {overdueTxCount} overdue
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('issues')}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 hover:border-[#0E0E11]/40 dark:hover:border-[#D6B26E]/60 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
            Ongoing Issues
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
            {totalActiveIssues}
          </p>
          <p className="mt-1 text-xs text-[#526071] dark:text-[#9CA3AF] font-mono tabular-nums">
            {openDisputes.length} disputes · {activeSupportCases.length} support · {flaggedImages.length} trust
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 hover:border-[#0E0E11]/40 dark:hover:border-[#D6B26E]/60 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
            Platform Users
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
            {directoryUsers.length}
          </p>
          <p className="mt-1 text-xs text-[#526071] dark:text-[#9CA3AF] font-mono tabular-nums">
            {payoutAccounts.length} payout accounts linked
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('governance')}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 hover:border-[#0E0E11]/40 dark:hover:border-[#D6B26E]/60 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
            Audit Integrity
          </p>
          <p
            className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
              auditVerification?.valid === false
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {auditVerification?.valid === false ? 'Flagged' : 'Verified'}
          </p>
          <p className="mt-1 text-xs text-[#526071] dark:text-[#9CA3AF] font-mono tabular-nums">
            {auditLogs.length} chained events
          </p>
        </button>
      </div>

      {/* Segmented Workbench Tabs */}
      <div
        role="tablist"
        aria-label="Master Admin Workbenches"
        className="flex flex-wrap items-center gap-1.5 border-b border-[#E6E3DC] dark:border-white/10 pb-3"
      >
        {(
          [
            {
              id: 'properties',
              label: `Property Verification (${properties.length})`,
              icon: Building2,
            },
            {
              id: 'transactions',
              label: `All Users' Transactions (${rentTransactions.length + deposits.length})`,
              icon: Banknote,
            },
            {
              id: 'issues',
              label: `Ongoing Issues (${totalActiveIssues})`,
              icon: ShieldAlert,
            },
            {
              id: 'users',
              label: `Users & Roster (${directoryUsers.length})`,
              icon: Users,
            },
            {
              id: 'governance',
              label: 'Governance Blueprint & Controls',
              icon: ShieldCheck,
            },
          ] as Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#0E0E11] text-[#F5F3EE] dark:bg-[#D6B26E] dark:text-[#050506]'
                  : 'text-[#526071] dark:text-[#9CA3AF] hover:text-[#0E0E11] dark:hover:text-[#F5F3EE] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ================================================================= */}
      {/* TAB 1: PROPERTY VERIFICATION QUEUE + MANUAL INSPECTOR             */}
      {/* ================================================================= */}
      {activeTab === 'properties' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Rail: Queue */}
          <div className="lg:col-span-5 rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 overflow-hidden">
            <div className="p-4 border-b border-[#E6E3DC] dark:border-white/10 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#526071] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={propQuery}
                  onChange={(e) => setPropQuery(e.target.value)}
                  placeholder="Search property, address, owner, tenant..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#F6F4EF] dark:bg-[#1A1A22] border border-[#E6E3DC] dark:border-white/10 text-[#0E0E11] dark:text-[#F5F3EE] focus:outline-none focus:border-[#0E0E11] dark:focus:border-[#D6B26E]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'pending_review', label: 'Pending' },
                    { id: 'changes_requested', label: 'Changes Req' },
                    { id: 'verified', label: 'Verified' },
                    { id: 'suspended', label: 'Suspended' },
                  ] as Array<{ id: PropertyFilter; label: string }>
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPropFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      propFilter === f.id
                        ? 'bg-[#0E0E11] text-[#F5F3EE] dark:bg-[#D6B26E] dark:text-[#050506]'
                        : 'text-[#526071] dark:text-[#9CA3AF] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[#E6E3DC] dark:divide-white/10 max-h-[640px] overflow-y-auto">
              {filteredProperties.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#526071] dark:text-[#9CA3AF]">
                  No properties match the current filter.
                </div>
              ) : (
                filteredProperties.map((prop) => {
                  const st = prop.verificationStatus || 'pending_review';
                  const meta = VERIFICATION_META[st];
                  const isSelected = selectedProperty?.id === prop.id;
                  const propImgCount = images.filter((i) => i.propertyId === prop.id).length;
                  const propFlagCount = flaggedImages.filter(
                    (i) => i.propertyId === prop.id,
                  ).length;
                  const propDisputeCount = openDisputes.filter(
                    (d) => d.propertyId === prop.id,
                  ).length;

                  return (
                    <button
                      key={prop.id}
                      type="button"
                      onClick={() => setSelectedPropId(prop.id)}
                      className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#F6F4EF] dark:bg-white/[0.06]'
                          : 'hover:bg-[#F6F4EF]/60 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0E0E11] dark:text-[#F5F3EE] truncate">
                            {prop.name}
                          </p>
                          <p className="text-xs text-[#526071] dark:text-[#9CA3AF] truncate mt-0.5">
                            {prop.unitNumber ? `${prop.unitNumber} · ` : ''}
                            {prop.address}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${meta.textClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#526071] dark:text-[#9CA3AF] font-mono tabular-nums">
                        <span>{prop.id}</span>
                        <span>·</span>
                        <span>Owner: {prop.landlordName || prop.ownerId.slice(0, 10)}</span>
                        <span>·</span>
                        <span>{propImgCount} photos</span>
                        {propFlagCount > 0 && (
                          <>
                            <span>·</span>
                            <span className="text-rose-700 dark:text-rose-400 font-semibold">
                              {propFlagCount} trust flag
                            </span>
                          </>
                        )}
                        {propDisputeCount > 0 && (
                          <>
                            <span>·</span>
                            <span className="text-amber-700 dark:text-amber-400 font-semibold">
                              {propDisputeCount} open dispute
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Pane: Manual Property Verification Inspector */}
          <div className="lg:col-span-7 rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 p-5 space-y-5">
            {!selectedProperty ? (
              <div className="py-16 text-center text-sm text-[#526071] dark:text-[#9CA3AF]">
                Select a property from the verification queue to inspect and verify its details.
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#E6E3DC] dark:border-white/10">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="text-[#526071] dark:text-[#9CA3AF]">
                        {selectedProperty.id}
                      </span>
                      <span className="text-[#526071]">·</span>
                      <span
                        className={`font-semibold ${
                          VERIFICATION_META[selectedProperty.verificationStatus || 'pending_review']
                            .textClass
                        }`}
                      >
                        {
                          VERIFICATION_META[selectedProperty.verificationStatus || 'pending_review']
                            .label
                        }
                      </span>
                      {selectedProperty.verifiedAt && (
                        <>
                          <span className="text-[#526071]">·</span>
                          <span className="text-[#526071] dark:text-[#9CA3AF]">
                            Reviewed {formatTimestamp(selectedProperty.verifiedAt)} by{' '}
                            {selectedProperty.verifiedByName || 'Admin'}
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="mt-1 text-lg font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                      Manual Property Verification — {selectedProperty.name}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenProperty(selectedProperty.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E6E3DC] dark:border-white/15 text-xs font-medium text-[#0E0E11] dark:text-[#F5F3EE] hover:border-[#0E0E11] dark:hover:border-[#D6B26E] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Open Property
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Alert strip if property has flagged evidence photos */}
                {selectedPropFlaggedImages.length > 0 && (
                  <div className="px-4 py-3 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        {selectedPropFlaggedImages.length} evidence photograph(s) on this property triggered forensic trust indicators. Review before approving.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenTrust}
                      className="font-semibold underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Inspect Trust
                    </button>
                  </div>
                )}

                {/* Editable Property Details (Manual Admin Correction) */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
                      1. Verified Property Details (Editable by Admin if Correction Needed)
                    </h3>
                    <span className="text-[11px] text-[#526071] dark:text-[#9CA3AF] font-mono tabular-nums">
                      {selectedPropRooms.length} rooms · {selectedPropInspections.length} inspections
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-[#526071] dark:text-[#9CA3AF] mb-1">
                        Property Name
                      </label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg bg-[#F6F4EF] dark:bg-[#1A1A22] border border-[#E6E3DC] dark:border-white/10 text-[#0E0E11] dark:text-[#F5F3EE]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#526071] dark:text-[#9CA3AF] mb-1">
                        Unit / Flat Number
                      </label>
                      <input
                        type="text"
                        value={editUnit}
                        onChange={(e) => setEditUnit(e.target.value)}
                        placeholder="e.g., Tower B, Flat 604"
                        className="w-full px-3 py-2 text-xs rounded-lg bg-[#F6F4EF] dark:bg-[#1A1A22] border border-[#E6E3DC] dark:border-white/10 text-[#0E0E11] dark:text-[#F5F3EE]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-[#526071] dark:text-[#9CA3AF] mb-1">
                        Street Address &amp; Locality
                      </label>
                      <input
                        type="text"
                        value={editAddress}
                        onChange={(e) => setEditAddress(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg bg-[#F6F4EF] dark:bg-[#1A1A22] border border-[#E6E3DC] dark:border-white/10 text-[#0E0E11] dark:text-[#F5F3EE]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#526071] dark:text-[#9CA3AF] mb-1">
                        Property Type
                      </label>
                      <select
                        value={editType}
                        onChange={(e) => setEditType(e.target.value as PropertyType)}
                        className="w-full px-3 py-2 text-xs rounded-lg bg-[#F6F4EF] dark:bg-[#1A1A22] border border-[#E6E3DC] dark:border-white/10 text-[#0E0E11] dark:text-[#F5F3EE]"
                      >
                        <option value="apartment">Apartment</option>
                        <option value="house">House</option>
                        <option value="condo">Condo</option>
                        <option value="townhouse">Townhouse</option>
                        <option value="commercial">Commercial</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-[#526071] dark:text-[#9CA3AF] mb-1">
                          Country
                        </label>
                        <input
                          type="text"
                          value={editCountry}
                          onChange={(e) => setEditCountry(e.target.value)}
                          placeholder="India"
                          className="w-full px-3 py-2 text-xs rounded-lg bg-[#F6F4EF] dark:bg-[#1A1A22] border border-[#E6E3DC] dark:border-white/10 text-[#0E0E11] dark:text-[#F5F3EE]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#526071] dark:text-[#9CA3AF] mb-1">
                          Timezone
                        </label>
                        <input
                          type="text"
                          value={editTimezone}
                          onChange={(e) => setEditTimezone(e.target.value)}
                          placeholder="Asia/Kolkata"
                          className="w-full px-3 py-2 text-xs rounded-lg bg-[#F6F4EF] dark:bg-[#1A1A22] border border-[#E6E3DC] dark:border-white/10 text-[#0E0E11] dark:text-[#F5F3EE]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Ownership & Tenant Roster summary line */}
                  <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#526071] dark:text-[#9CA3AF]">
                    <span>
                      Landlord:{' '}
                      <strong className="text-[#0E0E11] dark:text-[#F5F3EE]">
                        {selectedProperty.landlordName || selectedProperty.ownerId}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      Tenant:{' '}
                      <strong className="text-[#0E0E11] dark:text-[#F5F3EE]">
                        {selectedProperty.tenantName ||
                          selectedProperty.tenantEmails[0] ||
                          'Vacant / Unassigned'}
                      </strong>
                    </span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      {selectedProperty.participantIds.length} authorized participants
                    </span>
                  </div>
                </div>

                {/* Photographic Baseline Visual Spot-Check */}
                <div className="space-y-2.5 pt-3 border-t border-[#E6E3DC] dark:border-white/10">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
                      2. Visual Evidence Spot-Check ({selectedPropImages.length} sealed captures)
                    </h3>
                    {selectedPropInspections[0] && (
                      <button
                        type="button"
                        onClick={() => onOpenInspection(selectedPropInspections[0].id)}
                        className="text-xs font-medium text-[#9A742E] dark:text-[#D6B26E] hover:underline cursor-pointer"
                      >
                        Open Latest Inspection
                      </button>
                    )}
                  </div>
                  {selectedPropImages.length === 0 ? (
                    <p className="text-xs text-[#526071] dark:text-[#9CA3AF]">
                      No inspection photos uploaded for this property yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {selectedPropImages.slice(0, 6).map((img) => {
                        const flagged =
                          img.trustAssessment?.category === 'MANUAL_REVIEW_REQUIRED' ||
                          img.trustAssessment?.category === 'INDICATORS_DETECTED';
                        return (
                          <button
                            key={img.id}
                            type="button"
                            onClick={() => onOpenInspection(img.inspectionId)}
                            className={`group relative rounded-lg overflow-hidden border text-left cursor-pointer ${
                              flagged
                                ? 'border-rose-500'
                                : 'border-[#E6E3DC] dark:border-white/10'
                            }`}
                            title={`${img.surfaceTag} — ${img.viewpointLabel}`}
                          >
                            <img
                              src={img.fileUrl}
                              alt={img.viewpointLabel}
                              className="w-full h-16 object-cover group-hover:scale-105 transition-transform"
                            />
                            <div className="px-1.5 py-1 bg-white dark:bg-[#1A1A22] text-[10px] truncate text-[#0E0E11] dark:text-[#F5F3EE]">
                              {flagged ? 'Flagged' : img.surfaceTag}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 4-Gate Manual Verification Checklist */}
                <div className="space-y-2.5 pt-3 border-t border-[#E6E3DC] dark:border-white/10">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
                    3. Manual KYC &amp; Integrity Checklist
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        {
                          key: 'addressVerified',
                          label: 'Address & unit number verified',
                        },
                        {
                          key: 'ownershipVerified',
                          label: 'Landlord ownership / mandate checked',
                        },
                        {
                          key: 'photosBaselineChecked',
                          label: 'Baseline photos & trust signals reviewed',
                        },
                        {
                          key: 'tenantRosterChecked',
                          label: 'Tenant & manager access roster confirmed',
                        },
                      ] as Array<{ key: keyof PropertyVerificationChecklist; label: string }>
                    ).map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-[#E6E3DC] dark:border-white/10 text-xs text-[#0E0E11] dark:text-[#F5F3EE] cursor-pointer hover:bg-[#F6F4EF]/60 dark:hover:bg-white/[0.03]"
                      >
                        <input
                          type="checkbox"
                          checked={checklist[item.key]}
                          onChange={(e) =>
                            setChecklist((prev) => ({ ...prev, [item.key]: e.target.checked }))
                          }
                          className="rounded border-[#526071] text-[#0E0E11] focus:ring-0"
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Verification Note & Decision Controls */}
                <div className="space-y-3 pt-3 border-t border-[#E6E3DC] dark:border-white/10">
                  <div>
                    <label className="block text-[11px] font-medium text-[#526071] dark:text-[#9CA3AF] mb-1">
                      Admin Verification Note (recorded in immutable audit trail)
                    </label>
                    <textarea
                      rows={2}
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      placeholder="Document what was manually verified, any corrections made, or changes requested from the owner..."
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F6F4EF] dark:bg-[#1A1A22] border border-[#E6E3DC] dark:border-white/10 text-[#0E0E11] dark:text-[#F5F3EE]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingProp}
                      onClick={() => handlePropertyDecision('verified')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#050506] text-xs font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verify Property
                    </button>
                    <button
                      type="button"
                      disabled={savingProp}
                      onClick={() => handlePropertyDecision('changes_requested')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-500/50 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      disabled={savingProp}
                      onClick={() => handlePropertyDecision('suspended')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-500/50 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Suspend / Hold
                    </button>
                    <button
                      type="button"
                      disabled={savingProp}
                      onClick={() => handlePropertyDecision('pending_review')}
                      className="px-3 py-2 rounded-lg text-xs font-medium text-[#526071] dark:text-[#9CA3AF] hover:text-[#0E0E11] dark:hover:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Mark Pending
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: ALL USERS' TRANSACTIONS LEDGER                             */}
      {/* ================================================================= */}
      {activeTab === 'transactions' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 overflow-hidden">
            <div className="p-4 border-b border-[#E6E3DC] dark:border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#526071] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={txQuery}
                  onChange={(e) => setTxQuery(e.target.value)}
                  placeholder="Search payer, payee, property, UTR, lease ref..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#F6F4EF] dark:bg-[#1A1A22] border border-[#E6E3DC] dark:border-white/10 text-[#0E0E11] dark:text-[#F5F3EE]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All Ledger' },
                    { id: 'rent', label: 'Rent & Returns' },
                    { id: 'deposit', label: 'Security Deposits' },
                    { id: 'needs_verification', label: 'Awaiting Verification' },
                    { id: 'overdue', label: 'Overdue' },
                  ] as Array<{ id: TransactionFilter; label: string }>
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTxFilter(f.id)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      txFilter === f.id
                        ? 'bg-[#0E0E11] text-[#F5F3EE] dark:bg-[#D6B26E] dark:text-[#050506]'
                        : 'text-[#526071] dark:text-[#9CA3AF] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E6E3DC] dark:border-white/10 text-[11px] font-semibold uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
                    <th className="py-3 px-4">Property &amp; Item</th>
                    <th className="py-3 px-4">Counterparties</th>
                    <th className="py-3 px-4">Rail &amp; Ref</th>
                    <th className="py-3 px-4 text-right">Due / Demand</th>
                    <th className="py-3 px-4 text-right">Paid / Settled</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Admin Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E3DC] dark:divide-white/10 text-xs">
                  {unifiedTransactions.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-10 text-center text-[#526071] dark:text-[#9CA3AF]"
                      >
                        No transactions match the current filter.
                      </td>
                    </tr>
                  ) : (
                    unifiedTransactions.map((row) => (
                      <tr
                        key={`${row.kind}_${row.id}`}
                        className="hover:bg-[#F6F4EF]/50 dark:hover:bg-white/[0.02]"
                      >
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                            {row.propertyName}
                          </p>
                          <p className="text-[11px] text-[#526071] dark:text-[#9CA3AF]">
                            {row.label} · {row.dateLabel}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-[#0E0E11] dark:text-[#F5F3EE]">
                          <span>{row.payer}</span>
                          <span className="text-[#526071] mx-1.5">→</span>
                          <span>{row.payee}</span>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-[#0E0E11] dark:text-[#F5F3EE]">{row.rail}</p>
                          <p className="text-[11px] font-mono text-[#526071] dark:text-[#9CA3AF]">
                            {row.reference}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
                          {formatMoney(row.amountExpected, row.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                          {formatMoney(row.amountSettled, row.currency)}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`font-semibold ${statusToneClass(row.status)}`}>
                            {humanizeLabel(row.status)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {row.needsVerification && (
                              <button
                                type="button"
                                disabled={verifyingTxId === row.id}
                                onClick={() => handleVerifyTx(row)}
                                className="px-2.5 py-1 rounded-md bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#050506] text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                              >
                                {verifyingTxId === row.id ? 'Verifying...' : 'Verify Receipt'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                row.kind === 'rent' ? onOpenRent() : onOpenDeposits()
                              }
                              className="text-[11px] font-medium text-[#526071] dark:text-[#9CA3AF] hover:text-[#0E0E11] dark:hover:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Open Ledger
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payout Accounts Oversight Strip */}
          {payoutAccounts.length > 0 && (
            <div className="rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
                  Registered User Payout Coordinates ({payoutAccounts.length})
                </h3>
                <button
                  type="button"
                  onClick={onOpenRent}
                  className="text-xs font-medium text-[#9A742E] dark:text-[#D6B26E] hover:underline cursor-pointer"
                >
                  Manage in Rent &amp; Payouts
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {payoutAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="p-3 rounded-lg border border-[#E6E3DC] dark:border-white/10 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                        {acc.accountHolderName}
                      </span>
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                        {acc.verified ? 'Verified' : 'Unverified'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#526071] dark:text-[#9CA3AF]">
                      {humanizeLabel(acc.role)} · {propById.get(acc.propertyId)?.name || acc.propertyId}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[#0E0E11] dark:text-[#F5F3EE] truncate">
                      {acc.upiId || acc.accountNumberMasked || acc.ibanMasked || humanizeLabel(acc.preferredMethod)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: ONGOING ISSUES & TRIAGE DESK                               */}
      {/* ================================================================= */}
      {activeTab === 'issues' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All Active (${totalActiveIssues})` },
                { id: 'disputes', label: `Disputes (${disputes.length})` },
                { id: 'support', label: `Support Cases (${supportCases.length})` },
                { id: 'insurance', label: `Insurance Claims (${siuOrActiveClaims.length})` },
                { id: 'trust', label: `AI / Tamper Flags (${flaggedImages.length})` },
              ] as Array<{ id: IssueFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setIssueFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  issueFilter === f.id
                    ? 'bg-[#0E0E11] text-[#F5F3EE] dark:bg-[#D6B26E] dark:text-[#050506]'
                    : 'bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 text-[#526071] dark:text-[#9CA3AF]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Disputes Queue */}
          {(issueFilter === 'all' || issueFilter === 'disputes') && (
            <div className="rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E6E3DC] dark:border-white/10 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
                  Landlord / Tenant Condition Disputes ({disputes.length})
                </h3>
                <span className="text-xs font-mono text-rose-700 dark:text-rose-400">
                  {openDisputes.length} open
                </span>
              </div>
              {disputes.length === 0 ? (
                <p className="p-5 text-xs text-[#526071] dark:text-[#9CA3AF]">
                  No disputes on record.
                </p>
              ) : (
                <div className="divide-y divide-[#E6E3DC] dark:divide-white/10">
                  {disputes.map((d) => {
                    const prop = propById.get(d.propertyId);
                    return (
                      <div key={d.id} className="p-4 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                                {prop?.name || d.propertyId}
                              </span>
                              <span className="text-[#526071]">·</span>
                              <span className="text-[#526071] dark:text-[#9CA3AF]">
                                Raised by {d.raisedByName || humanizeLabel(d.raisedByRole)}
                              </span>
                              <span className="text-[#526071]">·</span>
                              <span className={`font-semibold ${statusToneClass(d.status)}`}>
                                {humanizeLabel(d.status)}
                              </span>
                            </div>
                            <p className="mt-1.5 text-xs text-[#0E0E11] dark:text-[#E5E7EB]">
                              {d.reason}
                            </p>
                            {d.resolutionNote && (
                              <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                                Resolution: {d.resolutionNote}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onOpenInspection(d.inspectionId)}
                              className="px-2.5 py-1.5 rounded-lg border border-[#E6E3DC] dark:border-white/15 text-xs font-medium text-[#0E0E11] dark:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Inspect Evidence
                            </button>
                            {onGenerateDisputePdf && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const url = await onGenerateDisputePdf(d);
                                  const a = document.createElement('a');
                                  a.href = url;
                                  a.target = '_blank';
                                  a.rel = 'noopener noreferrer';
                                  a.click();
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E6E3DC] dark:border-white/15 text-xs font-medium text-[#0E0E11] dark:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                Dispute PDF
                              </button>
                            )}
                          </div>
                        </div>
                        {d.status !== 'resolved' && (
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={disputeNotes[d.id] || ''}
                              onChange={(e) =>
                                setDisputeNotes((prev) => ({ ...prev, [d.id]: e.target.value }))
                              }
                              placeholder="Enter neutral resolution rationale (evidence-grounded)..."
                              className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-[#F6F4EF] dark:bg-[#1A1A22] border border-[#E6E3DC] dark:border-white/10 text-[#0E0E11] dark:text-[#F5F3EE]"
                            />
                            <button
                              type="button"
                              disabled={busyIssueId === d.id}
                              onClick={() => handleDisputeResolve(d)}
                              className="px-3.5 py-1.5 rounded-lg bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#050506] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              {busyIssueId === d.id ? 'Saving...' : 'Resolve Dispute'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Support Escalation Cases */}
          {(issueFilter === 'all' || issueFilter === 'support') && (
            <div className="rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E6E3DC] dark:border-white/10 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
                  Customer Support Escalation Cases ({supportCases.length})
                </h3>
                <span className="text-xs font-mono text-amber-700 dark:text-amber-400">
                  {activeSupportCases.length} active
                </span>
              </div>
              {supportCases.length === 0 ? (
                <p className="p-5 text-xs text-[#526071] dark:text-[#9CA3AF]">
                  No support escalation cases registered yet.
                </p>
              ) : (
                <div className="divide-y divide-[#E6E3DC] dark:divide-white/10">
                  {supportCases.map((sc) => (
                    <div key={sc.id} className="p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                              {sc.caseNumber}
                            </span>
                            <span className="text-[#526071]">·</span>
                            <span className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                              {sc.subject}
                            </span>
                            <span className="text-[#526071]">·</span>
                            <span className={`font-semibold ${statusToneClass(sc.status)}`}>
                              {humanizeLabel(sc.status)}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#526071] dark:text-[#9CA3AF]">
                            {sc.userName} ({sc.userEmail}
                            {sc.contactNumber ? ` · ${sc.contactNumber}` : ''}) ·{' '}
                            {humanizeLabel(sc.category)} · {formatTimestamp(sc.createdAt)}
                          </p>
                          <p className="mt-1.5 text-xs text-[#0E0E11] dark:text-[#E5E7EB]">
                            {sc.description}
                          </p>
                          {sc.adminResolutionNote && (
                            <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                              Admin Note ({sc.resolvedByName || 'Admin'}): {sc.adminResolutionNote}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={caseNotes[sc.id] ?? sc.adminResolutionNote ?? ''}
                          onChange={(e) =>
                            setCaseNotes((prev) => ({ ...prev, [sc.id]: e.target.value }))
                          }
                          placeholder="Add admin triage or resolution note..."
                          className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-[#F6F4EF] dark:bg-[#1A1A22] border border-[#E6E3DC] dark:border-white/10 text-[#0E0E11] dark:text-[#F5F3EE]"
                        />
                        <div className="flex items-center gap-1.5 shrink-0">
                          {sc.status !== 'in_progress' && (
                            <button
                              type="button"
                              disabled={busyIssueId === sc.id}
                              onClick={() => handleSupportCaseTransition(sc, 'in_progress')}
                              className="px-3 py-1.5 rounded-lg border border-[#E6E3DC] dark:border-white/15 text-xs font-medium text-[#0E0E11] dark:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              In Progress
                            </button>
                          )}
                          {sc.status !== 'resolved' ? (
                            <button
                              type="button"
                              disabled={busyIssueId === sc.id}
                              onClick={() => handleSupportCaseTransition(sc, 'resolved')}
                              className="px-3 py-1.5 rounded-lg bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#050506] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Resolve Case
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyIssueId === sc.id}
                              onClick={() => handleSupportCaseTransition(sc, 'open')}
                              className="px-3 py-1.5 rounded-lg border border-[#E6E3DC] dark:border-white/15 text-xs font-medium text-[#526071] dark:text-[#9CA3AF] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Reopen
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Insurance FNOL / SIU Holds */}
          {(issueFilter === 'all' || issueFilter === 'insurance') && (
            <div className="rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E6E3DC] dark:border-white/10 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
                  Insurance FNOL &amp; SIU Fraud Holds ({siuOrActiveClaims.length})
                </h3>
                <button
                  type="button"
                  onClick={onOpenClaims}
                  className="text-xs font-medium text-[#9A742E] dark:text-[#D6B26E] hover:underline cursor-pointer"
                >
                  Open Claims Desk
                </button>
              </div>
              {siuOrActiveClaims.length === 0 ? (
                <p className="p-5 text-xs text-[#526071] dark:text-[#9CA3AF]">
                  No active FNOL claims or SIU holds.
                </p>
              ) : (
                <div className="divide-y divide-[#E6E3DC] dark:divide-white/10">
                  {siuOrActiveClaims.map((clm) => (
                    <div
                      key={clm.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                          {clm.policyNumber} · {clm.insurerName} ·{' '}
                          <span className={statusToneClass(clm.claimStage)}>
                            {humanizeLabel(clm.claimStage)}
                          </span>
                        </p>
                        <p className="mt-1 text-[#526071] dark:text-[#9CA3AF]">
                          {propById.get(clm.propertyId)?.name || clm.propertyId} ·{' '}
                          {humanizeLabel(clm.perilType)} · Claimed{' '}
                          <span className="font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
                            {formatMoney(clm.claimedAmount, clm.currency)}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={onOpenClaims}
                        className="px-3 py-1.5 rounded-lg border border-[#E6E3DC] dark:border-white/15 font-medium text-[#0E0E11] dark:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Review Claim
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Flagged AI / Tamper Photos */}
          {(issueFilter === 'all' || issueFilter === 'trust') && (
            <div className="rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E6E3DC] dark:border-white/10 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
                  Forensic AI / Tamper-Flagged Evidence ({flaggedImages.length})
                </h3>
                <button
                  type="button"
                  onClick={onOpenTrust}
                  className="text-xs font-medium text-[#9A742E] dark:text-[#D6B26E] hover:underline cursor-pointer"
                >
                  Open Trust Analyzer
                </button>
              </div>
              {flaggedImages.length === 0 ? (
                <p className="p-5 text-xs text-[#526071] dark:text-[#9CA3AF]">
                  No tampered or suspicious photographs flagged.
                </p>
              ) : (
                <div className="divide-y divide-[#E6E3DC] dark:divide-white/10">
                  {flaggedImages.map((img) => (
                    <div
                      key={img.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={img.fileUrl}
                          alt={img.viewpointLabel}
                          className="w-14 h-12 rounded-md object-cover border border-rose-400 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE] truncate">
                            {propById.get(img.propertyId)?.name || img.propertyId} · {img.surfaceTag}
                          </p>
                          <p className="text-rose-700 dark:text-rose-400 font-medium mt-0.5">
                            {humanizeLabel(img.trustAssessment?.category || 'MANUAL_REVIEW_REQUIRED')}
                          </p>
                          <p className="text-[11px] text-[#526071] dark:text-[#9CA3AF] truncate">
                            {img.trustAssessment?.summary}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenInspection(img.inspectionId)}
                        className="px-3 py-1.5 rounded-lg border border-[#E6E3DC] dark:border-white/15 font-medium text-[#0E0E11] dark:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Inspect Capture
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: USERS & ACCESS DIRECTORY                                   */}
      {/* ================================================================= */}
      {activeTab === 'users' && (
        <div className="rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 overflow-hidden">
          <div className="p-4 border-b border-[#E6E3DC] dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#526071] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search users by name, email, role, organization..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#F6F4EF] dark:bg-[#1A1A22] border border-[#E6E3DC] dark:border-white/10 text-[#0E0E11] dark:text-[#F5F3EE]"
              />
            </div>
            <p className="text-xs text-[#526071] dark:text-[#9CA3AF] font-mono tabular-nums">
              {filteredUsers.length} account(s)
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E6E3DC] dark:border-white/10 text-[11px] font-semibold uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Organization &amp; Region</th>
                  <th className="py-3 px-4 text-right">Properties</th>
                  <th className="py-3 px-4 text-right">Transactions</th>
                  <th className="py-3 px-4 text-right">Open Issues</th>
                  <th className="py-3 px-4 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E3DC] dark:divide-white/10">
                {filteredUsers.map((u) => {
                  const userProps = properties.filter(
                    (p) => p.participantIds.includes(u.uid) || p.ownerId === u.uid,
                  );
                  const userTx = rentTransactions.filter(
                    (t) =>
                      t.payerUid === u.uid ||
                      t.payeeUid === u.uid ||
                      t.participantIds.includes(u.uid),
                  );
                  const userIssues =
                    openDisputes.filter((d) => d.raisedBy === u.uid).length +
                    activeSupportCases.filter((c) => c.userId === u.uid).length;
                  return (
                    <tr
                      key={u.uid}
                      className="hover:bg-[#F6F4EF]/50 dark:hover:bg-white/[0.02]"
                    >
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                          {u.displayName}
                        </p>
                        <p className="text-[11px] text-[#526071] dark:text-[#9CA3AF]">{u.email}</p>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            u.role === 'admin'
                              ? 'text-[#9A742E] dark:text-[#D6B26E]'
                              : 'text-[#0E0E11] dark:text-[#F5F3EE]'
                          }`}
                        >
                          {humanizeLabel(u.role)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#526071] dark:text-[#9CA3AF]">
                        <p className="text-[#0E0E11] dark:text-[#F5F3EE]">
                          {u.organization || 'Individual Account'}
                        </p>
                        <p className="text-[11px]">
                          {[u.city, u.country, u.timezone].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
                        {u.role === 'admin' ? properties.length : userProps.length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
                        {u.role === 'admin' ? rentTransactions.length : userTx.length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
                        {userIssues}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setPropQuery(u.role === 'admin' ? '' : u.displayName);
                              setPropFilter('all');
                              setActiveTab('properties');
                            }}
                            className="text-[11px] font-medium text-[#9A742E] dark:text-[#D6B26E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Properties
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTxQuery(u.role === 'admin' ? '' : u.displayName);
                              setTxFilter('all');
                              setActiveTab('transactions');
                            }}
                            className="text-[11px] font-medium text-[#526071] dark:text-[#9CA3AF] hover:text-[#0E0E11] dark:hover:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Transactions
                          </button>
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

      {/* ================================================================= */}
      {/* TAB 5: CHIEF'S GOVERNANCE BLUEPRINT & PLATFORM CONTROLS           */}
      {/* ================================================================= */}
      {activeTab === 'governance' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 p-5 space-y-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9A742E] dark:text-[#D6B26E]">
                Chief Operations Architecture Research
              </p>
              <h2 className="mt-1 text-base font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                How ProofSnap&apos;s Admin Control Panel Is Designed for Neutral Trust
              </h2>
            </div>

            <div className="divide-y divide-[#E6E3DC] dark:divide-white/10 text-xs">
              <div className="py-3">
                <p className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                  1. 4-Gate Manual Property Verification (Non-Admin Write Lockout)
                </p>
                <p className="mt-1 text-[#526071] dark:text-[#9CA3AF]">
                  Properties enter the queue with explicit address, ownership, baseline-photo, and tenant-roster checks. Only Master Administrators can write verification verdicts (`verified`, `changes_requested`, `suspended`) — database rules reject any non-admin attempt to self-verify.
                </p>
              </div>
              <div className="py-3">
                <p className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                  2. Cross-User Financial Ledger Reconciliation
                </p>
                <p className="mt-1 text-[#526071] dark:text-[#9CA3AF]">
                  Rent payments, owner-to-tenant refunds, security deposits, and verified payout rails are unified in one cross-tenant ledger so Admin can verify pending receipts, spot overdue obligations, and audit UTR/Stripe hashes without switching accounts.
                </p>
              </div>
              <div className="py-3">
                <p className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                  3. Unified Incident Triage Without Erasing Evidence
                </p>
                <p className="mt-1 text-[#526071] dark:text-[#9CA3AF]">
                  Disputes, customer support escalations, insurance SIU holds, and AI/tamper-flagged photos live in a single priority desk. Admin resolutions append neutral rationale records rather than overwriting original photographic evidence.
                </p>
              </div>
              <div className="py-3">
                <p className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                  4. Tamper-Evident Audit Chain &amp; Strict Role Isolation
                </p>
                <p className="mt-1 text-[#526071] dark:text-[#9CA3AF]">
                  Both the Admin Control Panel and the 12-Agent Swarm are completely hidden from landlords, managers, and tenants in the UI and enforced with server-side `requireAdminAuth` (403 Forbidden for non-admins). Every admin action appends a SHA-256 hash-chained audit event.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 p-5 space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF]">
                Platform Environment Controls
              </h3>

              <div className="flex items-center justify-between gap-3 py-2 border-b border-[#E6E3DC] dark:border-white/10">
                <div>
                  <p className="text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                    Public Sandbox Demo Mode
                  </p>
                  <p className="text-[11px] text-[#526071] dark:text-[#9CA3AF]">
                    Controls whether non-admin visitors see demo accounts on the sign-in screen.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={togglingDemo}
                  onClick={async () => {
                    setTogglingDemo(true);
                    try {
                      await onToggleDemoMode(!demoModeEnabled);
                      setFeedback({
                        tone: 'emerald',
                        text: `Public Demo Mode ${!demoModeEnabled ? 'enabled' : 'disabled'}.`,
                      });
                    } finally {
                      setTogglingDemo(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#E6E3DC] dark:border-white/15 text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {demoModeEnabled ? 'Enabled · Turn Off' : 'Disabled · Turn On'}
                </button>
              </div>

              {onResetDemoData && (
                <div className="flex items-center justify-between gap-3 py-2 border-b border-[#E6E3DC] dark:border-white/10">
                  <div>
                    <p className="text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                      Reset Sandbox Sample Dataset
                    </p>
                    <p className="text-[11px] text-[#526071] dark:text-[#9CA3AF]">
                      Restores all 5 sample properties, disputes, deposits, and audit chain to baseline.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={resettingDemo}
                    onClick={async () => {
                      setResettingDemo(true);
                      try {
                        await onResetDemoData();
                        setFeedback({
                          tone: 'emerald',
                          text: 'Sample dataset restored to clean baseline.',
                        });
                      } finally {
                        setResettingDemo(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#E6E3DC] dark:border-white/15 text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {resettingDemo ? 'Resetting...' : 'Reset Dataset'}
                  </button>
                </div>
              )}

              <div className="pt-1 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onOpenSwarm}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#050506] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  Launch Agent Swarm
                </button>
                <button
                  type="button"
                  onClick={onOpenRent}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E6E3DC] dark:border-white/15 text-xs font-medium text-[#0E0E11] dark:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Landmark className="w-3.5 h-3.5" />
                  Rent &amp; Payouts
                </button>
                <button
                  type="button"
                  onClick={onOpenClaims}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E6E3DC] dark:border-white/15 text-xs font-medium text-[#0E0E11] dark:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LifeBuoy className="w-3.5 h-3.5" />
                  Claims Desk
                </button>
              </div>
            </div>

            {/* Latest Admin & Platform Audit Log Events */}
            <div className="rounded-xl bg-white dark:bg-[#121217] border border-[#E6E3DC] dark:border-white/10 p-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#526071] dark:text-[#9CA3AF] mb-3">
                Recent Tamper-Evident Audit Events
              </h3>
              <div className="divide-y divide-[#E6E3DC] dark:divide-white/10 max-h-60 overflow-y-auto text-xs">
                {[...auditLogs]
                  .reverse()
                  .slice(0, 8)
                  .map((ev) => (
                    <div key={ev.id} className="py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                          {ev.action}
                        </span>
                        <span className="text-[10px] font-mono text-[#526071] dark:text-[#9CA3AF]">
                          {formatTimestamp(ev.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#526071] dark:text-[#9CA3AF]">
                        {ev.summary}
                      </p>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
