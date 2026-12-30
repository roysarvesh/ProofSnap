import { auth } from './firebase';
import type {
  AgentRun,
  AnnexureLink,
  AuditChainVerification,
  AuditLog,
  BankAccountType,
  CaptureMethod,
  ChiefUpgradeCampaign,
  ChiefUpgradeProposal,
  Comment,
  DemoAccountInfo,
  DepositCustodyType,
  DepositDeductionCategory,
  DiffRegion,
  Dispute,
  ImageTrustAssessment,
  Inspection,
  InspectionImage,
  InspectionReport,
  InsuranceAdjusterDecisionType,
  InsuranceClaimCase,
  InsurancePerilType,
  PayoutAccount,
  PayoutPreferredRail,
  ProductScenarioId,
  Property,
  PropertyType,
  PropertyVerificationChecklist,
  PropertyVerificationStatus,
  PublicAnnexurePayload,
  RentPaymentRail,
  RentTransaction,
  RentTransactionCategory,
  RentTransactionDirection,
  Room,
  RoundtableTurn,
  ScenarioRatingEntry,
  SecurityDepositLedger,
  SupportAgentReply,
  SupportCase,
  SupportCaseStatus,
  SupportCategoryId,
  SupportFeedback,
  SupportPreferredChannel,
  SupportedCurrency,
  SwarmDispatchResult,
  SwarmOverviewResponse,
  UserProfile,
  VisualFinding,
} from '../types/domain';
import type { OrchestrationResponse } from '../../server/orchestration/types';
import type {
  AgenticCfoBriefing,
  CashflowProjectionBucket,
  CfoSubAgentReport,
  CurrencyExposureRow,
  StripeProductRecommendation,
} from '../../server/cfo/agenticCfoService';
import type { WorkspaceData } from './firestoreService';

// Session bearer tokens held strictly in JS memory (never persisted in localStorage/sessionStorage)
let inMemoryAdminToken: string | null = null;
let inMemoryDemoToken: string | null = null;

export function setInMemoryAdminToken(token: string | null): void {
  inMemoryAdminToken = token;
}

export function getInMemoryAdminToken(): string | null {
  return inMemoryAdminToken;
}

export function setInMemoryDemoToken(token: string | null): void {
  inMemoryDemoToken = token;
}

export function getInMemoryDemoToken(): string | null {
  return inMemoryDemoToken;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  if (inMemoryAdminToken) {
    return { Authorization: `Bearer ${inMemoryAdminToken}` };
  }
  if (inMemoryDemoToken) {
    return { Authorization: `Bearer ${inMemoryDemoToken}` };
  }
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in required before calling backend services.');
  }
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

export interface ServerHealthStatus {
  ok: boolean;
  configuredModel: string;
  geminiConfigured: boolean;
  demoModeEnabled: boolean;
  serverTime: string;
}

export async function fetchServerHealth(): Promise<ServerHealthStatus> {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error('Unable to reach ProofSnap backend.');
  return res.json();
}

// ------------------------------------------------------------------
// Master Admin ID & Password Auth & Unrestricted Workspace
// ------------------------------------------------------------------
export interface AdminAuthStatus {
  configured: boolean;
  mode: 'env_secret' | 'claimed_profile' | 'needs_setup';
  defaultAdminIdHint?: string;
  displayName?: string;
}

export interface AdminSessionResponse {
  token: string;
  expiresAt: string;
  profile: UserProfile;
}

export async function fetchAdminAuthStatus(): Promise<AdminAuthStatus> {
  const res = await fetch('/api/v1/admin/auth/status');
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to check Master Admin status.');
  return data;
}

export async function setupAdminProfileApi(params: {
  adminId: string;
  password: string;
  displayName?: string;
}): Promise<AdminSessionResponse> {
  const res = await fetch('/api/v1/admin/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to initialize Master Admin profile.');
  setInMemoryDemoToken(null);
  setInMemoryAdminToken(data.token);
  return data;
}

export async function loginAdminApi(params: {
  adminId: string;
  password: string;
}): Promise<AdminSessionResponse> {
  const res = await fetch('/api/v1/admin/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Invalid Admin ID or password.');
  setInMemoryDemoToken(null);
  setInMemoryAdminToken(data.token);
  return data;
}

export async function fetchAdminWorkspace(): Promise<
  WorkspaceData & { auditVerification: AuditChainVerification; profile?: UserProfile }
> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/admin/workspace', { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to load Master Admin workspace.');
  return data;
}

