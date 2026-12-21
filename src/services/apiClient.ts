import { auth } from './firebase';
import type {
  AgentRun,
  Comment,
  Dispute,
  Inspection,
  InspectionImage,
  Property,
  Room,
  VisualFinding,
} from '../types/domain';
import type { OrchestrationResponse } from '../../server/orchestration/types';

async function getAuthHeaders(): Promise<Record<string, string>> {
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
  serverTime: string;
}

export async function fetchServerHealth(): Promise<ServerHealthStatus> {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error('Unable to reach ProofSnap backend.');
  return res.json();
}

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
  clientCapturedAt?: string;
  serverUploadedAt: string;
  qualityStatus: 'pass' | 'warn' | 'retake_required';
  qualityScore: number;
  blurVariance: number;
  brightnessMean: number;
  qualityNotes: string;
  isDuplicate: boolean;
}

export async function uploadInspectionPhoto(params: {
  file: File;
  propertyId: string;
  inspectionId: string;
  roomId: string;
  surfaceTag: string;
  viewpointLabel: string;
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
