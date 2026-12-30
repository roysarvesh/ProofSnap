import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { GoogleGenAI } from '@google/genai';
import {
  computeDepositSummary,
  computeInsurancePortfolioStats,
  computeRentPortfolioStats,
  type AdaptivePolicyConfig,
  type ChiefUpgradeCampaign,
  type ChiefUpgradeProposal,
  type ProductScenarioId,
  type ScenarioRatingAggregate,
  type ScenarioRatingEntry,
  type SupportCategoryId,
  type SwarmAgentDeliverable,
  type SwarmAgentId,
  type SwarmAgentProfile,
  type SwarmDispatchResult,
  type SwarmOverviewResponse,
  type SwarmWingId,
} from '../../src/types/domain';
import { ensureDemoDatasetLoaded, persistDemoStore } from '../demo/demoSeedEngine';
import { createHashChainedEvent } from '../trust/auditChain';
import { getConfiguredGeminiModel } from '../vision/geminiAnalyzer';

export const RELEASE_VERSION = '3.0.0';

export const SCENARIO_CATALOG: Array<{
  id: ProductScenarioId;
  label: string;
  description: string;
}> = [
  {
    id: 'inspections',
    label: 'Move-In & Move-Out Inspections',
    description: 'Guided photo capture, SSIM room diffing, wear-vs-damage classification, and dual sign-off.',
  },
  {
    id: 'deposits',
    label: 'Security Deposit Settlement',
    description: 'Itemized deductions linked to visual findings, normal-wear protection, and refund confirmation.',
  },
  {
    id: 'insurance_fnol',
    label: 'Insurance FNOL & Fraud Triage',
    description: 'Pre-policy baseline verification, C2PA/ELA tamper screening, and SIU fraud hold routing.',
  },
  {
    id: 'rent_payouts',
    label: 'Global Rent, Stripe & Agentic CFO',
    description: 'Multi-currency Stripe Checkout, UPI QR/Card rails, cashflow projections, and owner returns.',
  },
  {
    id: 'annexure_portal',
    label: 'WhatsApp Verification Annexures',
    description: 'Zero-login HMAC capability links for move-in/move-out acknowledgement and partner webhooks.',
  },
  {
    id: 'evidence_timeline',
    label: 'Evidence Chain & PDF Dossiers',
    description: 'Immutable SHA-256 hash chains, versioned replacements, and mobile-readable neutral PDF packs.',
  },
  {
    id: 'support_ux',
    label: 'Snap Multilingual Support & UX',
    description: 'Sub-millisecond localized routing, unmatched Case ID escalation, and user profile persistence.',
  },
];

const SUPPORT_TO_SCENARIO: Record<SupportCategoryId, ProductScenarioId> = {
  account_access: 'support_ux',
  properties_inspections: 'inspections',
  photos_comparisons: 'evidence_timeline',
  trust_disputes_reports: 'evidence_timeline',
  rent_payments_gateway: 'rent_payouts',
  deposits_annexures: 'deposits',
  insurance_fnol: 'insurance_fnol',
  unmatched: 'support_ux',
};

const WING_LABELS: Record<SwarmWingId, string> = {
  forensics_vision: 'Forensics & Vision Wing',
  legal_mediation: 'Legal & Mediation Wing',
  financial_insurance: 'Financial & Insurance Wing',
  chief_evolution: 'Product & Chief Evolution Wing',
};

interface SwarmPersistedState {
  ratings: ScenarioRatingEntry[];
  activePolicies: AdaptivePolicyConfig;
  upgradeHistory: ChiefUpgradeProposal[];
  recentDispatches: SwarmDispatchResult[];
  agentLastRuns: Partial<Record<SwarmAgentId, { at: string; verdict: string; confidence: number; status: 'active' | 'dispatched' | 'upgraded' }>>;
  patchCounter: number;
  campaign: ChiefUpgradeCampaign;
}

const DEFAULT_CAMPAIGN_END_AT = '2026-12-30T23:59:59.000Z';

function createDefaultCampaign(): ChiefUpgradeCampaign {
  const now = new Date();
  const cadenceMinutes = 360; // Every 6 hours through Dec 30, 2026
  const endMs = Date.parse(DEFAULT_CAMPAIGN_END_AT);
  const completed = now.getTime() >= endMs;
  const nextRunMs = Math.min(endMs, now.getTime() + cadenceMinutes * 60_000);
  return {
    campaignName: 'Chief Autonomous Upgrade Campaign (Through Dec 30, 2026)',
    enabled: !completed,
    status: completed ? 'completed' : 'running',
    startedAt: now.toISOString(),
    endAt: DEFAULT_CAMPAIGN_END_AT,
    cadenceMinutes,
    autoApplyUpgrades: true,
    cyclesCompleted: 0,
    nextScheduledRunAt: completed ? undefined : new Date(nextRunMs).toISOString(),
  };
}

function normalizeCampaign(c: ChiefUpgradeCampaign): ChiefUpgradeCampaign {
  const nowMs = Date.now();
  const endMs = Date.parse(c.endAt);
  if (Number.isNaN(endMs) || nowMs >= endMs) {
    return {
      ...c,
      enabled: false,
      status: 'completed',
      nextScheduledRunAt: undefined,
    };
  }
  if (!c.enabled) {
    return {
      ...c,
      status: 'paused',
    };
  }
  const nextMs = c.nextScheduledRunAt ? Date.parse(c.nextScheduledRunAt) : Number.NaN;
  const validNext =
    !Number.isNaN(nextMs) && nextMs <= endMs
      ? new Date(nextMs).toISOString()
      : new Date(Math.min(endMs, nowMs + c.cadenceMinutes * 60_000)).toISOString();
  return {
    ...c,
    status: 'running',
    nextScheduledRunAt: validNext,
  };
}

const DEFAULT_POLICIES: AdaptivePolicyConfig = {
  captureSharpnessFloor: 58,
  ssimSensitivityThreshold: 0.78,
  aiSyntheticHoldThreshold: 0.65,
  autoZeroNormalWear: true,
  strictDualSignoffRequired: true,
  proactiveMultilingualEscalation: true,
  cfoOverdueAlertDays: 3,
  annexureDefaultTtlDays: 90,
  activePolicyVersion: 'v3.0.0',
  lastUpdatedAt: new Date().toISOString(),
};

function resolveSwarmDataDir(): string {
  const preferred = path.resolve(process.cwd(), 'data', 'swarm');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    const probe = path.join(preferred, '.probe');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), 'proofsnap', 'swarm');
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

const SWARM_DATA_DIR = resolveSwarmDataDir();
const SWARM_STATE_FILE = path.join(SWARM_DATA_DIR, 'swarm_state.json');

let cachedSwarmState: SwarmPersistedState | null = null;
let cachedGeminiClient: GoogleGenAI | null = null;

function getSwarmGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedGeminiClient) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedGeminiClient;
}