// ------------------------------------------------------------------
// Demo Mode Discovery, Sandboxed Sessions & Workspace
// ------------------------------------------------------------------
export async function fetchDemoAccounts(): Promise<{
  demoModeEnabled: boolean;
  disclaimer: string;
  accounts: DemoAccountInfo[];
}> {
  const res = await fetch('/api/demo/accounts');
  if (!res.ok) throw new Error('Unable to load demo accounts.');
  return res.json();
}

export async function createDemoSession(uid: string): Promise<{
  token: string;
  expiresAt: string;
  account: DemoAccountInfo;
}> {
  const res = await fetch('/api/demo/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uid }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to start demo session.');
  setInMemoryAdminToken(null);
  setInMemoryDemoToken(data.token);
  return data;
}

export async function fetchDemoWorkspace(): Promise<
  WorkspaceData & { auditVerification: AuditChainVerification; profile?: UserProfile }
> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/demo/workspace', { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to load demo workspace.');
  return data;
}

export async function resetDemoWorkspace(): Promise<{
  ok: boolean;
  counts: Record<string, number>;
  auditValid: boolean;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/demo/reset', {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to reset demo dataset.');
  return data;
}

export async function toggleAdminDemoMode(enabled: boolean): Promise<{ demoModeEnabled: boolean }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/demo-mode', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to update Demo Mode toggle.');
  return data;
}

export async function fetchAuditChainVerification(): Promise<{
  scope: 'demo' | 'production';
  verification: AuditChainVerification;
  events: AuditLog[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/audit/verify', { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to verify audit chain.');
  return data;
}

// ------------------------------------------------------------------
// Image Trust Analyzer, Upload, Versioned Replace & Delete Guard
// ------------------------------------------------------------------
export interface UploadedImageResponse {
  id: string;
  storageKey: string;
  fileUrl: string;
  sha256: string;
  dHash: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  fileSizeBytes: number;
  width: number;
  height: number;
  captureMethod?: CaptureMethod;
  deviceInfo?: string;
  clientCapturedAt?: string;
  serverUploadedAt: string;
  qualityStatus: 'pass' | 'warn' | 'retake_required';
  qualityScore: number;
  blurVariance: number;
  brightnessMean: number;
  qualityNotes: string;
  isDuplicate: boolean;
  trustAssessment?: ImageTrustAssessment;
  version?: number;
}

export async function uploadInspectionPhoto(params: {
  file: File;
  propertyId: string;
  inspectionId: string;
  roomId: string;
  surfaceTag: string;
  viewpointLabel: string;
  captureMethod?: CaptureMethod;
  deviceInfo?: string;
  includeGpsConsent?: boolean;
  clientCapturedAt?: string;
  existingHashes?: string[];
}): Promise<UploadedImageResponse> {
  const headers = await getAuthHeaders();
  const form = new FormData();
  form.append('file', params.file);
  form.append('propertyId', params.propertyId);
  form.append('inspectionId', params.inspectionId);
  form.append('roomId', params.roomId);
  form.append('surfaceTag', params.surfaceTag);
  form.append('viewpointLabel', params.viewpointLabel);
  form.append('captureMethod', params.captureMethod || 'imported_photo');
  if (params.deviceInfo) form.append('deviceInfo', params.deviceInfo);
  if (params.includeGpsConsent) form.append('includeGpsConsent', 'true');
  if (params.clientCapturedAt) form.append('clientCapturedAt', params.clientCapturedAt);
  if (params.existingHashes && params.existingHashes.length > 0) {
    form.append('existingHashes', JSON.stringify(params.existingHashes));
  }

  const res = await fetch('/api/evidence/upload', {
    method: 'POST',
    headers,
    body: form,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to upload photograph.');
  }
  return data as UploadedImageResponse;
}

export async function analyzeImageTrustStandalone(params: {
  file: File;
  captureMethod: CaptureMethod;
  includeGpsConsent?: boolean;
}): Promise<ImageTrustAssessment> {
  const headers = await getAuthHeaders();
  const form = new FormData();
  form.append('file', params.file);
  form.append('captureMethod', params.captureMethod);
  if (params.includeGpsConsent) form.append('includeGpsConsent', 'true');
  form.append('clientCapturedAt', new Date(params.file.lastModified).toISOString());

  const res = await fetch('/api/trust/analyze', {
    method: 'POST',
    headers,
    body: form,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Image trust analysis failed.');
  return data as ImageTrustAssessment;
}

export async function replaceEvidencePhoto(params: {
  originalImageId: string;
  propertyId: string;
  inspectionId: string;
  previousVersion?: number;
  file: File;
  reason: string;
  captureMethod?: CaptureMethod;
}): Promise<{
  originalPreserved: boolean;
  originalImageId: string;
  replacement: UploadedImageResponse & { version: number; parentImageId: string; replacementReason: string };
  auditEvent: AuditLog;
}> {
  const headers = await getAuthHeaders();
  const form = new FormData();
  form.append('file', params.file);
  form.append('reason', params.reason);
  form.append('propertyId', params.propertyId);
  form.append('inspectionId', params.inspectionId);
  form.append('previousVersion', String(params.previousVersion ?? 1));
  form.append('captureMethod', params.captureMethod || 'imported_photo');

  const res = await fetch(`/api/evidence/${encodeURIComponent(params.originalImageId)}/replace`, {
    method: 'POST',
    headers,
    body: form,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create versioned photo replacement.');
  return data;
}

export async function attemptDeleteEvidencePhoto(params: {
  imageId: string;
  propertyId: string;
  inspectionId: string;
}): Promise<{ rejected: boolean; message: string; auditEvent?: AuditLog }> {
  const headers = await getAuthHeaders();
  const q = new URLSearchParams({
    propertyId: params.propertyId,
    inspectionId: params.inspectionId,
  });
  const res = await fetch(`/api/evidence/${encodeURIComponent(params.imageId)}?${q.toString()}`, {
    method: 'DELETE',
    headers,
  });
  const data = await res.json();
  return {
    rejected: res.status === 403,
    message: data.error || 'Deletion rejected.',
    auditEvent: data.auditEvent,
  };
}

export async function compareHistoricalPair(params: {
  baselineStorageKey: string;
  currentStorageKey: string;
  baselineMimeType?: string;
  currentMimeType?: string;
  isDemo?: boolean;
}): Promise<{
  ssimScore: number;
  alignmentStatus: 'aligned' | 'shifted' | 'unalignable';
  shiftX: number;
  shiftY: number;
  lightingDelta: number;
  regions: DiffRegion[];
  summaryNote: string;
  heatmapUrl: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/compare/pair', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Comparison failed.');
  return data;
}

// ------------------------------------------------------------------
// Demo Mode Collaboration & Dispute Actions
// ------------------------------------------------------------------
export async function postDemoComment(params: {
  propertyId: string;
  inspectionId: string;
  findingId?: string;
  body: string;
}): Promise<Comment> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/demo/comments', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to post comment.');
  return data;
}

export async function raiseDemoDispute(params: {
  propertyId: string;
  inspectionId: string;
  findingId: string;
  reason: string;
}): Promise<Dispute> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/demo/disputes', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to create dispute.');
  return data;
}

