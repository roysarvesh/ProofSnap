import crypto from 'node:crypto';
import type {
  AnnexureLink,
  PublicAnnexurePayload,
  SecurityDepositLedger,
  UserRole,
} from '../../src/types/domain';
import { computeDepositSummary } from '../../src/types/domain';
import type { DemoStoreState } from '../demo/demoSeedEngine';

const DEFAULT_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

function getAnnexureSecret(): string {
  const envSecret =
    process.env.ANNEXURE_SIGNING_SECRET?.trim() ||
    process.env.EVIDENCE_SIGNING_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  return DEFAULT_SIGNING_SECRET;
}

export function signAnnexureToken(annexureId: string, propertyId: string, expiresAtIso: string): string {
  const expSec = Math.floor(Date.parse(expiresAtIso) / 1000);
  const payload = `${annexureId}.${propertyId}.${expSec}`;
  const sig = crypto
    .createHmac('sha256', getAnnexureSecret())
    .update(payload)
    .digest('hex')
    .slice(0, 32);
  return `anx_${Buffer.from(payload, 'utf8').toString('base64url')}.${sig}`;
}

export function verifyAnnexureToken(token: string): {
  valid: boolean;
  annexureId?: string;
  propertyId?: string;
  expSec?: number;
  expired: boolean;
} {
  if (!token || !token.startsWith('anx_') || token.length > 512) {
    return { valid: false, expired: false };
  }
  const raw = token.slice(4);
  const dotIdx = raw.lastIndexOf('.');
  if (dotIdx <= 0) return { valid: false, expired: false };

  const b64Payload = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  if (!/^[a-f0-9]{32}$/.test(sig)) return { valid: false, expired: false };

  let decoded = '';
  try {
    decoded = Buffer.from(b64Payload, 'base64url').toString('utf8');
  } catch {
    return { valid: false, expired: false };
  }

  const expectedSig = crypto
    .createHmac('sha256', getAnnexureSecret())
    .update(decoded)
    .digest('hex')
    .slice(0, 32);
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expectedSig, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, expired: false };
  }

  const parts = decoded.split('.');
  if (parts.length !== 3) return { valid: false, expired: false };
  const [annexureId, propertyId, expStr] = parts;
  const expSec = Number(expStr);
  if (!annexureId || !propertyId || !Number.isFinite(expSec)) {
    return { valid: false, expired: false };
  }
  const expired = expSec < Math.floor(Date.now() / 1000);
  return { valid: true, annexureId, propertyId, expSec, expired };
}