function createInitialRatings(): ScenarioRatingEntry[] {
  const now = Date.now();
  return [
    {
      id: 'rat_seed_1',
      scenario: 'inspections',
      rating: 4,
      reviewerName: 'Rahul Sharma',
      reviewerRole: 'Property Manager',
      frictionNote: 'Want stricter blur detection before tenants submit low-light kitchen corner photos.',
      source: 'swarm_command',
      createdAt: new Date(now - 1000 * 60 * 60 * 18).toISOString(),
    },
    {
      id: 'rat_seed_2',
      scenario: 'deposits',
      rating: 3,
      reviewerName: 'Arjun Verma',
      reviewerRole: 'Tenant',
      frictionNote: 'Deduction line items need explicit auto-exclusion confirmation for normal wall scuffs.',
      source: 'swarm_command',
      createdAt: new Date(now - 1000 * 60 * 60 * 14).toISOString(),
    },
    {
      id: 'rat_seed_3',
      scenario: 'insurance_fnol',
      rating: 4,
      reviewerName: 'Ananya Mehta',
      reviewerRole: 'Landlord',
      frictionNote: 'Tighten AI-synthetic photo screening threshold on high-value water damage claims.',
      source: 'swarm_command',
      createdAt: new Date(now - 1000 * 60 * 60 * 11).toISOString(),
    },
    {
      id: 'rat_seed_4',
      scenario: 'rent_payouts',
      rating: 4,
      reviewerName: 'Ananya Mehta',
      reviewerRole: 'Landlord',
      frictionNote: 'Trigger CFO overdue rent reminders earlier for cross-border USD/GBP tenants.',
      source: 'swarm_command',
      createdAt: new Date(now - 1000 * 60 * 60 * 8).toISOString(),
    },
    {
      id: 'rat_seed_5',
      scenario: 'annexure_portal',
      rating: 5,
      reviewerName: 'Priya Kapoor',
      reviewerRole: 'Tenant',
      frictionNote: 'Zero-login WhatsApp annexure opened smoothly on mobile; shorter link expiry is nice for security.',
      source: 'swarm_command',
      createdAt: new Date(now - 1000 * 60 * 60 * 5).toISOString(),
    },
    {
      id: 'rat_seed_6',
      scenario: 'evidence_timeline',
      rating: 4,
      reviewerName: 'Rahul Sharma',
      reviewerRole: 'Property Manager',
      frictionNote: 'PDF dossier layout is readable on mobile; want stricter SSIM sensitivity on hairline wall cracks.',
      source: 'swarm_command',
      createdAt: new Date(now - 1000 * 60 * 60 * 3).toISOString(),
    },
    {
      id: 'rat_seed_7',
      scenario: 'support_ux',
      rating: 5,
      reviewerName: 'Priya Kapoor',
      reviewerRole: 'Tenant',
      frictionNote: 'Snap replied immediately in Hinglish and pre-filled my phone number for callback.',
      source: 'snap_mascot',
      createdAt: new Date(now - 1000 * 60 * 45).toISOString(),
    },
  ];
}

function loadSwarmState(): SwarmPersistedState {
  if (cachedSwarmState) return cachedSwarmState;
  if (fs.existsSync(SWARM_STATE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(SWARM_STATE_FILE, 'utf8')) as SwarmPersistedState;
      cachedSwarmState = {
        ratings: Array.isArray(parsed.ratings) && parsed.ratings.length > 0 ? parsed.ratings : createInitialRatings(),
        activePolicies: { ...DEFAULT_POLICIES, ...(parsed.activePolicies || {}) },
        upgradeHistory: Array.isArray(parsed.upgradeHistory) ? parsed.upgradeHistory : [],
        recentDispatches: Array.isArray(parsed.recentDispatches) ? parsed.recentDispatches : [],
        agentLastRuns: parsed.agentLastRuns || {},
        patchCounter: typeof parsed.patchCounter === 'number' ? parsed.patchCounter : 0,
        campaign: normalizeCampaign(
          parsed.campaign ? { ...createDefaultCampaign(), ...parsed.campaign } : createDefaultCampaign(),
        ),
      };
      return cachedSwarmState;
    } catch {
      // fall through to clean seed
    }
  }
  cachedSwarmState = {
    ratings: createInitialRatings(),
    activePolicies: { ...DEFAULT_POLICIES },
    upgradeHistory: [],
    recentDispatches: [],
    agentLastRuns: {},
    patchCounter: 0,
    campaign: createDefaultCampaign(),
  };
  saveSwarmState(cachedSwarmState);
  return cachedSwarmState;
}