export async function requestDemoDisputeManualReview(disputeId: string): Promise<Dispute> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/demo/disputes/${encodeURIComponent(disputeId)}/manual-review`, {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to request manual review.');
  return data;
}

export async function resolveDemoDispute(disputeId: string, resolutionNote: string): Promise<Dispute> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/demo/disputes/${encodeURIComponent(disputeId)}/resolve`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ resolutionNote }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to resolve dispute.');
  return data;
}

export async function generateDemoDisputePdf(disputeId: string): Promise<InspectionReport> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/demo/disputes/${encodeURIComponent(disputeId)}/report`, {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to generate neutral dispute PDF.');
  return data;
}

export async function reviewDemoFinding(
  findingId: string,
  reviewStatus: 'accepted' | 'disputed' | 'resolved',
): Promise<VisualFinding> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/demo/findings/${encodeURIComponent(findingId)}/review`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ reviewStatus }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to update finding review status.');
  return data;
}

// ------------------------------------------------------------------
// Existing Production Endpoints (Preserved)
// ------------------------------------------------------------------
export async function seedDemoEvidenceAssets(params: {
  propertyId: string;
  moveInInspectionId: string;
  moveOutInspectionId: string;
}) {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/evidence/seed-demo-assets', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to initialize demo assets.');
  }
  return data;
}

export async function runSixSeatAnalysis(params: {
  property: Property;
  inspection: Inspection;
  rooms: Room[];
  baselineImages: InspectionImage[];
  currentImages: InspectionImage[];
}): Promise<OrchestrationResponse> {
  const headers = await getAuthHeaders();
  const roomNameMap = new Map(params.rooms.map((r) => [r.id, r]));

  const mapImg = (img: InspectionImage) => {
    const room = roomNameMap.get(img.roomId);
    return {
      id: img.id,
      roomId: img.roomId,
      roomName: room?.name || 'Room',
      roomType: room?.roomType || 'living_room',
      surfaceTag: img.surfaceTag,
      viewpointLabel: img.viewpointLabel,
      storageKey: img.storageKey,
      sha256: img.sha256,
      dHash: img.dHash,
      mimeType: img.mimeType,
      width: img.width,
      height: img.height,
      serverUploadedAt: img.serverUploadedAt,
      qualityStatus: img.qualityStatus,
      qualityScore: img.qualityScore,
      isDuplicate: img.isDuplicate,
    };
  };

  const res = await fetch('/api/inspections/analyze', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      propertyId: params.property.id,
      propertyName: params.property.name,
      inspectionId: params.inspection.id,
      inspectionType: params.inspection.type,
      rooms: params.rooms.map((r) => ({
        id: r.id,
        name: r.name,
        roomType: r.roomType,
        fixtures: r.fixtures,
        checklistItems: r.checklistItems,
      })),
      baselineImages: params.baselineImages.map(mapImg),
      currentImages: params.currentImages.map(mapImg),
      useGemini: true,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Six-seat analysis pipeline failed.');
  }
  return data as OrchestrationResponse;
}