export function buildWhatsappShareUrl(params: {
  propertyName: string;
  leaseReference: string;
  partnerName: string;
  portalUrl: string;
  demandedAmount?: number;
  paidAmount?: number;
  currency?: string;
}): string {
  const moneyLine =
    params.demandedAmount !== undefined
      ? `\nSecurity Deposit: ${params.currency || 'INR'} ${params.paidAmount ?? 0} paid / ${params.demandedAmount} demanded`
      : '';
  const msg = [
    `ProofSnap Verification Annexure — ${params.propertyName}`,
    `Lease Ref: ${params.leaseReference} (via ${params.partnerName})`,
    moneyLine.trim(),
    `Review photos, deposit ledger & acknowledge without signing up:`,
    params.portalUrl,
  ]
    .filter(Boolean)
    .join('\n');
  return `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export function computeWebhookSignature(payloadJson: string): string {
  return crypto
    .createHmac('sha256', getAnnexureSecret())
    .update(payloadJson)
    .digest('hex');
}

export function buildPartnerWebhookPreview(params: {
  eventType:
    | 'deposit.demanded'
    | 'deposit.paid'
    | 'annexure.acknowledged'
    | 'inspection.finalized'
    | 'deposit.settled';
  propertyId: string;
  leaseReference: string;
  partnerName: string;
  deposit?: SecurityDepositLedger;
  annexureId?: string;
}) {
  const summary = params.deposit ? computeDepositSummary(params.deposit) : undefined;
  const body = {
    event: params.eventType,
    eventId: `evt_${crypto.randomBytes(6).toString('hex')}`,
    timestamp: new Date().toISOString(),
    partner: params.partnerName,
    data: {
      propertyId: params.propertyId,
      leaseReference: params.leaseReference,
      annexureId: params.annexureId,
      deposit: params.deposit
        ? {
            id: params.deposit.id,
            currency: params.deposit.currency,
            custodyType: params.deposit.custodyType,
            status: params.deposit.status,
            demandedAmount: params.deposit.demandedAmount,
            paidAmount: params.deposit.paidAmount,
            approvedDeductions: summary?.approvedDeductions ?? 0,
            disputedDeductions: summary?.disputedDeductions ?? 0,
            returnedAmount: params.deposit.returnedAmount,
            pendingRefundToTenant: summary?.pendingRefundToTenant ?? 0,
          }
        : undefined,
    },
  };
  const json = JSON.stringify(body);
  return {
    headers: {
      'Content-Type': 'application/json',
      'X-ProofSnap-Event': params.eventType,
      'X-ProofSnap-Signature': `sha256=${computeWebhookSignature(json)}`,
    },
    body,
  };
}

export function createAnnexureRecord(params: {
  id?: string;
  propertyId: string;
  ownerId: string;
  participantIds: string[];
  depositId?: string;
  inspectionId?: string;
  leaseReference: string;
  partnerName: string;
  partnerWebhookUrl?: string;
  title: string;
  recipientLabel: string;
  channel: AnnexureLink['channel'];
  scope: AnnexureLink['scope'];
  ttlDays: number;
  createdBy: string;
  createdByName?: string;
  manifestSha256?: string;
  propertyName: string;
  demandedAmount?: number;
  paidAmount?: number;
  currency?: string;
  origin?: string;
  isDemo?: boolean;
  demoLabel?: string;
  createdAt?: string;
}): AnnexureLink {
  const id = params.id || `ANX-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const createdAt = params.createdAt || new Date().toISOString();
  const ttlMs = Math.max(1, Math.min(365, params.ttlDays)) * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.parse(createdAt) + ttlMs).toISOString();
  const token = signAnnexureToken(id, params.propertyId, expiresAt);
  const portalPath = `/?annexure=${encodeURIComponent(token)}`;
  const fullPortalUrl = params.origin ? `${params.origin.replace(/\/$/, '')}${portalPath}` : portalPath;
  const whatsappShareUrl = buildWhatsappShareUrl({
    propertyName: params.propertyName,
    leaseReference: params.leaseReference,
    partnerName: params.partnerName,
    portalUrl: fullPortalUrl,
    demandedAmount: params.demandedAmount,
    paidAmount: params.paidAmount,
    currency: params.currency,
  });

  return {
    id,
    token,
    propertyId: params.propertyId,
    ownerId: params.ownerId,
    participantIds: params.participantIds,
    depositId: params.depositId,
    inspectionId: params.inspectionId,
    leaseReference: params.leaseReference,
    partnerName: params.partnerName,
    partnerWebhookUrl: params.partnerWebhookUrl,
    title: params.title,
    recipientLabel: params.recipientLabel,
    channel: params.channel,
    status: 'active',
    scope: params.scope,
    expiresAt,
    createdBy: params.createdBy,
    createdByName: params.createdByName,
    acknowledgements: [],
    portalPath,
    whatsappShareUrl,
    manifestSha256: params.manifestSha256,
    isDemo: params.isDemo,
    demoLabel: params.demoLabel,
    createdAt,
    updatedAt: createdAt,
  };
}