function saveSwarmState(state: SwarmPersistedState): void {
  cachedSwarmState = state;
  try {
    fs.writeFileSync(SWARM_STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // keep in-memory state if disk write fails
  }
}

export function getActiveAdaptivePolicies(): AdaptivePolicyConfig {
  return { ...loadSwarmState().activePolicies };
}

interface WorkspaceSnapshotMetrics {
  propertyCount: number;
  inspectionCount: number;
  imageCount: number;
  flaggedTrustCount: number;
  retakeImageCount: number;
  findingCount: number;
  newDamageCount: number;
  openDisputeCount: number;
  depositCount: number;
  totalDepositPaid: number;
  totalDepositReturned: number;
  disputedDeductionsTotal: number;
  claimCount: number;
  siuHoldCount: number;
  fraudHoldExposure: number;
  rentCollected: number;
  rentPending: number;
  overdueRentCount: number;
  annexureCount: number;
  acknowledgedAnnexures: number;
  auditValid: boolean;
  auditCount: number;
  supportCaseCount: number;
  supportFeedbackEntries: ScenarioRatingEntry[];
}

async function collectWorkspaceMetrics(): Promise<WorkspaceSnapshotMetrics> {
  const demo = await ensureDemoDatasetLoaded();
  const flaggedTrustCount = demo.images.filter(
    (im) =>
      im.trustAssessment?.category === 'INDICATORS_DETECTED' ||
      im.trustAssessment?.category === 'MANUAL_REVIEW_REQUIRED',
  ).length;
  const retakeImageCount = demo.images.filter((im) => im.qualityStatus === 'retake_required').length;
  const newDamageCount = demo.findings.filter((f) => f.classification === 'NEW_DAMAGE').length;
  const openDisputeCount = demo.disputes.filter((d) => d.status !== 'resolved').length;
  const totalDepositPaid = demo.deposits.reduce((s, d) => s + d.paidAmount, 0);
  const totalDepositReturned = demo.deposits.reduce((s, d) => s + d.returnedAmount, 0);
  const disputedDeductionsTotal = demo.deposits.reduce(
    (s, d) => s + computeDepositSummary(d).disputedDeductions,
    0,
  );
  const claimStats = computeInsurancePortfolioStats(demo.insuranceClaims);
  const rentStats = computeRentPortfolioStats(demo.rentTransactions);
  const acknowledgedAnnexures = demo.annexureLinks.filter((a) => a.status === 'acknowledged').length;

  const supportFeedbackEntries: ScenarioRatingEntry[] = (demo.supportFeedback || []).map((fb) => ({
    id: `fb_${fb.id}`,
    scenario: fb.category ? SUPPORT_TO_SCENARIO[fb.category] || 'support_ux' : 'support_ux',
    rating: fb.rating,
    reviewerName: fb.userName,
    reviewerRole: 'Workspace User',
    frictionNote: fb.improvementNote?.trim() || `${fb.moodLabel} (${fb.rating}/5 via Snap Support)`,
    source: 'snap_mascot',
    createdAt: fb.createdAt,
  }));

  return {
    propertyCount: demo.properties.length,
    inspectionCount: demo.inspections.length,
    imageCount: demo.images.length,
    flaggedTrustCount,
    retakeImageCount,
    findingCount: demo.findings.length,
    newDamageCount,
    openDisputeCount,
    depositCount: demo.deposits.length,
    totalDepositPaid,
    totalDepositReturned,
    disputedDeductionsTotal,
    claimCount: claimStats.totalClaims,
    siuHoldCount: claimStats.siuCount,
    fraudHoldExposure: claimStats.fraudHoldExposure,
    rentCollected: rentStats.totalRentCollected,
    rentPending: rentStats.pendingRentDue,
    overdueRentCount: rentStats.overdueCount,
    annexureCount: demo.annexureLinks.length,
    acknowledgedAnnexures,
    auditValid: demo.auditVerification.valid,
    auditCount: demo.auditLogs.length,
    supportCaseCount: (demo.supportCases || []).length,
    supportFeedbackEntries,
  };
}

function mergeAllRatings(state: SwarmPersistedState, metrics: WorkspaceSnapshotMetrics): ScenarioRatingEntry[] {
  const seen = new Set<string>();
  const combined: ScenarioRatingEntry[] = [];
  for (const r of [...state.ratings, ...metrics.supportFeedbackEntries]) {
    if (!seen.has(r.id)) {
      seen.add(r.id);
      combined.push(r);
    }
  }
  return combined.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function aggregateRatingsByScenario(allRatings: ScenarioRatingEntry[]): ScenarioRatingAggregate[] {
  return SCENARIO_CATALOG.map((sc) => {
    const rows = allRatings.filter((r) => r.scenario === sc.id);
    const count = rows.length;
    const avg =
      count > 0
        ? Number((rows.reduce((sum, r) => sum + r.rating, 0) / count).toFixed(2))
        : 4.0;
    const lowestScore = count > 0 ? Math.min(...rows.map((r) => r.rating)) : 4;
    const priorityBand: ScenarioRatingAggregate['priorityBand'] =
      avg < 3.6 || lowestScore <= 2 ? 'critical' : avg < 4.3 ? 'watch' : 'strong';

    return {
      scenario: sc.id,
      label: sc.label,
      description: sc.description,
      averageRating: avg,
      ratingCount: count,
      lowestScore,
      priorityBand,
      recentNotes: rows.slice(0, 4).map((r) => ({
        id: r.id,
        rating: r.rating,
        reviewerName: r.reviewerName,
        frictionNote: r.frictionNote,
        createdAt: r.createdAt,
      })),
    };
  });
}

function buildTwelveAgentRoster(
  state: SwarmPersistedState,
  metrics: WorkspaceSnapshotMetrics,
  aggregates: ScenarioRatingAggregate[],
): SwarmAgentProfile[] {
  const policies = state.activePolicies;
  const lowestScenario = [...aggregates].sort((a, b) => a.averageRating - b.averageRating)[0];
  const nowIso = new Date().toISOString();

  const definitions: Array<{
    id: SwarmAgentId;
    seatNumber: number;
    name: string;
    wing: SwarmWingId;
    mission: string;
    coveredScenarios: ProductScenarioId[];
    defaultVerdict: string;
    defaultConfidence: number;
    metricsSummary: string;
  }> = [
    {
      id: 'capture_quality_guardian',
      seatNumber: 1,
      name: 'Capture Quality Guardian',
      wing: 'forensics_vision',
      mission: 'Enforces Laplacian sharpness, exposure balance, room checklist coverage, and duplicate SHA-256 gating before AI spend.',
      coveredScenarios: ['inspections', 'evidence_timeline'],
      defaultVerdict: `Enforcing sharpness floor ${policies.captureSharpnessFloor}/100 across ${metrics.imageCount} stored photos (${metrics.retakeImageCount} retake flagged).`,
      defaultConfidence: 0.96,
      metricsSummary: `Floor ${policies.captureSharpnessFloor} · ${metrics.imageCount} frames`,
    },
    {
      id: 'trust_forensics_auditor',
      seatNumber: 2,
      name: 'EXIF, C2PA & AI-Synthesis Auditor',
      wing: 'forensics_vision',
      mission: 'Screens every upload for AI-generated artifacts, ELA compression splicing, clone patches, and timestamp conflicts.',
      coveredScenarios: ['inspections', 'insurance_fnol', 'evidence_timeline'],
      defaultVerdict: `AI-synthesis hold threshold ${policies.aiSyntheticHoldThreshold.toFixed(2)}; ${metrics.flaggedTrustCount} frame(s) flagged for forensic review.`,
      defaultConfidence: 0.94,
      metricsSummary: `Threshold ${policies.aiSyntheticHoldThreshold.toFixed(2)} · ${metrics.flaggedTrustCount} flags`,
    },
    {
      id: 'ssim_diff_specialist',
      seatNumber: 3,
      name: 'SSIM Structural Diff Specialist',
      wing: 'forensics_vision',
      mission: 'Runs luminance-normalized NCC alignment, windowed SSIM maps, and bounding-box change heatmaps per room surface.',
      coveredScenarios: ['inspections', 'evidence_timeline', 'insurance_fnol'],
      defaultVerdict: `Active SSIM sensitivity ${policies.ssimSensitivityThreshold.toFixed(2)} across ${metrics.inspectionCount} inspections.`,
      defaultConfidence: 0.93,
      metricsSummary: `SSIM ≥ ${policies.ssimSensitivityThreshold.toFixed(2)}`,
    },
    {
      id: 'wear_damage_classifier',
      seatNumber: 4,
      name: 'Wear vs. Damage Classifier',
      wing: 'forensics_vision',
      mission: 'Separates NEW_DAMAGE from NORMAL_WEAR using neutral observation language with zero fault attribution.',
      coveredScenarios: ['inspections', 'deposits'],
      defaultVerdict: `Classified ${metrics.findingCount} findings (${metrics.newDamageCount} NEW_DAMAGE); auto-zero normal wear is ${policies.autoZeroNormalWear ? 'ON' : 'OFF'}.`,
      defaultConfidence: 0.91,
      metricsSummary: `${metrics.findingCount} findings · ${metrics.newDamageCount} new damage`,
    },
    {
      id: 'dispute_lease_mediator',
      seatNumber: 5,
      name: 'Neutral Dispute & Lease Mediator',
      wing: 'legal_mediation',
      mission: 'Structures neutral evidence-backed mediation options for contested move-out findings without taking sides.',
      coveredScenarios: ['inspections', 'deposits', 'evidence_timeline'],
      defaultVerdict: `Monitoring ${metrics.openDisputeCount} open dispute(s); dual sign-off lock is ${policies.strictDualSignoffRequired ? 'strictly enforced' : 'advisory'}.`,
      defaultConfidence: 0.9,
      metricsSummary: `${metrics.openDisputeCount} open disputes`,
    },
    {
      id: 'compliance_chain_verifier',
      seatNumber: 6,
      name: 'Evidence Chain & Compliance Verifier',
      wing: 'legal_mediation',
      mission: 'Audits immutable SHA-256 hash chains, non-deletable photo custody, and signed PDF report integrity.',
      coveredScenarios: ['evidence_timeline', 'inspections', 'insurance_fnol'],
      defaultVerdict: `Audit chain ${metrics.auditValid ? 'VERIFIED INTACT' : 'REQUIRES REVIEW'} across ${metrics.auditCount} immutable events.`,
      defaultConfidence: 0.99,
      metricsSummary: `${metrics.auditCount} chained events`,
    },
    {
      id: 'whatsapp_annexure_concierge',
      seatNumber: 7,
      name: 'WhatsApp Annexure Concierge',
      wing: 'legal_mediation',
      mission: 'Manages zero-login HMAC capability links, acknowledgement receipts, and partner webhook dispatch.',
      coveredScenarios: ['annexure_portal', 'deposits'],
      defaultVerdict: `${metrics.acknowledgedAnnexures}/${metrics.annexureCount} annexures acknowledged; default TTL set to ${policies.annexureDefaultTtlDays} days.`,
      defaultConfidence: 0.95,
      metricsSummary: `TTL ${policies.annexureDefaultTtlDays}d · ${metrics.annexureCount} links`,
    },
    {
      id: 'deposit_repair_actuary',
      seatNumber: 8,
      name: 'Security Deposit & Repair Actuary',
      wing: 'financial_insurance',
      mission: 'Links itemized move-out deductions to sealed findings, enforces normal-wear zero-rating, and computes net refunds.',
      coveredScenarios: ['deposits', 'rent_payouts'],
      defaultVerdict: `Tracking ${metrics.depositCount} deposit ledger(s); ₹${metrics.disputedDeductionsTotal.toLocaleString('en-IN')} currently disputed.`,
      defaultConfidence: 0.92,
      metricsSummary: `${metrics.depositCount} ledgers · wear protection ${policies.autoZeroNormalWear ? 'ON' : 'OFF'}`,
    },
    {
      id: 'insurance_fnol_triage',
      seatNumber: 9,
      name: 'Insurance FNOL & SIU Fraud Triage',
      wing: 'financial_insurance',
      mission: 'Verifies First Notice of Loss photos against pre-policy baselines and routes fast-track vs. SIU fraud holds.',
      coveredScenarios: ['insurance_fnol', 'evidence_timeline'],
      defaultVerdict: `${metrics.claimCount} active FNOL dossier(s); ${metrics.siuHoldCount} routed to SIU Fraud Hold.`,
      defaultConfidence: 0.94,
      metricsSummary: `${metrics.siuHoldCount}/${metrics.claimCount} SIU holds`,
    },
    {
      id: 'treasury_cfo_auditor',
      seatNumber: 10,
      name: 'Treasury & Stripe CFO Auditor',
      wing: 'financial_insurance',
      mission: 'Reconciles global Stripe payments, UPI QR/card receipts, FX exposure, and overdue rent alerts.',
      coveredScenarios: ['rent_payouts', 'deposits'],
      defaultVerdict: `Overdue alert lead time set to ${policies.cfoOverdueAlertDays}d; ${metrics.overdueRentCount} overdue rent item(s) detected.`,
      defaultConfidence: 0.95,
      metricsSummary: `Alert ${policies.cfoOverdueAlertDays}d · ${metrics.overdueRentCount} overdue`,
    },
    {
      id: 'rating_ux_analyst',
      seatNumber: 11,
      name: 'User Rating & Experience Analyst',
      wing: 'chief_evolution',
      mission: 'Synthesizes 1–5 star ratings from Snap Support and Scenario Reviews to pinpoint friction hotspots.',
      coveredScenarios: ['support_ux', 'inspections', 'deposits', 'rent_payouts', 'annexure_portal', 'insurance_fnol', 'evidence_timeline'],
      defaultVerdict: lowestScenario
        ? `Lowest-rated scenario: ${lowestScenario.label} (${lowestScenario.averageRating}/5 across ${lowestScenario.ratingCount} ratings).`
        : 'Collecting baseline scenario ratings.',
      defaultConfidence: 0.93,
      metricsSummary: `${aggregates.reduce((s, a) => s + a.ratingCount, 0)} ratings indexed`,
    },
    {
      id: 'chief_evolution_director',
      seatNumber: 12,
      name: 'Chief Product Evolution Director',
      wing: 'chief_evolution',
      mission: 'Orchestrates the full 12-agent swarm to ship rating-driven product upgrades, adaptive guardrails, and versioned releases.',
      coveredScenarios: ['inspections', 'deposits', 'insurance_fnol', 'rent_payouts', 'annexure_portal', 'evidence_timeline', 'support_ux'],
      defaultVerdict: `Active policy baseline ${policies.activePolicyVersion}; ${state.upgradeHistory.filter((u) => u.status === 'applied').length} live upgrade(s) applied.`,
      defaultConfidence: 0.96,
      metricsSummary: `Baseline ${policies.activePolicyVersion}`,
    },
  ];

  return definitions.map((d) => {
    const last = state.agentLastRuns[d.id];
    return {
      id: d.id,
      seatNumber: d.seatNumber,
      name: d.name,
      wing: d.wing,
      wingLabel: WING_LABELS[d.wing],
      mission: d.mission,
      coveredScenarios: d.coveredScenarios,
      status: last?.status ?? 'active',
      lastRunAt: last?.at ?? nowIso,
      lastVerdict: last?.verdict ?? d.defaultVerdict,
      confidence: last?.confidence ?? d.defaultConfidence,
      metricsSummary: d.metricsSummary,
    };
  });
}

function buildDeterministicDeliverables(
  scenario: ProductScenarioId,
  agents: SwarmAgentProfile[],
  aggregate: ScenarioRatingAggregate,
  policies: AdaptivePolicyConfig,
  metrics: WorkspaceSnapshotMetrics,
  fullSwarm: boolean,
): SwarmAgentDeliverable[] {
  const targetAgents = fullSwarm
    ? agents
    : agents.filter(
        (a) =>
          a.coveredScenarios.includes(scenario) ||
          a.id === 'rating_ux_analyst' ||
          a.id === 'chief_evolution_director',
      );

  const frictionHint =
    aggregate.recentNotes[0]?.frictionNote ||
    `Optimize reliability and transparency for ${aggregate.label}.`;

  return targetAgents.map((agent) => {
    let recommendedUpgrade = `Tighten validation guardrails for ${aggregate.label}.`;
    let verdict = agent.lastVerdict;

    switch (agent.id) {
      case 'capture_quality_guardian':
        verdict = `Audited ${metrics.imageCount} photos; current sharpness floor ${policies.captureSharpnessFloor}/100 (${metrics.retakeImageCount} retakes).`;
        recommendedUpgrade = `Raise blur rejection floor to ${Math.min(78, policies.captureSharpnessFloor + 4)}/100 and prompt framing guidance immediately on upload.`;
        break;
      case 'trust_forensics_auditor':
        verdict = `Screened C2PA, EXIF, ELA, and AI-synthesis vectors (${metrics.flaggedTrustCount} flagged frames).`;
        recommendedUpgrade = `Tighten AI-synthetic hold threshold to ${Math.max(0.45, Number((policies.aiSyntheticHoldThreshold - 0.05).toFixed(2)))} for disputed or high-value claims.`;
        break;
      case 'ssim_diff_specialist':
        verdict = `Evaluated structural alignment and SSIM threshold ${policies.ssimSensitivityThreshold.toFixed(2)} across ${metrics.inspectionCount} inspections.`;
        recommendedUpgrade = `Calibrate SSIM change sensitivity to ${Math.min(0.88, Number((policies.ssimSensitivityThreshold + 0.02).toFixed(2)))} to catch fine hairline surface wear.`;
        break;
      case 'wear_damage_classifier':
        verdict = `${metrics.findingCount} visual observations audited for neutral non-blame wording.`;
        recommendedUpgrade = `Keep automatic zero-rating on NORMAL_WEAR findings enabled with explicit evidence citations.`;
        break;
      case 'dispute_lease_mediator':
        verdict = `${metrics.openDisputeCount} open dispute(s) reviewed against dual sign-off controls.`;
        recommendedUpgrade = `Require dual-party acknowledgement before sealing contested move-out adjustments.`;
        break;
      case 'compliance_chain_verifier':
        verdict = `SHA-256 hash chain verified across ${metrics.auditCount} events (${metrics.auditValid ? 'intact' : 'needs check'}).`;
        recommendedUpgrade = `Stamp every applied Chief upgrade policy directly into the immutable SHA-256 audit log.`;
        break;
      case 'whatsapp_annexure_concierge':
        verdict = `${metrics.acknowledgedAnnexures}/${metrics.annexureCount} zero-login annexures confirmed (TTL ${policies.annexureDefaultTtlDays}d).`;
        recommendedUpgrade = `Shorten default capability link TTL to ${Math.max(30, policies.annexureDefaultTtlDays - 15)} days to tighten share-link hygiene.`;
        break;
      case 'deposit_repair_actuary':
        verdict = `Audited ${metrics.depositCount} security deposit ledgers (₹${metrics.disputedDeductionsTotal.toLocaleString('en-IN')} contested).`;
        recommendedUpgrade = `Enforce mandatory linked finding IDs on deductions and auto-zero normal wear items.`;
        break;
      case 'insurance_fnol_triage':
        verdict = `Triaged ${metrics.claimCount} FNOL claim dossiers (${metrics.siuHoldCount} SIU holds active).`;
        recommendedUpgrade = `Cross-verify FNOL uploads against sealed pre-policy baselines with stricter synthetic-image hold gating.`;
        break;
      case 'treasury_cfo_auditor':
        verdict = `Reconciled global rent receivables (${metrics.overdueRentCount} overdue; alert window ${policies.cfoOverdueAlertDays}d).`;
        recommendedUpgrade = `Reduce CFO overdue escalation lead time to ${Math.max(1, policies.cfoOverdueAlertDays - 1)} day(s) for cross-border leases.`;
        break;
      case 'rating_ux_analyst':
        verdict = `Scenario "${aggregate.label}" rated ${aggregate.averageRating}/5 across ${aggregate.ratingCount} review(s).`;
        recommendedUpgrade = `Address top user feedback signal directly: "${frictionHint.slice(0, 120)}"`;
        break;
      case 'chief_evolution_director':
        verdict = `Coordinated ${targetAgents.length} specialist agents targeting "${aggregate.label}" (${aggregate.priorityBand.toUpperCase()} priority).`;
        recommendedUpgrade = `Ship adaptive policy patch and verify zero regression across workspace tests & CI artifacts.`;
        break;
    }

    return {
      agentId: agent.id,
      agentName: agent.name,
      wing: agent.wing,
      verdict,
      metricBadge: agent.metricsSummary,
      recommendedUpgrade,
      confidence: agent.confidence,
    };
  });
}

function buildDeterministicPolicyPatch(
  scenario: ProductScenarioId,
  current: AdaptivePolicyConfig,
): { patch: Partial<AdaptivePolicyConfig>; summary: string[] } {
  const patch: Partial<AdaptivePolicyConfig> = {};
  const summary: string[] = [];

  switch (scenario) {
    case 'inspections':
      patch.captureSharpnessFloor = Math.min(80, current.captureSharpnessFloor + 4);
      patch.ssimSensitivityThreshold = Math.min(0.88, Number((current.ssimSensitivityThreshold + 0.02).toFixed(2)));
      patch.strictDualSignoffRequired = true;
      summary.push(`Raise capture sharpness floor: ${current.captureSharpnessFloor} → ${patch.captureSharpnessFloor}/100`);
      summary.push(`Increase SSIM diff sensitivity: ${current.ssimSensitivityThreshold.toFixed(2)} → ${patch.ssimSensitivityThreshold.toFixed(2)}`);
      summary.push('Enforce strict dual landlord + tenant sign-off before inspection sealing');
      break;
    case 'deposits':
      patch.autoZeroNormalWear = true;
      patch.strictDualSignoffRequired = true;
      summary.push('Lock automatic ₹0/$0 protection on Normal Wear & Tear deductions');
      summary.push('Require dual-party verification on contested move-out deposit deductions');
      break;
    case 'insurance_fnol':
      patch.aiSyntheticHoldThreshold = Math.max(0.42, Number((current.aiSyntheticHoldThreshold - 0.05).toFixed(2)));
      patch.ssimSensitivityThreshold = Math.min(0.88, Number((current.ssimSensitivityThreshold + 0.02).toFixed(2)));
      summary.push(`Tighten AI-synthetic fraud hold threshold: ${current.aiSyntheticHoldThreshold.toFixed(2)} → ${patch.aiSyntheticHoldThreshold.toFixed(2)}`);
      summary.push(`Calibrate pre-policy vs. FNOL SSIM threshold: ${current.ssimSensitivityThreshold.toFixed(2)} → ${patch.ssimSensitivityThreshold.toFixed(2)}`);
      break;
    case 'rent_payouts':
      patch.cfoOverdueAlertDays = Math.max(1, current.cfoOverdueAlertDays - 1);
      summary.push(`Tighten Agentic CFO overdue rent alert lead time: ${current.cfoOverdueAlertDays}d → ${patch.cfoOverdueAlertDays}d`);
      summary.push('Enable proactive multi-currency Stripe & UPI reconciliation checks');
      break;
    case 'annexure_portal':
      patch.annexureDefaultTtlDays = Math.max(30, current.annexureDefaultTtlDays - 15);
      summary.push(`Tighten WhatsApp annexure default expiry TTL: ${current.annexureDefaultTtlDays}d → ${patch.annexureDefaultTtlDays}d`);
      break;
    case 'evidence_timeline':
      patch.ssimSensitivityThreshold = Math.min(0.88, Number((current.ssimSensitivityThreshold + 0.02).toFixed(2)));
      patch.aiSyntheticHoldThreshold = Math.max(0.45, Number((current.aiSyntheticHoldThreshold - 0.04).toFixed(2)));
      summary.push(`Increase timeline SSIM precision: ${current.ssimSensitivityThreshold.toFixed(2)} → ${patch.ssimSensitivityThreshold.toFixed(2)}`);
      summary.push(`Tighten forensic tamper screening threshold: ${current.aiSyntheticHoldThreshold.toFixed(2)} → ${patch.aiSyntheticHoldThreshold.toFixed(2)}`);
      break;
    case 'support_ux':
      patch.proactiveMultilingualEscalation = true;
      summary.push('Enable proactive multilingual human Case ID escalation when confidence < 0.45');
      summary.push('Feed Snap 1–5★ feedback ratings automatically into Chief Evolution priority queue');
      break;
  }

  return { patch, summary };
}

const SWARM_SYNTHESIS_SCHEMA = {
  type: 'object',
  properties: {
    upgradeTitle: {
      type: 'string',
      description: 'Concise release-grade title for this Chief upgrade cycle (max 90 chars).',
    },
    executiveSummary: {
      type: 'string',
      description: '2-3 sentence plain-language executive summary referencing real user ratings and concrete product upgrades.',
    },
    consensusConfidence: {
      type: 'number',
      description: 'Overall swarm confidence between 0.5 and 0.99.',
    },
    agentUpgrades: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          agentId: { type: 'string' },
          verdict: { type: 'string' },
          recommendedUpgrade: { type: 'string' },
        },
        required: ['agentId', 'verdict', 'recommendedUpgrade'],
      },
    },
  },
  required: ['upgradeTitle', 'executiveSummary', 'consensusConfidence', 'agentUpgrades'],
};