export async function sealEvidenceManifest(params: {
  propertyId: string;
  inspectionId: string;
  version: number;
  imageHashes: string[];
  findingIds: string[];
}): Promise<{ manifestSha256: string; sealedAt: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/evidence/seal-manifest', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to seal evidence manifest.');
  return data;
}

export async function generateInspectionPdf(params: {
  property: Property;
  inspection: Inspection;
  rooms: Room[];
  images: InspectionImage[];
  findings: VisualFinding[];
  comments: Comment[];
  disputes: Dispute[];
  manifestSha256?: string;
}): Promise<{
  reportId: string;
  storageKey: string;
  pdfSha256: string;
  downloadUrl: string;
  shareExpiresAt: string;
  verificationStatus: 'verified' | 'flagged';
  unresolvedCount: number;
}> {
  const headers = await getAuthHeaders();

  const extractHeatmapKey = (url?: string): string | undefined => {
    if (!url) return undefined;
    try {
      const parsed = new URL(url, window.location.origin);
      return parsed.searchParams.get('key') || undefined;
    } catch {
      return undefined;
    }
  };

  const res = await fetch('/api/reports/generate', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      property: {
        id: params.property.id,
        name: params.property.name,
        address: params.property.address,
        unitNumber: params.property.unitNumber,
        propertyType: params.property.propertyType,
      },
      inspection: {
        id: params.inspection.id,
        title: params.inspection.title,
        type: params.inspection.type,
        status: params.inspection.status,
        version: params.inspection.version,
        verifiedEventAt: params.inspection.verifiedEventAt,
        landlordSignedBy: params.inspection.landlordSignedBy,
        landlordSignedAt: params.inspection.landlordSignedAt,
        tenantSignedBy: params.inspection.tenantSignedBy,
        tenantSignedAt: params.inspection.tenantSignedAt,
        summary: params.inspection.summary,
      },
      rooms: params.rooms.map((r) => ({ id: r.id, name: r.name, roomType: r.roomType })),
      images: params.images.map((i) => ({
        id: i.id,
        roomId: i.roomId,
        surfaceTag: i.surfaceTag,
        viewpointLabel: i.viewpointLabel,
        storageKey: i.storageKey,
        sha256: i.sha256,
        serverUploadedAt: i.serverUploadedAt,
        clientCapturedAt: i.clientCapturedAt,
        qualityStatus: i.qualityStatus,
        qualityScore: i.qualityScore,
      })),
      findings: params.findings.map((f) => ({
        id: f.id,
        roomId: f.roomId,
        baselineImageId: f.baselineImageId,
        currentImageId: f.currentImageId,
        heatmapStorageKey: extractHeatmapKey(f.heatmapUrl),
        classification: f.classification,
        surface: f.surface,
        observation: f.observation,
        uncertaintyNote: f.uncertaintyNote,
        confidence: f.confidence,
        ssimScore: f.ssimScore,
        alignmentStatus: f.alignmentStatus,
        auditStatus: f.auditStatus,
        auditNotes: f.auditNotes,
        reviewStatus: f.reviewStatus,
      })),
      comments: params.comments.map((c) => ({
        authorName: c.authorName,
        authorRole: c.authorRole,
        body: c.body,
        findingId: c.findingId,
      })),
      disputes: params.disputes.map((d) => ({
        findingId: d.findingId,
        raisedByRole: d.raisedByRole,
        reason: d.reason,
        status: d.status,
        resolutionNote: d.resolutionNote,
      })),
      manifestSha256: params.manifestSha256,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to generate PDF report.');
  return data;
}

// ------------------------------------------------------------------
// Security Deposit Ledger APIs (Demo Sandbox)
// ------------------------------------------------------------------
export async function createDemoDepositDemand(params: {
  propertyId: string;
  leaseReference: string;
  currency: SupportedCurrency;
  monthlyRent: number;
  demandedAmount: number;
  custodyType: DepositCustodyType;
  dueDate?: string;
  tenantName?: string;
  notes?: string;
}): Promise<SecurityDepositLedger> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/demo/deposits', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to issue deposit demand.');
  return data;
}