export function buildPublicAnnexurePayload(params: {
  state: DemoStoreState;
  link: AnnexureLink;
  signatureValid: boolean;
  isExpired: boolean;
}): PublicAnnexurePayload | null {
  const { state, link } = params;
  const property = state.properties.find((p) => p.id === link.propertyId);
  if (!property) return null;

  const deposit = link.depositId
    ? state.deposits.find((d) => d.id === link.depositId)
    : state.deposits.find((d) => d.propertyId === property.id);

  const propInspections = state.inspections
    .filter((i) => i.propertyId === property.id)
    .filter((i) => (link.scope === 'move_in_only' ? i.type === 'move_in' : true));
  const propImages = state.images.filter((im) => im.propertyId === property.id);
  const propFindings = state.findings.filter((f) => f.propertyId === property.id);
  const latestRecord = state.evidenceRecords
    .filter((r) => r.propertyId === property.id)
    .sort((a, b) => (a.version > b.version ? -1 : 1))[0];

  const trustFlagsCount = propImages.filter(
    (im) =>
      im.trustAssessment?.category === 'INDICATORS_DETECTED' ||
      im.trustAssessment?.category === 'MANUAL_REVIEW_REQUIRED',
  ).length;

  const { token, partnerWebhookUrl: _ignoredWebhook, ...safeLink } = link;

  return {
    annexure: {
      ...safeLink,
      tokenPreview: `${token.slice(0, 14)}…${token.slice(-6)}`,
    },
    property: {
      id: property.id,
      name: property.name,
      address: property.address,
      unitNumber: property.unitNumber,
      bhkLabel: property.bhkLabel,
      occupancyStatus: property.occupancyStatus,
      landlordName: property.landlordName,
      tenantName: property.tenantName,
    },
    deposit: link.scope === 'move_in_only' ? undefined : deposit,
    inspections:
      link.scope === 'deposit_only'
        ? []
        : propInspections.map((ins) => ({
            id: ins.id,
            type: ins.type,
            title: ins.title,
            status: ins.status,
            landlordSignedAt: ins.landlordSignedAt,
            tenantSignedAt: ins.tenantSignedAt,
            verifiedEventAt: ins.verifiedEventAt,
            imageCount: propImages.filter((im) => im.inspectionId === ins.id).length,
            findingCount: propFindings.filter((f) => f.inspectionId === ins.id).length,
          })),
    findings:
      link.scope === 'deposit_only'
        ? []
        : propFindings.map((f) => ({
            id: f.id,
            surface: f.surface,
            classification: f.classification,
            observation: f.observation,
            reviewStatus: f.reviewStatus,
            ssimScore: f.ssimScore,
          })),
    evidenceIntegrity: {
      totalPhotos: propImages.length,
      sampleHashes: propImages.slice(0, 4).map((im) => im.sha256),
      manifestSha256: link.manifestSha256 || latestRecord?.manifestSha256,
      trustFlagsCount,
    },
    signatureValid: params.signatureValid,
    isExpired: params.isExpired,
    disclosure: link.isDemo
      ? 'DEMONSTRATION DATA — Fictional lease, deposit ledger, and inspection annexure generated for evaluation only. Not legally binding.'
      : 'Neutral ProofSnap verification annexure. Absence of manipulation indicators does not prove legal authenticity. Human review governs final deposit settlement.',
  };
}

