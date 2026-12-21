import { auth } from './firebase';
import type {
  AgentRun,
  AuditChainVerification,
  AuditLog,
  CaptureMethod,
  Comment,
  DemoAccountInfo,
  DiffRegion,
  Dispute,
  ImageTrustAssessment,
  Inspection,
  InspectionImage,
  InspectionReport,
  Property,
  Room,
  VisualFinding,
} from '../types/domain';
import type { OrchestrationResponse } from '../../server/orchestration/types';
import type { WorkspaceData } from './firestoreService';

// Demo session bearer token held strictly in JS memory (never persisted in localStorage/sessionStorage)
let inMemoryDemoToken: string | null = null;

export function setInMemoryDemoToken(token: string | null): void {
  inMemoryDemoToken = token;
}

export function getInMemoryDemoToken(): string | null {
  return inMemoryDemoToken;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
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
  setInMemoryDemoToken(data.token);
  return data;
}

export async function fetchDemoWorkspace(): Promise<
  WorkspaceData & { auditVerification: AuditChainVerification }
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

export type { AgentRun };