export async function recordDemoDepositPayment(
  depositId: string,
  params: { paidAmount: number; paymentMethod: string; paymentReference: string },
): Promise<SecurityDepositLedger> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/demo/deposits/${encodeURIComponent(depositId)}/pay`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to record deposit payment.');
  return data;
}

export async function verifyDemoDepositPayment(depositId: string): Promise<SecurityDepositLedger> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/demo/deposits/${encodeURIComponent(depositId)}/verify-payment`, {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to verify deposit receipt.');
  return data;
}

export async function addDemoDepositDeduction(
  depositId: string,
  params: {
    description: string;
    category: DepositDeductionCategory;
    amount: number;
    linkedFindingId?: string;
    evidenceNote?: string;
  },
): Promise<SecurityDepositLedger> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/demo/deposits/${encodeURIComponent(depositId)}/deductions`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to add deduction line item.');
  return data;
}

export async function reviewDemoDepositDeduction(
  depositId: string,
  deductionId: string,
  params: { status: 'accepted' | 'disputed' | 'waived'; note?: string },
): Promise<SecurityDepositLedger> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/demo/deposits/${encodeURIComponent(depositId)}/deductions/${encodeURIComponent(deductionId)}/review`,
    {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to review deduction.');
  return data;
}

export async function recordDemoDepositRefund(
  depositId: string,
  params: { returnedAmount: number; refundMethod: string; refundReference: string; notes?: string },
): Promise<SecurityDepositLedger> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/demo/deposits/${encodeURIComponent(depositId)}/refund`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to record deposit refund.');
  return data;
}

export async function acknowledgeDemoDepositRefund(depositId: string): Promise<SecurityDepositLedger> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/demo/deposits/${encodeURIComponent(depositId)}/acknowledge-refund`, {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to acknowledge deposit refund.');
  return data;
}

// ------------------------------------------------------------------
// Wedge B: Embedded Verification Annexure API & WhatsApp Links
// ------------------------------------------------------------------
export async function createAnnexureLink(params: {
  propertyId: string;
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
}): Promise<AnnexureLink> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/annexures/create', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to create verification annexure link.');
  return data;
}

export async function revokeAnnexureLink(annexureId: string): Promise<AnnexureLink> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/v1/annexures/${encodeURIComponent(annexureId)}/revoke`, {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to revoke annexure link.');
  return data;
}

export async function fetchPublicAnnexure(token: string): Promise<PublicAnnexurePayload> {
  const res = await fetch(`/api/v1/annexures/verify/${encodeURIComponent(token)}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to verify annexure link.');
  return data;
}