async function synthesizeWithGemini(params: {
  scenario: ScenarioRatingAggregate;
  deliverables: SwarmAgentDeliverable[];
  policies: AdaptivePolicyConfig;
  mode: 'dispatch' | 'chief_evolve';
}): Promise<{
  status: 'live_gemini' | 'deterministic_only';
  modelUsed: string;
  error?: string;
  upgradeTitle?: string;
  executiveSummary?: string;
  consensusConfidence?: number;
  refinedDeliverables?: SwarmAgentDeliverable[];
}> {
  const model = getConfiguredGeminiModel();
  const ai = getSwarmGeminiClient();
  if (!ai) {
    return {
      status: 'deterministic_only',
      modelUsed: 'deterministic-swarm-engine',
      error: 'GEMINI_API_KEY is not configured in server secrets; displaying verified deterministic swarm analysis.',
    };
  }

  const prompt = `You are the Chief Product Evolution Director orchestrating ProofSnap's 12-Agent Swarm.
Operation Mode: ${params.mode === 'chief_evolve' ? 'Rating-Driven Product Upgrade Cycle' : 'Live Scenario Swarm Dispatch'}
Target Scenario: ${params.scenario.label} (${params.scenario.scenario})
Live User Rating Average: ${params.scenario.averageRating} / 5 (${params.scenario.ratingCount} ratings, priority: ${params.scenario.priorityBand})
Recent User Friction Notes:
${params.scenario.recentNotes.map((n) => `- [${n.rating}/5 by ${n.reviewerName}]: ${n.frictionNote}`).join('\n') || '- No explicit friction notes yet.'}

Active Adaptive Runtime Guardrails:
${JSON.stringify(params.policies)}

Deterministic Specialist Telemetry (${params.deliverables.length} agents):
${params.deliverables.map((d) => `- ${d.agentId} (${d.agentName}): ${d.verdict} | Baseline proposal: ${d.recommendedUpgrade}`).join('\n')}

Synthesize a concrete, grounded, production-grade upgrade brief directly addressing the user ratings and friction notes above. Keep every agent verdict and recommendedUpgrade crisp (1-2 sentences) and strictly grounded in ProofSnap's real inspection, deposit, insurance FNOL, Stripe CFO, WhatsApp annexure, and support capabilities.`;

  try {
    const interaction = await Promise.race([
      ai.interactions.create({
        model,
        input: prompt,
        system_instruction:
          'You are the Chief Product Evolution Orchestrator for ProofSnap. Produce concise, factual, user-rating-driven product engineering upgrades in strict JSON format. Never invent fake external metrics.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SWARM_SYNTHESIS_SCHEMA,
        },
        store: false,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini swarm synthesis timed out after 25s.')), 25000),
      ),
    ]);

    const raw = interaction.output_text?.trim();
    if (!raw) {
      throw new Error('Gemini returned an empty swarm synthesis payload.');
    }
    const parsed = JSON.parse(raw) as {
      upgradeTitle?: string;
      executiveSummary?: string;
      consensusConfidence?: number;
      agentUpgrades?: Array<{ agentId: string; verdict: string; recommendedUpgrade: string }>;
    };

    const byId = new Map(
      (parsed.agentUpgrades || []).map((item) => [item.agentId, item]),
    );
    const refinedDeliverables = params.deliverables.map((d) => {
      const refined = byId.get(d.agentId);
      if (!refined) return d;
      return {
        ...d,
        verdict: refined.verdict?.trim() || d.verdict,
        recommendedUpgrade: refined.recommendedUpgrade?.trim() || d.recommendedUpgrade,
      };
    });

    return {
      status: 'live_gemini',
      modelUsed: model,
      upgradeTitle: parsed.upgradeTitle?.trim(),
      executiveSummary: parsed.executiveSummary?.trim(),
      consensusConfidence:
        typeof parsed.consensusConfidence === 'number'
          ? Math.max(0.5, Math.min(0.99, Number(parsed.consensusConfidence.toFixed(2))))
          : undefined,
      refinedDeliverables,
    };
  } catch (err) {
    return {
      status: 'deterministic_only',
      modelUsed: model,
      error: err instanceof Error ? err.message : 'Gemini swarm synthesis failed.',
    };
  }
}

