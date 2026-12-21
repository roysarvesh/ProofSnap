export type UserRole = 'landlord' | 'tenant' | 'property_manager' | 'admin';

export type PropertyType = 'apartment' | 'house' | 'condo' | 'townhouse' | 'commercial';

export type RoomType =
  | 'living_room'
  | 'kitchen'
  | 'bedroom'
  | 'bathroom'
  | 'hallway'
  | 'balcony'
  | 'exterior'
  | 'utility';

export type InspectionType = 'move_in' | 'periodic' | 'maintenance' | 'move_out';

export type InspectionStatus =
  | 'draft'
  | 'in_progress'
  | 'analyzing'
  | 'pending_review'
  | 'disputed'
  | 'finalized';

export type ConditionClassification =
  | 'NEW_DAMAGE'
  | 'EXISTING_DAMAGE'
  | 'NORMAL_WEAR'
  | 'CLEANLINESS_ISSUE'
  | 'MISSING_ITEM'
  | 'FIXTURE_CHANGE'
  | 'NO_SIGNIFICANT_CHANGE'
  | 'UNCERTAIN';

export type BoardStatus = 'Todo' | 'Working' | 'Blocked' | 'Ready for Review' | 'Done';

export type AgentSeatId =
  | 'inspection_coordinator'
  | 'capture_quality'
  | 'visual_analysis'
  | 'condition_classification'
  | 'evidence_auditor'
  | 'report_verification';