export async function acknowledgePublicAnnexure(
  token: string,
  params: { name: string; role: 'tenant' | 'landlord' | 'partner'; note?: string },
): Promise<PublicAnnexurePayload> {
  const res = await fetch(`/api/v1/annexures/${encodeURIComponent(token)}/acknowledge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to record acknowledgement.');
  return data;
}

export async function fetchWebhookPreview(
  event:
    | 'deposit.demanded'
    | 'deposit.paid'
    | 'annexure.acknowledged'
    | 'inspection.finalized'
    | 'deposit.settled',
  depositId?: string,
): Promise<{ headers: Record<string, string>; body: Record<string, unknown> }> {
  const headers = await getAuthHeaders();
  const q = new URLSearchParams({ event });
  if (depositId) q.set('depositId', depositId);
  const res = await fetch(`/api/v1/webhooks/preview?${q.toString()}`, { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to load webhook preview.');
  return data;
}

// ------------------------------------------------------------------
// Wedge D: Home Insurance Pre-Policy & FNOL Claim Verification APIs
// ------------------------------------------------------------------
export async function fetchInsuranceClaims(): Promise<InsuranceClaimCase[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/insurance/claims', { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to load insurance claims.');
  return data;
}

export async function createInsuranceClaim(params: {
  propertyId: string;
  policyNumber: string;
  insurerName: string;
  policyholderName?: string;
  perilType: InsurancePerilType;
  currency: SupportedCurrency;
  coverageLimit: number;
  deductibleAmount: number;
  claimedAmount: number;
  incidentDate?: string;
  roomId?: string;
  roomLabel?: string;
  prePolicyBaselineImageId?: string;
  fnolImageId?: string;
  notes?: string;
}): Promise<InsuranceClaimCase> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/insurance/claims', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to create insurance claim.');
  return data;
}

export async function reverifyInsuranceClaim(
  claimId: string,
  params?: { baselineImageId?: string; fnolImageId?: string },
): Promise<InsuranceClaimCase> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/v1/insurance/claims/${encodeURIComponent(claimId)}/verify`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params || {}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Forensic verification failed.');
  return data;
}

export async function uploadClaimFnolPhoto(
  claimId: string,
  file: File,
  captureMethod: CaptureMethod,
): Promise<{ claim: InsuranceClaimCase; image: InspectionImage }> {
  const headers = await getAuthHeaders();
  const form = new FormData();
  form.append('file', file);
  form.append('captureMethod', captureMethod);
  const res = await fetch(`/api/v1/insurance/claims/${encodeURIComponent(claimId)}/upload-fnol`, {
    method: 'POST',
    headers,
    body: form,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to upload FNOL photograph.');
  return data;
}

export async function recordInsuranceClaimDecision(
  claimId: string,
  params: {
    decision: InsuranceAdjusterDecisionType;
    approvedPayout: number;
    rationale: string;
  },
): Promise<InsuranceClaimCase> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/v1/insurance/claims/${encodeURIComponent(claimId)}/decision`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to record adjuster decision.');
  return data;
}

export async function generateInsuranceClaimPdf(claimId: string): Promise<{
  reportId: string;
  filename: string;
  pdfSha256: string;
  downloadUrl: string;
  expiresAt: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/v1/insurance/claims/${encodeURIComponent(claimId)}/report`, {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to generate carrier verification dossier.');
  return data;
}

export async function fetchInsuranceWebhookPreview(
  event: 'claim.siu_hold' | 'claim.fast_track' | 'claim.decided',
  claimId?: string,
): Promise<{ headers: Record<string, string>; body: Record<string, unknown> }> {
  const headers = await getAuthHeaders();
  const q = new URLSearchParams({ event });
  if (claimId) q.set('claimId', claimId);
  const res = await fetch(`/api/v1/insurance/webhook-preview?${q.toString()}`, { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to load carrier webhook preview.');
  return data;
}

// ------------------------------------------------------------------
// Rent Payments, Owner-to-Tenant Money Returns & UPI/Bank Payout Accounts
// ------------------------------------------------------------------
export async function saveDemoPayoutAccount(params: {
  propertyId: string;
  accountHolderName: string;
  upiId?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  ibanNumber?: string;
  swiftBic?: string;
  routingNumber?: string;
  countryCode?: string;
  currency?: SupportedCurrency;
  accountType?: BankAccountType;
  preferredMethod: PayoutPreferredRail;
}): Promise<PayoutAccount> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/payout-accounts', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to save global payout details.');
  return data;
}

export async function createDemoRentTransaction(params: {
  propertyId: string;
  direction: RentTransactionDirection;
  category: RentTransactionCategory;
  billingPeriod: string;
  currency: SupportedCurrency;
  amountDue: number;
  lateFee?: number;
  dueDate?: string;
  paymentMethod?: RentPaymentRail;
  utrReference?: string;
  notes?: string;
}): Promise<RentTransaction> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/rent/transactions', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to create rent or return record.');
  return data;
}

export async function payDemoRentTransaction(
  txId: string,
  params: {
    amountPaid: number;
    paymentMethod: RentPaymentRail;
    utrReference: string;
    notes?: string;
  },
): Promise<RentTransaction> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/v1/rent/transactions/${encodeURIComponent(txId)}/pay`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to record rent payment.');
  return data;
}

export async function verifyDemoRentTransaction(txId: string): Promise<RentTransaction> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/v1/rent/transactions/${encodeURIComponent(txId)}/verify`, {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to confirm rent transaction.');
  return data;
}

// ------------------------------------------------------------------
// PCI-Safe Payment Gateway APIs (UPI QR, Credit Card, Debit Card)
// ------------------------------------------------------------------
export interface GatewayQrIntentResponse {
  gatewaySessionId: string;
  signature: string;
  upiId: string;
  payeeName: string;
  amount: number;
  currency: SupportedCurrency;
  upiUri: string;
  qrDataUrl: string;
  expiresAt: string;
}

export interface GatewayCheckoutResponse {
  captured: boolean;
  targetType: 'rent' | 'deposit';
  gatewaySessionId: string;
  gatewayRef: string;
  paymentMethod: 'upi_qr' | 'credit_card' | 'debit_card';
  methodLabel: string;
  cardBrand?: string;
  cardLast4?: string;
  receiptHash: string;
  settledAt: string;
  rentTransaction?: RentTransaction;
  deposit?: SecurityDepositLedger;
}

export interface StripeStatusResponse {
  configured: boolean;
  mode: 'live' | 'test' | 'unconfigured';
  keySource?: 'STRIPE_SECRET_KEY' | 'CFO_KEY' | 'none';
  webhookSigningConfigured: boolean;
  supportedCurrencies: SupportedCurrency[];
  publishableKeyHint: string | null;
}

export interface StripeCheckoutSessionResponse {
  sessionId: string;
  url: string;
  mode: 'live' | 'test';
  currency: SupportedCurrency;
  amount: number;
}

export interface StripeVerifySessionResponse {
  paid: boolean;
  sessionId: string;
  paymentIntentId: string | null;
  status: string;
  paymentStatus: string;
  amount: number;
  currency: SupportedCurrency;
  targetType: 'rent' | 'deposit';
  targetId: string;
  propertyId: string;
  receiptHash: string;
  settledAt: string;
  rentTransaction?: RentTransaction;
  deposit?: SecurityDepositLedger;
}

export async function fetchStripeStatus(): Promise<StripeStatusResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/payments/stripe/status', { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to check Stripe payment configuration.');
  return data;
}