export async function getSwarmOverview(): Promise<SwarmOverviewResponse> {
  const state = loadSwarmState();
  const metrics = await collectWorkspaceMetrics();
  const allRatings = mergeAllRatings(state, metrics);
  const scenarioRatings = aggregateRatingsByScenario(allRatings);
  const agents = buildTwelveAgentRoster(state, metrics, scenarioRatings);

  const totalRatings = allRatings.length;
  const overallAverageRating =
    totalRatings > 0
      ? Number((allRatings.reduce((s, r) => s + r.rating, 0) / totalRatings).toFixed(2))
      : 4.5;

  state.campaign = normalizeCampaign(state.campaign);
  return {
    releaseVersion: RELEASE_VERSION,
    agents,
    scenarioRatings,
    recentRatings: allRatings.slice(0, 20),
    activePolicies: { ...state.activePolicies },
    upgradeHistory: state.upgradeHistory.slice(0, 20),
    recentDispatches: state.recentDispatches.slice(0, 12),
    campaign: { ...state.campaign },
    stats: {
      totalAgents: agents.length,
      totalRatings,
      overallAverageRating,
      appliedUpgradesCount: state.upgradeHistory.filter((u) => u.status === 'applied').length,
      totalSwarmRuns: state.recentDispatches.length + state.upgradeHistory.length,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    },
  };
}