export interface DiffRegion {
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
  intensity: number; // 0..1
  label?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  organization?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Property {
  id: string;
  ownerId: string;
  name: string;
  address: string;
  unitNumber?: string;
  propertyType: PropertyType;
  coverImageUrl?: string;
  managerIds: string[];
  tenantIds: string[];
  tenantEmails: string[];
  participantIds: string[];
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Room {
  id: string;
  propertyId: string;
  ownerId: string;
  participantIds: string[];
  name: string;
  roomType: RoomType;
  description?: string;
  fixtures: string[];
  checklistItems: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Inspection {
  id: string;
  propertyId: string;
  ownerId: string;
  createdBy: string;
  participantIds: string[];
  type: InspectionType;
  title: string;
  baselineInspectionId?: string;
  status: InspectionStatus;
  version: number;
  landlordSignedBy?: string;
  landlordSignedAt?: string;
  tenantSignedBy?: string;
  tenantSignedAt?: string;
  verifiedEventAt?: string;
  summary?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InspectionImage {
  id: string;
  propertyId: string;
  inspectionId: string;
  roomId: string;
  ownerId: string;
  uploadedBy: string;
  participantIds: string[];
  surfaceTag: string;
  viewpointLabel: string;
  fileUrl: string;
  storageKey: string;
  sha256: string;
  dHash?: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  fileSizeBytes: number;
  width: number;
  height: number;
  clientCapturedAt?: string;
  serverUploadedAt: string;
  qualityStatus: 'pass' | 'warn' | 'retake_required';
  qualityScore: number;
  blurVariance?: number;
  brightnessMean?: number;
  qualityNotes?: string;
  isDuplicate: boolean;
  createdAt?: unknown;
}

export interface VisualFinding {
  id: string;
  propertyId: string;
  inspectionId: string;
  roomId: string;
  ownerId: string;
  participantIds: string[];
  baselineImageId?: string;
  currentImageId: string;
  heatmapUrl?: string;
  classification: ConditionClassification;
  surface: string;
  observation: string;
  uncertaintyNote?: string;
  confidence: number;
  ssimScore: number;
  alignmentStatus: 'aligned' | 'shifted' | 'unalignable';
  regions?: DiffRegion[];
  auditStatus: 'pass' | 'flagged' | 'fail';
  auditNotes?: string;
  reviewStatus: 'pending' | 'accepted' | 'disputed' | 'resolved';
  reviewedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EvidenceRecord {
  id: string;
  propertyId: string;
  inspectionId: string;
  ownerId: string;
  sealedBy: string;
  participantIds: string[];
  manifestSha256: string;
  imageCount: number;
  findingCount: number;
  version: number;
  createdAt?: unknown;
}

export interface AgentSeatSnapshot {
  status: BoardStatus | 'Failed';
  task: string;
  durationMs: number;
  retries: number;
  summary: string;
  errorDetail?: string;
}

export interface AgentRun {
  id: string;
  propertyId: string;
  inspectionId: string;
  ownerId: string;
  triggeredBy: string;
  participantIds: string[];
  boardStatus: BoardStatus;
  modelUsed: string;
  totalDurationMs: number;
  geminiCallsCount: number;
  retryCount: number;
  seatStatuses?: Record<string, AgentSeatSnapshot>;
  summary?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgentEvent {
  id: string;
  runId: string;
  propertyId: string;
  inspectionId: string;
  ownerId: string;
  actorUid: string;
  participantIds: string[];
  seat: AgentSeatId;
  task: string;
  status: BoardStatus | 'Failed';
  durationMs: number;
  retries: number;
  outputSummary: string;
  errorDetail?: string;
  handoffTo?: string;
  nextGate?: string;
  createdAt?: unknown;
}

export interface Comment {
  id: string;
  propertyId: string;
  inspectionId: string;
  findingId?: string;
  ownerId: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  participantIds: string[];
  body: string;
  createdAt?: unknown;
}

export interface Dispute {
  id: string;
  propertyId: string;
  inspectionId: string;
  findingId: string;
  ownerId: string;
  raisedBy: string;
  raisedByRole: UserRole;
  participantIds: string[];
  reason: string;
  status: 'open' | 'under_review' | 'resolved';
  resolutionNote?: string;
  resolvedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InspectionReport {
  id: string;
  propertyId: string;
  inspectionId: string;
  ownerId: string;
  generatedBy: string;
  participantIds: string[];
  title: string;
  verificationStatus: 'verified' | 'flagged';
  pdfSha256: string;
  downloadUrl: string;
  shareExpiresAt?: string;
  unresolvedCount: number;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  propertyId: string;
  inspectionId?: string;
  ownerId: string;
  actorUid: string;
  participantIds: string[];
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: unknown;
}

export const ROOM_CHECKLIST_TEMPLATES: Record<RoomType, string[]> = {
  living_room: ['Walls', 'Ceiling', 'Flooring', 'Windows', 'Doors', 'Electrical fixtures'],
  kitchen: ['Countertops', 'Sink & Faucet', 'Cabinets', 'Backsplash', 'Ceiling', 'Appliances', 'Flooring'],
  bedroom: ['Walls', 'Ceiling', 'Flooring / Carpet', 'Windows & Blinds', 'Closet Doors', 'Lighting'],
  bathroom: ['Tiles & Grout', 'Vanity & Sink', 'Toilet', 'Tub / Shower', 'Mirror & Exhaust', 'Ceiling'],
  hallway: ['Walls', 'Baseboards', 'Flooring', 'Doors', 'Lighting'],
  balcony: ['Railing', 'Deck / Floor', 'Sliding Door', 'Exterior Wall'],
  exterior: ['Entry Door', 'Facade', 'Walkway', 'Exterior Lighting'],
  utility: ['Washer / Dryer Area', 'Water Heater', 'Plumbing Lines', 'Flooring'],
};

export const CLASSIFICATION_META: Record<
  ConditionClassification,
  { label: string; tone: 'crimson' | 'amber' | 'emerald' | 'slate'; description: string }
> = {
  NEW_DAMAGE: {
    label: 'New Damage',
    tone: 'crimson',
    description: 'Observable structural or surface damage not present in the baseline record.',
  },
  EXISTING_DAMAGE: {
    label: 'Existing Damage',
    tone: 'slate',
    description: 'Damage already documented in the earlier baseline photograph.',
  },
  NORMAL_WEAR: {
    label: 'Normal Wear',
    tone: 'amber',
    description: 'Expected minor surface aging consistent with ordinary residential occupancy.',
  },
  CLEANLINESS_ISSUE: {
    label: 'Cleanliness Issue',
    tone: 'amber',
    description: 'Surface residue, dust, or staining potentially removable through cleaning.',
  },
  MISSING_ITEM: {
    label: 'Missing Item',
    tone: 'crimson',
    description: 'Registered fixture or inventory item absent from the current photograph.',
  },
  FIXTURE_CHANGE: {
    label: 'Fixture Change',
    tone: 'amber',
    description: 'Visible replacement, alteration, or modification to a fixture or fitting.',
  },
  NO_SIGNIFICANT_CHANGE: {
    label: 'No Significant Change',
    tone: 'emerald',
    description: 'Surface and fixtures match the baseline condition within lighting variance.',
  },
  UNCERTAIN: {
    label: 'Uncertain — Human Review',
    tone: 'slate',
    description: 'Alignment, lighting, occlusion, or image clarity prevents a confident conclusion.',
  },
};