export async function createStripeCheckoutSession(params: {
  targetType: 'rent' | 'deposit';
  targetId: string;
  propertyId: string;
  amount: number;
  currency: SupportedCurrency;
  title: string;
  subtitle?: string;
  customerEmail?: string;
}): Promise<StripeCheckoutSessionResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/payments/stripe/checkout-session', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || 'Unable to start Stripe Checkout.') as Error & {
      requiresStripeKey?: boolean;
    };
    err.requiresStripeKey = Boolean(data.requiresStripeKey);
    throw err;
  }
  return data;
}

export async function verifyStripeCheckoutSessionApi(
  sessionId: string,
): Promise<StripeVerifySessionResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/v1/payments/stripe/verify-session/${encodeURIComponent(sessionId)}`, {
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to verify Stripe payment session.');
  return data;
}

export async function createGatewayQrIntent(params: {
  targetType: 'rent' | 'deposit';
  targetId: string;
  propertyId: string;
  amount: number;
  currency: SupportedCurrency;
  payeeName?: string;
  upiId?: string;
  note?: string;
}): Promise<GatewayQrIntentResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/payments/gateway/qr-intent', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to generate UPI QR payment code.');
  return data;
}

export async function executePaymentGatewayCheckout(params: {
  targetType: 'rent' | 'deposit';
  targetId: string;
  propertyId: string;
  amount: number;
  currency: SupportedCurrency;
  method: 'upi_qr' | 'credit_card' | 'debit_card';
  gatewaySessionId?: string;
  upiReference?: string;
  cardholderName?: string;
  cardNumber?: string;
  expiryMonth?: number;
  expiryYear?: number;
  cvv?: string;
  otpCode?: string;
  notes?: string;
}): Promise<GatewayCheckoutResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/payments/gateway/checkout', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Payment gateway authorization failed.');
  return data;
}

// ------------------------------------------------------------------
// Multilingual AI Customer Support Agent, Profile & 5-Star Feedback
// ------------------------------------------------------------------
export async function sendSupportAgentMessage(params: {
  message: string;
  selectedCategory?: SupportCategoryId;
  history?: Array<{ sender: 'user' | 'agent'; text: string }>;
  userContext?: {
    name?: string;
    role?: string;
    isDemo?: boolean;
    activePage?: string;
    preferredLanguage?: string;
  };
}): Promise<SupportAgentReply> {
  const res = await fetch('/api/v1/support/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to reach ProofSnap Customer Support right now.');
  }
  return data;
}

export async function updateDemoUserProfile(params: {
  displayName: string;
  organization?: string;
  phone?: string;
  city?: string;
  country?: string;
  timezone?: string;
  preferredLanguage?: string;
  supportChannelPreference?: SupportPreferredChannel;
}): Promise<{ profile: UserProfile }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/profile', {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to save profile details.');
  return data;
}

export async function createSupportCaseApi(params: {
  userName: string;
  userEmail: string;
  contactNumber: string;
  preferredChannel: SupportPreferredChannel;
  category: SupportCategoryId;
  detectedLanguage: string;
  subject: string;
  description: string;
  aiSummary?: string;
}): Promise<SupportCase> {
  let headers: Record<string, string> = {};
  try {
    headers = await getAuthHeaders();
  } catch {
    headers = {};
  }
  const res = await fetch('/api/v1/support/cases', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to register support case.');
  return data;
}

export async function submitSupportFeedbackApi(params: {
  rating: 1 | 2 | 3 | 4 | 5;
  improvementNote: string;
  category?: SupportCategoryId;
  caseNumber?: string;
  userName?: string;
  userEmail?: string;
}): Promise<SupportFeedback> {
  let headers: Record<string, string> = {};
  try {
    headers = await getAuthHeaders();
  } catch {
    headers = {};
  }
  const res = await fetch('/api/v1/support/feedback', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to submit support feedback.');
  return data;
}

export interface CfoAskApiResponse {
  answer: string;
  citedAgents: string[];
  modelUsed: string;
  latencyMs: number;
  stripeConnected: boolean;
  stripeMode: 'live' | 'test' | 'unconfigured';
}

export async function fetchAgenticCfoBriefing(): Promise<AgenticCfoBriefing> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/cfo/briefing', { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to load Agentic CFO briefing.');
  return data;
}

export async function runAgenticCfoSweep(): Promise<AgenticCfoBriefing> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/cfo/run-agents', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to run Agentic CFO sub-agents.');
  return data;
}

export async function askAgenticCfo(question: string): Promise<CfoAskApiResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/cfo/ask', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Agentic CFO advisor could not answer right now.');
  return data;
}

// ------------------------------------------------------------------
// ProofSnap v3.0 — 12-Agent Swarm & Chief Rating-Evolution APIs
// ------------------------------------------------------------------
export async function fetchSwarmOverview(): Promise<SwarmOverviewResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/swarm/overview', { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to load Agent Swarm overview.');
  return data;
}

export async function submitScenarioRatingApi(params: {
  scenario: ProductScenarioId;
  rating: 1 | 2 | 3 | 4 | 5;
  frictionNote: string;
}): Promise<{ entry: ScenarioRatingEntry; overview: SwarmOverviewResponse }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/swarm/rate-scenario', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to submit scenario rating.');
  return data;
}

export async function dispatchSwarmApi(params: {
  scenario: ProductScenarioId;
  fullSwarm?: boolean;
}): Promise<{ dispatch: SwarmDispatchResult; overview: SwarmOverviewResponse }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/swarm/dispatch', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to dispatch Agent Swarm.');
  return data;
}

export async function runChiefEvolutionApi(params?: {
  targetScenario?: ProductScenarioId;
}): Promise<{ proposal: ChiefUpgradeProposal; overview: SwarmOverviewResponse }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/swarm/chief-evolve', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params || {}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Chief evolution cycle failed.');
  return data;
}

export async function applyChiefUpgradeApi(
  upgradeId: string,
): Promise<{ applied: ChiefUpgradeProposal; overview: SwarmOverviewResponse }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/swarm/apply-upgrade', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ upgradeId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to apply Chief upgrade.');
  return data;
}

export async function updateChiefCampaignApi(params: {
  enabled?: boolean;
  endAt?: string;
  cadenceMinutes?: number;
  autoApplyUpgrades?: boolean;
}): Promise<{ campaign: ChiefUpgradeCampaign; overview: SwarmOverviewResponse }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/swarm/campaign', {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to update Chief upgrade campaign.');
  return data;
}

export async function triggerChiefCampaignTickApi(): Promise<{
  ran: boolean;
  reason: string;
  proposal?: ChiefUpgradeProposal;
  overview: SwarmOverviewResponse;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/swarm/campaign/tick', {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to run Chief campaign cycle.');
  return data;
}

export async function runChiefRoundtableTurnApi(params?: {
  userPrompt?: string;
  targetScenario?: ProductScenarioId;
  autoApply?: boolean;
}): Promise<{ turn: RoundtableTurn; overview: SwarmOverviewResponse }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/swarm/roundtable/turn', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params || {}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to run Chief × PM × User roundtable turn.');
  return data;
}

export async function verifyPropertyAsAdminApi(
  propertyId: string,
  params: {
    verificationStatus: PropertyVerificationStatus;
    verificationNote?: string;
    verificationChecklist?: PropertyVerificationChecklist;
    name?: string;
    address?: string;
    unitNumber?: string;
    propertyType?: PropertyType;
    country?: string;
    timezone?: string;
  },
): Promise<{
  property: Property;
  auditLog: AuditLog;
  auditVerification: AuditChainVerification;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/v1/admin/properties/${encodeURIComponent(propertyId)}/verify`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to update property verification.');
  return data;
}

export async function updateAdminSupportCaseStatusApi(
  caseId: string,
  params: {
    status: SupportCaseStatus;
    adminResolutionNote?: string;
  },
): Promise<{
  supportCase: SupportCase;
  auditLog: AuditLog;
  auditVerification: AuditChainVerification;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/v1/admin/support-cases/${encodeURIComponent(caseId)}/status`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to update support case status.');
  return data;
}

export type {
  AgentRun,
  AgenticCfoBriefing,
  CashflowProjectionBucket,
  CfoSubAgentReport,
  ChiefUpgradeCampaign,
  ChiefUpgradeProposal,
  CurrencyExposureRow,
  RoundtableTurn,
  StripeProductRecommendation,
  SwarmDispatchResult,
  SwarmOverviewResponse,
};