export async function submitScenarioRating(input: {
  scenario: ProductScenarioId;
  rating: 1 | 2 | 3 | 4 | 5;
  frictionNote: string;
  reviewerName: string;
  reviewerRole: string;
  source?: 'swarm_command' | 'snap_mascot';
}): Promise<{ entry: ScenarioRatingEntry; overview: SwarmOverviewResponse }> {
  const state = loadSwarmState();
  const entry: ScenarioRatingEntry = {
    id: `rat_${crypto.randomBytes(5).toString('hex')}`,
    scenario: input.scenario,
    rating: input.rating,
    reviewerName: input.reviewerName.trim() || 'Workspace Reviewer',
    reviewerRole: input.reviewerRole.trim() || 'User',
    frictionNote: input.frictionNote.trim(),
    source: input.source ?? 'swarm_command',
    createdAt: new Date().toISOString(),
  };
  state.ratings = [entry, ...state.ratings].slice(0, 200);
  saveSwarmState(state);
  const overview = await getSwarmOverview();
  return { entry, overview };
}

export async function dispatchSwarmForScenario(input: {
  scenario: ProductScenarioId;
  fullSwarm?: boolean;
}): Promise<{ dispatch: SwarmDispatchResult; overview: SwarmOverviewResponse }> {
  const t0 = performance.now();
  const state = loadSwarmState();
  const metrics = await collectWorkspaceMetrics();
  const allRatings = mergeAllRatings(state, metrics);
  const scenarioRatings = aggregateRatingsByScenario(allRatings);
  const agents = buildTwelveAgentRoster(state, metrics, scenarioRatings);

  const targetAggregate =
    scenarioRatings.find((s) => s.scenario === input.scenario) || scenarioRatings[0];
  const baseDeliverables = buildDeterministicDeliverables(
    input.scenario,
    agents,
    targetAggregate,
    state.activePolicies,
    metrics,
    Boolean(input.fullSwarm),
  );

  const synth = await synthesizeWithGemini({
    scenario: targetAggregate,
    deliverables: baseDeliverables,
    policies: state.activePolicies,
    mode: 'dispatch',
  });

  const deliverables = synth.refinedDeliverables || baseDeliverables;
  const nowIso = new Date().toISOString();
  const overallConfidence =
    synth.consensusConfidence ??
    Number(
      (
        deliverables.reduce((s, d) => s + d.confidence, 0) /
        Math.max(1, deliverables.length)
      ).toFixed(2),
    );

  const dispatch: SwarmDispatchResult = {
    runId: `swm_${crypto.randomBytes(5).toString('hex')}`,
    scenario: input.scenario,
    scenarioLabel: targetAggregate.label,
    dispatchedAt: nowIso,
    durationMs: Math.max(1, Math.round(performance.now() - t0)),
    modelUsed: synth.modelUsed,
    geminiStatus: synth.status,
    geminiError: synth.error,
    consensusSummary:
      synth.executiveSummary ||
      `Dispatched ${deliverables.length} ProofSnap specialist agent(s) on ${targetAggregate.label} (rated ${targetAggregate.averageRating}/5). Verified live workspace telemetry and prepared actionable guardrail upgrades.`,
    overallConfidence,
    deliverables,
  };

  for (const d of deliverables) {
    state.agentLastRuns[d.agentId] = {
      at: nowIso,
      verdict: d.verdict,
      confidence: d.confidence,
      status: 'dispatched',
    };
  }
  state.recentDispatches = [dispatch, ...state.recentDispatches].slice(0, 20);
  saveSwarmState(state);

  const overview = await getSwarmOverview();
  return { dispatch, overview };
}