export function buildSeededDemoDeposits(): SecurityDepositLedger[] {
  return [
    {
      id: 'DEP-001',
      propertyId: 'PROP-001',
      ownerId: 'demo_lld_ananya',
      landlordName: 'Ananya Mehta',
      tenantId: 'demo_tnt_arjun',
      tenantName: 'Arjun Verma',
      leaseReference: 'AGR-GGM-2026-0142',
      currency: 'INR',
      monthlyRent: 35000,
      demandedAmount: 70000,
      custodyType: 'escrow_locker',
      status: 'settlement_pending',
      demandedAt: '2026-03-01T10:00:00+05:30',
      dueDate: '2026-03-05T18:00:00+05:30',
      paidAmount: 70000,
      paymentMethod: 'UPI Escrow Transfer',
      paymentReference: 'UTR-606045912841',
      paidAt: '2026-03-03T14:22:00+05:30',
      paymentVerifiedByLandlord: true,
      paymentVerifiedAt: '2026-03-03T15:05:00+05:30',
      deductions: [
        {
          id: 'DED-001-A',
          description: 'Living room plaster wall crack repair & spot repainting',
          category: 'damage',
          amount: 6500,
          status: 'disputed',
          linkedFindingId: 'FND-003',
          evidenceNote: 'Linked to move-out comparison showing wall fissure not present at move-in baseline.',
          proposedBy: 'demo_mgr_rahul',
          proposedByRole: 'property_manager',
          proposedAt: '2026-12-02T11:30:00+05:30',
          disputeNote: 'Tenant contends crack aligns with building settling; requested independent plumber/mason check.',
        },
        {
          id: 'DED-001-B',
          description: 'Deep kitchen chimney & bathroom tile degreasing',
          category: 'cleanliness',
          amount: 2500,
          status: 'accepted',
          evidenceNote: 'Agreed standard checkout cleaning invoice estimate.',
          proposedBy: 'demo_mgr_rahul',
          proposedByRole: 'property_manager',
          proposedAt: '2026-12-02T11:35:00+05:30',
          reviewedBy: 'demo_tnt_arjun',
          reviewedAt: '2026-12-03T09:15:00+05:30',
        },
        {
          id: 'DED-001-C',
          description: 'Minor wall paint fading & ordinary door hinge wear',
          category: 'normal_wear_excluded',
          amount: 0,
          status: 'waived',
          evidenceNote: 'Normal wear and tear is non-deductible under neutral tenancy policy.',
          proposedBy: 'demo_mgr_rahul',
          proposedByRole: 'property_manager',
          proposedAt: '2026-12-02T11:40:00+05:30',
        },
      ],
      returnedAmount: 0,
      notes: 'Move-out settlement open pending review of disputed wall crack estimate (₹6,500). Undisputed balance of ₹61,000 eligible for immediate release.',
      isDemo: true,
      demoLabel: 'DEMO DATA',
      createdAt: '2026-03-01T10:00:00+05:30',
      updatedAt: '2026-12-03T09:15:00+05:30',
    },
    {
      id: 'DEP-002',
      propertyId: 'PROP-002',
      ownerId: 'demo_lld_ananya',
      landlordName: 'Ananya Mehta',
      tenantId: 'demo_tnt_priya',
      tenantName: 'Priya Kapoor',
      leaseReference: 'AGR-NOI-2026-0218',
      currency: 'INR',
      monthlyRent: 50000,
      demandedAmount: 100000,
      custodyType: 'escrow_locker',
      status: 'held',
      demandedAt: '2026-05-10T09:30:00+05:30',
      dueDate: '2026-05-15T18:00:00+05:30',
      paidAmount: 100000,
      paymentMethod: 'NEFT Escrow Locker',
      paymentReference: 'NEFT-NOI-88291402',
      paidAt: '2026-05-12T12:10:00+05:30',
      paymentVerifiedByLandlord: true,
      paymentVerifiedAt: '2026-05-12T16:40:00+05:30',
      deductions: [],
      returnedAmount: 0,
      notes: 'Full 2-month deposit held in custody (compliant with UP MTA 2-month cap). Move-in baseline signed by both landlord and tenant.',
      isDemo: true,
      demoLabel: 'DEMO DATA',
      createdAt: '2026-05-10T09:30:00+05:30',
      updatedAt: '2026-05-12T16:40:00+05:30',
    },
    {
      id: 'DEP-003',
      propertyId: 'PROP-003',
      ownerId: 'demo_lld_ananya',
      landlordName: 'Ananya Mehta',
      tenantName: 'Karan Malhotra (Prior Tenant)',
      leaseReference: 'AGR-DEL-2025-0084',
      currency: 'INR',
      monthlyRent: 18000,
      demandedAmount: 36000,
      custodyType: 'landlord_direct',
      status: 'returned',
      demandedAt: '2025-11-01T10:00:00+05:30',
      dueDate: '2025-11-05T18:00:00+05:30',
      paidAmount: 36000,
      paymentMethod: 'IMPS Bank Transfer',
      paymentReference: 'IMPS-530510924881',
      paidAt: '2025-11-03T11:45:00+05:30',
      paymentVerifiedByLandlord: true,
      paymentVerifiedAt: '2025-11-03T12:00:00+05:30',
      deductions: [
        {
          id: 'DED-003-A',
          description: 'Light wall scuffing in hallway (normal wear & tear)',
          category: 'normal_wear_excluded',
          amount: 0,
          status: 'waived',
          evidenceNote: 'Confirmed within normal wear variance; ₹0 deducted.',
          proposedBy: 'demo_lld_ananya',
          proposedByRole: 'landlord',
          proposedAt: '2026-10-28T15:00:00+05:30',
        },
      ],
      returnedAmount: 36000,
      refundMethod: 'NEFT Bank Refund',
      refundReference: 'NEFT-REF-99104218',
      returnedAt: '2026-10-30T14:20:00+05:30',
      refundAcknowledgedByTenant: true,
      refundAcknowledgedAt: '2026-10-30T16:05:00+05:30',
      notes: '100% security deposit returned within 2 days of move-out handover.',
      isDemo: true,
      demoLabel: 'DEMO DATA',
      createdAt: '2025-11-01T10:00:00+05:30',
      updatedAt: '2026-10-30T16:05:00+05:30',
    },
    {
      id: 'DEP-004',
      propertyId: 'PROP-004',
      ownerId: 'demo_lld_ananya',
      landlordName: 'Ananya Mehta',
      tenantName: 'Sneha Joshi (Incoming Tenant)',
      leaseReference: 'AGR-GZB-2026-0309',
      currency: 'INR',
      monthlyRent: 26000,
      demandedAmount: 52000,
      custodyType: 'surety_bond',
      status: 'demand_issued',
      demandedAt: '2026-11-28T10:15:00+05:30',
      dueDate: '2026-12-12T18:00:00+05:30',
      paidAmount: 0,
      deductions: [],
      returnedAmount: 0,
      notes: 'Demand issued alongside digital Leave & License agreement. Pending tenant payment or surety-bond activation before key handover.',
      isDemo: true,
      demoLabel: 'DEMO DATA',
      createdAt: '2026-11-28T10:15:00+05:30',
      updatedAt: '2026-11-28T10:15:00+05:30',
    },
    {
      id: 'DEP-005',
      propertyId: 'PROP-005',
      ownerId: 'demo_lld_ananya',
      landlordName: 'Ananya Mehta',
      tenantName: 'Rohan Nair (Prior Tenant)',
      leaseReference: 'AGR-GRN-2025-0197',
      currency: 'INR',
      monthlyRent: 45000,
      demandedAmount: 90000,
      custodyType: 'escrow_locker',
      status: 'partially_returned',
      demandedAt: '2025-10-15T11:00:00+05:30',
      dueDate: '2025-10-20T18:00:00+05:30',
      paidAmount: 90000,
      paymentMethod: 'UPI Escrow Transfer',
      paymentReference: 'UTR-529100384712',
      paidAt: '2025-10-18T17:15:00+05:30',
      paymentVerifiedByLandlord: true,
      paymentVerifiedAt: '2025-10-18T18:00:00+05:30',
      deductions: [
        {
          id: 'DED-005-A',
          description: 'Cracked balcony window glass pane replacement (vendor bill #412)',
          category: 'damage',
          amount: 9200,
          status: 'accepted',
          evidenceNote: 'Confirmed broken window pane against sealed move-in baseline photo.',
          proposedBy: 'demo_mgr_rahul',
          proposedByRole: 'property_manager',
          proposedAt: '2026-11-18T10:00:00+05:30',
          reviewedBy: 'demo_mgr_rahul',
          reviewedAt: '2026-11-19T12:00:00+05:30',
        },
        {
          id: 'DED-005-B',
          description: 'Missing study room ergonomic chair from registered inventory',
          category: 'missing_item',
          amount: 5000,
          status: 'accepted',
          evidenceNote: 'Inventory item absent during final walkthrough; depreciated replacement value applied.',
          proposedBy: 'demo_mgr_rahul',
          proposedByRole: 'property_manager',
          proposedAt: '2026-11-18T10:05:00+05:30',
          reviewedBy: 'demo_mgr_rahul',
          reviewedAt: '2026-11-19T12:00:00+05:30',
        },
      ],
      returnedAmount: 75800,
      refundMethod: 'Escrow Auto-Release NEFT',
      refundReference: 'ESC-REL-20261120-05',
      returnedAt: '2026-11-20T16:10:00+05:30',
      refundAcknowledgedByTenant: true,
      refundAcknowledgedAt: '2026-11-20T18:45:00+05:30',
      notes: '₹90,000 paid minus ₹14,200 evidence-backed deductions = ₹75,800 returned back to prior tenant via Escrow Auto-Release.',
      isDemo: true,
      demoLabel: 'DEMO DATA',
      createdAt: '2025-10-15T11:00:00+05:30',
      updatedAt: '2026-11-20T18:45:00+05:30',
    },
  ];
}

export function buildSeededDemoAnnexures(state: {
  properties: DemoStoreState['properties'];
  deposits: SecurityDepositLedger[];
  inspections: DemoStoreState['inspections'];
  evidenceRecords: DemoStoreState['evidenceRecords'];
}): AnnexureLink[] {
  const byProp = (id: string) => state.properties.find((p) => p.id === id);
  const depByProp = (id: string) => state.deposits.find((d) => d.propertyId === id);
  const recByProp = (id: string) => state.evidenceRecords.find((r) => r.propertyId === id);
  const insByProp = (id: string) => state.inspections.find((i) => i.propertyId === id);

  const p1 = byProp('PROP-001');
  const p2 = byProp('PROP-002');
  const p4 = byProp('PROP-004');
  const d1 = depByProp('PROP-001');
  const d2 = depByProp('PROP-002');
  const d4 = depByProp('PROP-004');

  const out: AnnexureLink[] = [];
  if (p1 && d1) {
    out.push(
      createAnnexureRecord({
        id: 'ANX-GGM-001',
        propertyId: p1.id,
        ownerId: p1.ownerId,
        participantIds: p1.participantIds,
        depositId: d1.id,
        inspectionId: insByProp(p1.id)?.id,
        leaseReference: d1.leaseReference,
        partnerName: 'RentAgree eSign API',
        title: 'Move-Out Settlement & Deposit Verification Annexure',
        recipientLabel: 'Arjun Verma (Tenant)',
        channel: 'whatsapp',
        scope: 'full_annexure',
        ttlDays: 90,
        createdBy: 'demo_mgr_rahul',
        createdByName: 'Rahul Sharma',
        manifestSha256: recByProp(p1.id)?.manifestSha256,
        propertyName: p1.name,
        demandedAmount: d1.demandedAmount,
        paidAmount: d1.paidAmount,
        currency: d1.currency,
        isDemo: true,
        demoLabel: 'DEMO DATA',
        createdAt: '2026-12-02T12:00:00+05:30',
      }),
    );
  }
  if (p2 && d2) {
    const link2 = createAnnexureRecord({
      id: 'ANX-NOI-002',
      propertyId: p2.id,
      ownerId: p2.ownerId,
      participantIds: p2.participantIds,
      depositId: d2.id,
      inspectionId: insByProp(p2.id)?.id,
      leaseReference: d2.leaseReference,
      partnerName: 'SafeDeposit Escrow Locker',
      title: 'Move-In Baseline & ₹1,00,000 Escrow Deposit Receipt',
      recipientLabel: 'Priya Kapoor (Tenant)',
      channel: 'whatsapp',
      scope: 'full_annexure',
      ttlDays: 365,
      createdBy: 'demo_mgr_rahul',
      createdByName: 'Rahul Sharma',
      manifestSha256: recByProp(p2.id)?.manifestSha256,
      propertyName: p2.name,
      demandedAmount: d2.demandedAmount,
      paidAmount: d2.paidAmount,
      currency: d2.currency,
      isDemo: true,
      demoLabel: 'DEMO DATA',
      createdAt: '2026-05-12T17:00:00+05:30',
    });
    link2.status = 'acknowledged';
    link2.acknowledgements = [
      {
        name: 'Priya Kapoor',
        role: 'tenant',
        note: 'Verified move-in photos and ₹1,00,000 escrow receipt via WhatsApp link.',
        acknowledgedAt: '2026-05-12T17:42:00+05:30',
        viaChannel: 'whatsapp_link',
      },
    ];
    out.push(link2);
  }
  if (p4 && d4) {
    out.push(
      createAnnexureRecord({
        id: 'ANX-GZB-004',
        propertyId: p4.id,
        ownerId: p4.ownerId,
        participantIds: p4.participantIds,
        depositId: d4.id,
        inspectionId: insByProp(p4.id)?.id,
        leaseReference: d4.leaseReference,
        partnerName: 'ZeroBond Surety API',
        title: 'Pre-Handover Security Demand & Condition Annexure',
        recipientLabel: 'Sneha Joshi (Incoming Tenant)',
        channel: 'api_embed',
        scope: 'deposit_only',
        ttlDays: 30,
        createdBy: 'demo_lld_ananya',
        createdByName: 'Ananya Mehta',
        propertyName: p4.name,
        demandedAmount: d4.demandedAmount,
        paidAmount: d4.paidAmount,
        currency: d4.currency,
        isDemo: true,
        demoLabel: 'DEMO DATA',
        createdAt: '2026-11-28T10:30:00+05:30',
      }),
    );
  }
  return out;
}

export function roleCanManageDeposit(role?: UserRole): boolean {
  return role === 'landlord' || role === 'property_manager' || role === 'admin';
}