export async function runChiefEvolutionCycle(input: {
  targetScenario?: ProductScenarioId;
}): Promise<{ proposal: ChiefUpgradeProposal; overview: SwarmOverviewResponse }> {
  const state = loadSwarmState();
  const metrics = await collectWorkspaceMetrics();
  const allRatings = mergeAllRatings(state, metrics);
  const scenarioRatings = aggregateRatingsByScenario(allRatings);
  const agents = buildTwelveAgentRoster(state, metrics, scenarioRatings);

  // Pick explicit scenario or automatically target the lowest-rated scenario
  const sortedByUrgency = [...scenarioRatings].sort((a, b) => a.averageRating - b.averageRating);
  const targetAggregate = input.targetScenario
    ? scenarioRatings.find((s) => s.scenario === input.targetScenario) || sortedByUrgency[0]
    : sortedByUrgency[0];

  const baseDeliverables = buildDeterministicDeliverables(
    targetAggregate.scenario,
    agents,
    targetAggregate,
    state.activePolicies,
    metrics,
    true, // Chief evolution dispatches the full 12-agent swarm!
  );

  const { patch, summary } = buildDeterministicPolicyPatch(
    targetAggregate.scenario,
    state.activePolicies,
  );

  const synth = await synthesizeWithGemini({
    scenario: targetAggregate,
    deliverables: baseDeliverables,
    policies: state.activePolicies,
    mode: 'chief_evolve',
  });

  const nextPatchNum = state.patchCounter + 1;
  state.patchCounter = nextPatchNum;
  const versionTag = `v3.0.${nextPatchNum}`;
  const nowIso = new Date().toISOString();
  const deliverables = synth.refinedDeliverables || baseDeliverables;

  const proposal: ChiefUpgradeProposal = {
    id: `upg_${crypto.randomBytes(5).toString('hex')}`,
    versionTag,
    targetScenario: targetAggregate.scenario,
    targetScenarioLabel: targetAggregate.label,
    triggerAverageRating: targetAggregate.averageRating,
    title:
      synth.upgradeTitle ||
      `${versionTag}: ${targetAggregate.label} Rating-Driven Hardening`,
    executiveSummary:
      synth.executiveSummary ||
      `Chief orchestrated all 12 ProofSnap agents after analyzing ${targetAggregate.ratingCount} rating(s) (${targetAggregate.averageRating}/5 avg) for ${targetAggregate.label}. Proposed live adaptive policy updates ready for one-click activation.`,
    dispatchedAgentIds: deliverables.map((d) => d.agentId),
    deliverables,
    policyPatch: patch,
    policyPatchSummary: summary,
    status: 'proposed',
    modelUsed: synth.modelUsed,
    geminiStatus: synth.status,
    geminiError: synth.error,
    createdAt: nowIso,
  };

  for (const d of deliverables) {
    state.agentLastRuns[d.agentId] = {
      at: nowIso,
      verdict: d.verdict,
      confidence: d.confidence,
      status: 'dispatched',
    };
  }
  state.upgradeHistory = [proposal, ...state.upgradeHistory].slice(0, 30);
  saveSwarmState(state);

  const overview = await getSwarmOverview();
  return { proposal, overview };
}

export async function applyChiefUpgradeProposal(input: {
  upgradeId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
}): Promise<{ applied: ChiefUpgradeProposal; overview: SwarmOverviewResponse }> {
  const state = loadSwarmState();
  const idx = state.upgradeHistory.findIndex((u) => u.id === input.upgradeId);
  if (idx === -1) {
    throw new Error('Upgrade proposal not found.');
  }
  const proposal = state.upgradeHistory[idx];
  const nowIso = new Date().toISOString();

  state.activePolicies = {
    ...state.activePolicies,
    ...proposal.policyPatch,
    activePolicyVersion: proposal.versionTag,
    lastUpdatedAt: nowIso,
  };

  const auditHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        upgradeId: proposal.id,
        versionTag: proposal.versionTag,
        policyPatch: proposal.policyPatch,
        actorUid: input.actorUid,
        appliedAt: nowIso,
      }),
    )
    .digest('hex');

  const updatedProposal: ChiefUpgradeProposal = {
    ...proposal,
    status: 'applied',
    appliedAt: nowIso,
    auditHash,
  };
  state.upgradeHistory[idx] = updatedProposal;

  for (const agentId of proposal.dispatchedAgentIds) {
    const existing = state.agentLastRuns[agentId];
    if (existing) {
      state.agentLastRuns[agentId] = {
        ...existing,
        status: 'upgraded',
        at: nowIso,
      };
    }
  }

  // Record into immutable hash-chained audit trail when demo store is active
  try {
    const demo = await ensureDemoDatasetLoaded();
    const primaryProp = demo.properties[0];
    if (primaryProp) {
      createHashChainedEvent(demo.auditLogs, {
        propertyId: primaryProp.id,
        ownerId: primaryProp.ownerId,
        actorUid: input.actorUid,
        actorName: input.actorName,
        actorRole: input.actorRole as 'landlord' | 'tenant' | 'property_manager' | 'admin',
        participantIds: primaryProp.participantIds,
        action: 'CHIEF_SWARM_UPGRADE_APPLIED',
        entityType: 'swarm_upgrade',
        entityId: proposal.versionTag,
        summary: `Applied Chief rating-driven upgrade ${proposal.versionTag} for ${proposal.targetScenarioLabel}: ${proposal.policyPatchSummary.join('; ')}.`,
        serverTimestamp: nowIso,
      });
      persistDemoStore(demo);
    }
  } catch {
    // audit log best-effort when running outside demo store
  }

  saveSwarmState(state);
  const overview = await getSwarmOverview();
  return { applied: updatedProposal, overview };
}

export async function updateChiefCampaign(input: {
  enabled?: boolean;
  endAt?: string;
  cadenceMinutes?: number;
  autoApplyUpgrades?: boolean;
  campaignName?: string;
}): Promise<{ campaign: ChiefUpgradeCampaign; overview: SwarmOverviewResponse }> {
  const state = loadSwarmState();
  const nextEndAt = input.endAt ? new Date(input.endAt).toISOString() : state.campaign.endAt;
  const nextCadence =
    typeof input.cadenceMinutes === 'number'
      ? Math.max(15, Math.min(1440, Math.round(input.cadenceMinutes)))
      : state.campaign.cadenceMinutes;
  const endMs = Date.parse(nextEndAt);
  const nowMs = Date.now();
  const nextScheduledRunAt =
    endMs > nowMs
      ? new Date(Math.min(endMs, nowMs + nextCadence * 60_000)).toISOString()
      : undefined;

  state.campaign = normalizeCampaign({
    ...state.campaign,
    campaignName: input.campaignName?.trim() || state.campaign.campaignName,
    enabled: input.enabled ?? state.campaign.enabled,
    endAt: nextEndAt,
    cadenceMinutes: nextCadence,
    autoApplyUpgrades: input.autoApplyUpgrades ?? state.campaign.autoApplyUpgrades,
    nextScheduledRunAt,
  });

  saveSwarmState(state);
  const overview = await getSwarmOverview();
  return { campaign: { ...state.campaign }, overview };
}

let campaignTickInFlight = false;

export async function executeChiefCampaignTick(options?: {
  force?: boolean;
  actorUid?: string;
  actorName?: string;
}): Promise<{
  ran: boolean;
  reason: string;
  proposal?: ChiefUpgradeProposal;
  overview: SwarmOverviewResponse;
}> {
  const state = loadSwarmState();
  state.campaign = normalizeCampaign(state.campaign);

  if (state.campaign.status === 'completed') {
    saveSwarmState(state);
    return {
      ran: false,
      reason: `Campaign completed at ${state.campaign.endAt}.`,
      overview: await getSwarmOverview(),
    };
  }
  if (!options?.force && !state.campaign.enabled) {
    return {
      ran: false,
      reason: 'Campaign is currently paused.',
      overview: await getSwarmOverview(),
    };
  }
  if (campaignTickInFlight) {
    return {
      ran: false,
      reason: 'A Chief campaign cycle is already running.',
      overview: await getSwarmOverview(),
    };
  }

  campaignTickInFlight = true;
  try {
    // Rotate cleanly across lowest-rated scenarios so repeated cycles upgrade the entire product
    const currentOverview = await getSwarmOverview();
    const sorted = [...currentOverview.scenarioRatings].sort((a, b) => a.averageRating - b.averageRating);
    const chosen =
      sorted.find((s) => s.scenario !== state.campaign.lastTargetScenario) || sorted[0];

    const evolved = await runChiefEvolutionCycle({ targetScenario: chosen?.scenario });
    let finalProposal = evolved.proposal;

    if (state.campaign.autoApplyUpgrades) {
      const applied = await applyChiefUpgradeProposal({
        upgradeId: evolved.proposal.id,
        actorUid: options?.actorUid || 'chief_autopilot',
        actorName: options?.actorName || 'Chief Autopilot (Dec 30 Campaign)',
        actorRole: 'admin',
      });
      finalProposal = applied.applied;
    }

    const updatedState = loadSwarmState();
    const nowMs = Date.now();
    const endMs = Date.parse(updatedState.campaign.endAt);
    updatedState.campaign = normalizeCampaign({
      ...updatedState.campaign,
      cyclesCompleted: updatedState.campaign.cyclesCompleted + 1,
      lastCycleAt: new Date(nowMs).toISOString(),
      lastTargetScenario: finalProposal.targetScenario,
      lastAppliedVersion: finalProposal.versionTag,
      nextScheduledRunAt:
        nowMs < endMs
          ? new Date(Math.min(endMs, nowMs + updatedState.campaign.cadenceMinutes * 60_000)).toISOString()
          : undefined,
    });
    saveSwarmState(updatedState);

    return {
      ran: true,
      reason: `Completed autonomous cycle #${updatedState.campaign.cyclesCompleted} (${finalProposal.versionTag} for ${finalProposal.targetScenarioLabel}).`,
      proposal: finalProposal,
      overview: await getSwarmOverview(),
    };
  } finally {
    campaignTickInFlight = false;
  }
}

let schedulerInterval: ReturnType<typeof setInterval> | null = null;

export function startChiefCampaignScheduler(): void {
  if (schedulerInterval || process.env.VITEST) return;
  // Lightweight 60-second check; executes Chief upgrade cycle whenever nextScheduledRunAt is reached before Dec 30, 2026
  schedulerInterval = setInterval(() => {
    const state = loadSwarmState();
    const camp = normalizeCampaign(state.campaign);
    if (camp.status !== 'running' || !camp.enabled || !camp.nextScheduledRunAt) {
      if (camp.status !== state.campaign.status) {
        state.campaign = camp;
        saveSwarmState(state);
      }
      return;
    }
    if (Date.now() >= Date.parse(camp.nextScheduledRunAt)) {
      void executeChiefCampaignTick({
        force: false,
        actorUid: 'chief_autopilot',
        actorName: 'Chief Autopilot Scheduler',
      }).catch(() => {});
    }
  }, 60_000);
  if (typeof schedulerInterval.unref === 'function') {
    schedulerInterval.unref();
  }
}

