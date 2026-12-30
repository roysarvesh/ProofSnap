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

export interface CvSubAgentTrace {
  id:
    | 'geometry_alignment'
    | 'photometric_norm'
    | 'structural_ssim_diff'
    | 'region_clusterer'
    | 'forensic_integrity_gate'
    | 'policy_wear_classifier';
  name: string;
  status: 'pass' | 'warn' | 'flag';
  durationMs: number;
  metric: string;
  detail: string;
}

export type SupportedCurrency =
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'INR'
  | 'AED'
  | 'SGD'
  | 'AUD'
  | 'CAD';

export const SUPPORTED_CURRENCIES: Array<{
  code: SupportedCurrency;
  symbol: string;
  label: string;
  region: string;
  locale: string;
}> = [
  { code: 'USD', symbol: '$', label: 'USD — US Dollar', region: 'United States / Global', locale: 'en-US' },
  { code: 'EUR', symbol: '€', label: 'EUR — Euro', region: 'European Union (SEPA)', locale: 'de-DE' },
  { code: 'GBP', symbol: '£', label: 'GBP — British Pound', region: 'United Kingdom', locale: 'en-GB' },
  { code: 'INR', symbol: '₹', label: 'INR — Indian Rupee', region: 'India (UPI / IMPS)', locale: 'en-IN' },
  { code: 'AED', symbol: 'AED ', label: 'AED — UAE Dirham', region: 'United Arab Emirates', locale: 'en-AE' },
  { code: 'SGD', symbol: 'S$', label: 'SGD — Singapore Dollar', region: 'Singapore', locale: 'en-SG' },
  { code: 'AUD', symbol: 'A$', label: 'AUD — Australian Dollar', region: 'Australia', locale: 'en-AU' },
  { code: 'CAD', symbol: 'C$', label: 'CAD — Canadian Dollar', region: 'Canada', locale: 'en-CA' },
];

export const GLOBAL_TIMEZONES: Array<{ id: string; label: string }> = [
  { id: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { id: 'America/New_York', label: 'New York / Toronto (EST/EDT)' },
  { id: 'America/Los_Angeles', label: 'San Francisco / Los Angeles (PST/PDT)' },
  { id: 'Europe/London', label: 'London / Dublin (GMT/BST)' },
  { id: 'Europe/Berlin', label: 'Berlin / Paris / Amsterdam (CET/CEST)' },
  { id: 'Asia/Dubai', label: 'Dubai / Abu Dhabi (GST)' },
  { id: 'Asia/Kolkata', label: 'Mumbai / Bengaluru / Delhi (IST)' },
  { id: 'Asia/Singapore', label: 'Singapore / Hong Kong (SGT)' },
  { id: 'Asia/Tokyo', label: 'Tokyo / Seoul (JST)' },
  { id: 'Australia/Sydney', label: 'Sydney / Melbourne (AEST/AEDT)' },
];

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  organization?: string;
  phone?: string;
  city?: string;
  country?: string;
  timezone?: string;
  preferredLanguage?: string;
  supportChannelPreference?: 'email' | 'phone' | 'both';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TrustCategory =
  | 'VERIFIED_PROVENANCE'
  | 'INDICATORS_DETECTED'
  | 'NO_KNOWN_INDICATORS'
  | 'INSUFFICIENT_INFORMATION'
  | 'MANUAL_REVIEW_REQUIRED';

export type CaptureMethod = 'in_app_camera' | 'imported_photo';

export interface ExifMetadataSummary {
  originalFilename?: string;
  fileFormat: string;
  width: number;
  height: number;
  cameraMake?: string;
  cameraModel?: string;
  exifCaptureDate?: string;
  exifModifyDate?: string;
  software?: string;
  orientation?: number;
  gpsStatus: 'not_present' | 'redacted_no_consent' | 'present_with_consent';
  gpsCoordinates?: { lat: number; lng: number };
  exifPresent: boolean;
}

export interface TimestampProvenance {
  claimedCaptureTime?: string;
  deviceProvidedTime?: string;
  serverUploadTime: string;
  verifiedProvenanceTime?: string;
  conflictWarning?: string;
}

export interface ImageTrustAssessment {
  category: TrustCategory;
  summary: string;
  supportingEvidence: string[];
  limitations: string[];
  aiGenerationIndicators: {
    c2paPresent: boolean;
    c2paVerified: boolean;
    c2paClaimGenerator?: string;
    generatorMetadataSignatures: string[];
    watermarkIndicators: string[];
    syntheticVisualCues: string[];
    aiSynthesisScore?: number;
    mlFeatureSignals?: {
      highFreqEnergyRatio: number;
      flatPatchNoiseFloor: number;
      chromaCorrelation: number;
      generativeDimensionPrior: boolean;
    };
  };
  manipulationIndicators: {
    elaAnomalyScore: number;
    copyMoveBlocksDetected: number;
    noiseInconsistencyRatio: number;
    editingSoftwareDetected?: string;
    metadataConflictDetected: boolean;
    notes: string[];
  };
  metadata: ExifMetadataSummary;
  timestamps: TimestampProvenance;
  integrity: {
    sha256: string;
    fileSizeBytes: number;
    serverUploadedAt: string;
    storageObjectId: string;
  };
  reviewStatus: 'pending' | 'reviewed' | 'manual_review_requested';
  analyzedAt: string;
}

export const TRUST_CATEGORY_META: Record<
  TrustCategory,
  {
    label: string;
    plainTitle: string;
    plainSummary: string;
    tone: 'emerald' | 'amber' | 'crimson' | 'slate';
    description: string;
  }
> = {
  VERIFIED_PROVENANCE: {
    label: 'Verified Provenance',
    plainTitle: 'Authentic Original Capture',
    plainSummary:
      'Original camera signature verified — no signs of post-capture tampering or synthetic generation.',
    tone: 'emerald',
    description: 'A supported provenance credential (e.g., C2PA Content Credentials) was detected and structurally validated.',
  },
  INDICATORS_DETECTED: {
    label: 'Indicators Detected',
    plainTitle: 'Possible Edit Detected — Manual Check Needed',
    plainSummary:
      'This photo shows signs of editing software or altered pixel structure. Review the original file before relying on it.',
    tone: 'amber',
    description: 'Metadata, credentials, or pixel forensic indicators suggest possible synthetic generation or post-capture editing.',
  },
  NO_KNOWN_INDICATORS: {
    label: 'No Known Indicators',
    plainTitle: 'Clean Photo — No Edits Detected',
    plainSummary:
      'No editing or AI-generation cues were found. Standard camera capture with sealed upload timestamp.',
    tone: 'slate',
    description: 'No supported AI-generation or editing indicators were detected. Absence of indicators does not prove authenticity.',
  },
  INSUFFICIENT_INFORMATION: {
    label: 'Insufficient Information',
    plainTitle: 'Low Detail — Retake Recommended',
    plainSummary:
      'Heavy compression or missing camera data limits verification. Retaking inside the ProofSnap camera improves trust.',
    tone: 'slate',
    description: 'Low resolution, heavy compression, or missing signal prevents a reliable forensic assessment.',
  },
  MANUAL_REVIEW_REQUIRED: {
    label: 'Manual Review Required',
    plainTitle: 'High Risk — Human Verification Required',
    plainSummary:
      'Conflicting timestamps or strong editing cues were detected. Escalate for human inspection before settling funds.',
    tone: 'crimson',
    description: 'Conflicting metadata, strong editing cues, or suspicious evidence characteristics require human inspection.',
  },
};

export type PropertyVerificationStatus =
  | 'pending_review'
  | 'verified'
  | 'changes_requested'
  | 'suspended';

export interface PropertyVerificationChecklist {
  addressVerified: boolean;
  ownershipVerified: boolean;
  photosBaselineChecked: boolean;
  tenantRosterChecked: boolean;
}

export interface Property {
  id: string;
  ownerId: string;
  name: string;
  address: string;
  unitNumber?: string;
  country?: string;
  timezone?: string;
  defaultCurrency?: SupportedCurrency;
  propertyType: PropertyType;
  bhkLabel?: string;
  occupancyStatus?: 'Occupied' | 'Vacant' | 'Inspection Pending';
  landlordName?: string;
  tenantName?: string;
  nextInspectionDate?: string;
  coverImageUrl?: string;
  managerIds: string[];
  tenantIds: string[];
  tenantEmails: string[];
  participantIds: string[];
  verificationStatus?: PropertyVerificationStatus;
  verificationNote?: string;
  verifiedByUid?: string;
  verifiedByName?: string;
  verifiedAt?: string;
  verificationChecklist?: PropertyVerificationChecklist;
  isDemo: boolean;
  demoLabel?: string;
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
  scenarioLabel?: string;
  tenantId?: string;
  landlordId?: string;
  landlordSignedBy?: string;
  landlordSignedAt?: string;
  tenantSignedBy?: string;
  tenantSignedAt?: string;
  verifiedEventAt?: string;
  summary?: string;
  isDemo?: boolean;
  demoLabel?: string;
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
  uploadedByName?: string;
  uploadedByRole?: UserRole;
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
  captureMethod?: CaptureMethod;
  deviceInfo?: string;
  clientCapturedAt?: string;
  serverUploadedAt: string;
  qualityStatus: 'pass' | 'warn' | 'retake_required';
  qualityScore: number;
  blurVariance?: number;
  brightnessMean?: number;
  qualityNotes?: string;
  isDuplicate: boolean;
  trustAssessment?: ImageTrustAssessment;
  version?: number;
  parentImageId?: string;
  supersededByImageId?: string;
  replacementReason?: string;
  isDemo?: boolean;
  demoLabel?: string;
  expectedCondition?: string;
  expectedComparisonResult?: string;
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
  cvSubAgents?: CvSubAgentTrace[];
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
  raisedByName?: string;
  raisedByRole: UserRole;
  participantIds: string[];
  reason: string;
  status: 'open' | 'under_review' | 'resolved';
  manualReviewRequested?: boolean;
  manualReviewRequestedBy?: string;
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
  reportType?: string;
  verificationStatus: 'verified' | 'flagged';
  pdfSha256: string;
  downloadUrl: string;
  shareExpiresAt?: string;
  unresolvedCount: number;
  isDemo?: boolean;
  demoLabel?: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  propertyId: string;
  inspectionId?: string;
  evidenceId?: string;
  ownerId: string;
  actorUid: string;
  actorName?: string;
  actorRole?: UserRole;
  participantIds: string[];
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  previousEventId?: string;
  previousEventHash?: string;
  payloadHash?: string;
  eventHash?: string;
  createdAt?: unknown;
}

export interface DemoAccountInfo {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  label: string;
  organization: string;
  description: string;
}

export interface AuditChainVerification {
  valid: boolean;
  totalEvents: number;
  headHash: string;
  brokenAtEventId?: string;
  disclosure: string;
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

// ------------------------------------------------------------------
// Security Deposit Ledger & Move-Out Settlement Transparency
// ------------------------------------------------------------------
export type DepositStatus =
  | 'demand_issued'
  | 'payment_submitted'
  | 'held'
  | 'settlement_pending'
  | 'partially_returned'
  | 'returned';

export type DepositCustodyType =
  | 'landlord_direct'
  | 'escrow_locker'
  | 'surety_bond';

export type DepositDeductionCategory =
  | 'damage'
  | 'missing_item'
  | 'cleanliness'
  | 'utility_arrears'
  | 'normal_wear_excluded';

export type DepositDeductionStatus =
  | 'proposed'
  | 'accepted'
  | 'disputed'
  | 'waived';

export interface DepositDeductionItem {
  id: string;
  description: string;
  category: DepositDeductionCategory;
  amount: number;
  status: DepositDeductionStatus;
  linkedFindingId?: string;
  linkedEvidenceId?: string;
  evidenceNote?: string;
  proposedBy: string;
  proposedByRole: UserRole;
  proposedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  disputeNote?: string;
}

export interface SecurityDepositLedger {
  id: string;
  propertyId: string;
  ownerId: string;
  participantIds?: string[];
  landlordName: string;
  tenantId?: string;
  tenantName?: string;
  leaseReference: string;
  currency: SupportedCurrency;
  monthlyRent: number;
  demandedAmount: number;
  custodyType: DepositCustodyType;
  status: DepositStatus;
  demandedAt: string;
  dueDate?: string;
  // Payment made by tenant
  paidAmount: number;
  paymentMethod?: string;
  paymentReference?: string;
  paidAt?: string;
  paymentVerifiedByLandlord?: boolean;
  paymentVerifiedAt?: string;
  // Move-out settlement & return
  deductions: DepositDeductionItem[];
  returnedAmount: number;
  refundMethod?: string;
  refundReference?: string;
  returnedAt?: string;
  refundAcknowledgedByTenant?: boolean;
  refundAcknowledgedAt?: string;
  notes?: string;
  isDemo?: boolean;
  demoLabel?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const DEPOSIT_STATUS_META: Record<
  DepositStatus,
  { label: string; tone: 'emerald' | 'amber' | 'crimson' | 'slate' }
> = {
  demand_issued: { label: 'Demand Issued', tone: 'amber' },
  payment_submitted: { label: 'Payment Submitted', tone: 'amber' },
  held: { label: 'Paid & Held', tone: 'emerald' },
  settlement_pending: { label: 'Move-Out Settlement', tone: 'crimson' },
  partially_returned: { label: 'Partially Returned', tone: 'slate' },
  returned: { label: 'Returned in Full', tone: 'emerald' },
};

export const DEPOSIT_CUSTODY_META: Record<DepositCustodyType, string> = {
  landlord_direct: 'Landlord Held',
  escrow_locker: 'Escrow Locker',
  surety_bond: 'Zero-Deposit Surety Bond',
};

// ------------------------------------------------------------------
// Wedge B: Embedded Verification Annexure & WhatsApp Link Layer
// ------------------------------------------------------------------
export type AnnexureStatus = 'active' | 'acknowledged' | 'expired' | 'revoked';

export interface AnnexureAcknowledgement {
  name: string;
  role: 'tenant' | 'landlord' | 'partner';
  note?: string;
  acknowledgedAt: string;
  viaChannel: 'whatsapp_link' | 'partner_api' | 'workspace';
}

export interface AnnexureLink {
  id: string;
  token: string;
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
  channel: 'whatsapp' | 'sms' | 'email' | 'api_embed';
  status: AnnexureStatus;
  scope: 'full_annexure' | 'deposit_only' | 'move_in_only';
  expiresAt: string;
  createdBy: string;
  createdByName?: string;
  acknowledgements: AnnexureAcknowledgement[];
  portalPath: string;
  whatsappShareUrl: string;
  manifestSha256?: string;
  isDemo?: boolean;
  demoLabel?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicAnnexurePayload {
  annexure: Omit<AnnexureLink, 'token' | 'partnerWebhookUrl'> & {
    tokenPreview: string;
  };
  property: {
    id: string;
    name: string;
    address: string;
    unitNumber?: string;
    bhkLabel?: string;
    occupancyStatus?: string;
    landlordName?: string;
    tenantName?: string;
  };
  deposit?: SecurityDepositLedger;
  inspections: Array<{
    id: string;
    type: InspectionType;
    title: string;
    status: InspectionStatus;
    landlordSignedAt?: string;
    tenantSignedAt?: string;
    verifiedEventAt?: string;
    imageCount: number;
    findingCount: number;
  }>;
  findings: Array<{
    id: string;
    surface: string;
    classification: ConditionClassification;
    observation: string;
    reviewStatus: VisualFinding['reviewStatus'];
    ssimScore: number;
  }>;
  evidenceIntegrity: {
    totalPhotos: number;
    sampleHashes: string[];
    manifestSha256?: string;
    trustFlagsCount: number;
  };
  signatureValid: boolean;
  isExpired: boolean;
  disclosure: string;
}

export function computeDepositSummary(deposit: SecurityDepositLedger) {
  const approvedDeductions = deposit.deductions
    .filter(
      (d) =>
        d.category !== 'normal_wear_excluded' &&
        (d.status === 'accepted' || d.status === 'proposed'),
    )
    .reduce((sum, d) => sum + d.amount, 0);
  const acceptedDeductions = deposit.deductions
    .filter((d) => d.category !== 'normal_wear_excluded' && d.status === 'accepted')
    .reduce((sum, d) => sum + d.amount, 0);
  const disputedDeductions = deposit.deductions
    .filter((d) => d.category !== 'normal_wear_excluded' && d.status === 'disputed')
    .reduce((sum, d) => sum + d.amount, 0);
  const waivedOrWear = deposit.deductions
    .filter((d) => d.category === 'normal_wear_excluded' || d.status === 'waived')
    .reduce((sum, d) => sum + d.amount, 0);

  const balanceDueFromTenant = Math.max(0, deposit.demandedAmount - deposit.paidAmount);
  const projectedRefund = Math.max(0, deposit.paidAmount - approvedDeductions);
  const maxRefundIfDisputedWaived = Math.max(0, deposit.paidAmount - acceptedDeductions);
  const pendingRefundToTenant = Math.max(0, deposit.paidAmount - acceptedDeductions - deposit.returnedAmount);
  return {
    approvedDeductions,
    acceptedDeductions,
    disputedDeductions,
    waivedOrWear,
    balanceDueFromTenant,
    projectedRefund,
    maxRefundIfDisputedWaived,
    pendingRefundToTenant,
  };
}

// ------------------------------------------------------------------
// Wedge D: Home Insurance Pre-Policy & FNOL Claim Verification
// ------------------------------------------------------------------
export type InsuranceClaimStage =
  | 'pre_policy_baseline'
  | 'fnol_submitted'
  | 'forensics_verified'
  | 'adjuster_review'
  | 'siu_fraud_hold'
  | 'approved_for_payout'
  | 'rejected';

export type InsurancePerilType =
  | 'water_damage'
  | 'structural_crack'
  | 'glass_breakage'
  | 'fire_smoke'
  | 'flooring_damage'
  | 'theft_missing_assets';

export type InsuranceTriageRecommendation =
  | 'fast_track_eligible'
  | 'adjuster_review'
  | 'siu_fraud_hold';

export type InsuranceAdjusterDecisionType =
  | 'approved_for_payout'
  | 'escalated_siu'
  | 'needs_field_adjuster'
  | 'rejected_preexisting'
  | 'rejected_tampered';

export interface InsuranceVerificationSignals {
  c2paStatus: 'verified' | 'absent' | 'tampered' | 'synthetic_marker';
  captureIntegrity: 'controlled_in_app' | 'imported_external';
  trustScore: number;
  trustCategory: TrustCategory;
  ssimScore: number;
  alignmentStatus: 'aligned' | 'shifted' | 'unalignable';
  lightingDelta: number;
  changedRegionCount: number;
  preExistingDamageDetected: boolean;
  exifTimestampConflict: boolean;
  editingSoftwareDetected: string | null;
  copyMoveSuspected: boolean;
  triageRecommendation: InsuranceTriageRecommendation;
  fraudRiskScore: number;
  fraudPreventedEstimate: number;
  engineFindings: string[];
  verifiedAt: string;
}

export interface InsuranceAdjusterDecision {
  decision: InsuranceAdjusterDecisionType;
  approvedPayout: number;
  rationale: string;
  decidedBy: string;
  decidedByName: string;
  decidedAt: string;
}

export interface InsuranceClaimCase {
  id: string;
  propertyId: string;
  ownerId: string;
  participantIds: string[];
  policyNumber: string;
  insurerName: string;
  policyholderName: string;
  perilType: InsurancePerilType;
  claimStage: InsuranceClaimStage;
  currency: SupportedCurrency;
  coverageLimit: number;
  deductibleAmount: number;
  claimedAmount: number;
  recommendedPayout: number;
  incidentDate: string;
  reportedAt: string;
  roomId?: string;
  roomLabel?: string;
  prePolicyBaselineImageId?: string;
  prePolicyBaselineUrl?: string;
  prePolicyVerifiedAt?: string;
  fnolImageId?: string;
  fnolImageUrl?: string;
  fnolSubmittedAt?: string;
  heatmapUrl?: string;
  linkedInspectionId?: string;
  verificationSignals?: InsuranceVerificationSignals;
  adjusterDecision?: InsuranceAdjusterDecision;
  notes?: string;
  isDemo?: boolean;
  demoLabel?: string;
  createdAt: string;
  updatedAt: string;
}

export const INSURANCE_STAGE_META: Record<
  InsuranceClaimStage,
  { label: string; tone: 'emerald' | 'amber' | 'crimson' | 'slate' }
> = {
  pre_policy_baseline: { label: 'Pre-Policy Sealed', tone: 'slate' },
  fnol_submitted: { label: 'FNOL Submitted', tone: 'amber' },
  forensics_verified: { label: 'Forensics Verified', tone: 'emerald' },
  adjuster_review: { label: 'Adjuster Review', tone: 'amber' },
  siu_fraud_hold: { label: 'SIU Fraud Hold', tone: 'crimson' },
  approved_for_payout: { label: 'Approved for Payout', tone: 'emerald' },
  rejected: { label: 'Claim Rejected', tone: 'crimson' },
};

export const INSURANCE_PERIL_META: Record<InsurancePerilType, string> = {
  water_damage: 'Water & Pipe Leakage',
  structural_crack: 'Wall & Structural Crack',
  glass_breakage: 'Glazing & Window Breakage',
  fire_smoke: 'Fire & Smoke Damage',
  flooring_damage: 'Flooring & Moisture Buckling',
  theft_missing_assets: 'Missing Fixtures & Assets',
};

export const INSURANCE_TRIAGE_META: Record<
  InsuranceTriageRecommendation,
  { label: string; tone: 'emerald' | 'amber' | 'crimson' }
> = {
  fast_track_eligible: { label: 'Fast-Track Eligible', tone: 'emerald' },
  adjuster_review: { label: 'Adjuster Review', tone: 'amber' },
  siu_fraud_hold: { label: 'SIU Fraud Hold', tone: 'crimson' },
};

export function computeInsurancePortfolioStats(claims: InsuranceClaimCase[]) {
  const totalClaimed = claims.reduce((sum, c) => sum + c.claimedAmount, 0);
  const fraudHoldExposure = claims
    .filter(
      (c) =>
        c.claimStage === 'siu_fraud_hold' ||
        c.claimStage === 'rejected' ||
        c.verificationSignals?.triageRecommendation === 'siu_fraud_hold',
    )
    .reduce((sum, c) => sum + c.claimedAmount, 0);
  const verifiedFastTrack = claims
    .filter(
      (c) =>
        c.claimStage === 'approved_for_payout' ||
        c.claimStage === 'forensics_verified' ||
        c.verificationSignals?.triageRecommendation === 'fast_track_eligible',
    )
    .reduce((sum, c) => sum + (c.adjusterDecision?.approvedPayout ?? c.recommendedPayout), 0);
  const siuCount = claims.filter(
    (c) =>
      c.claimStage === 'siu_fraud_hold' ||
      c.verificationSignals?.triageRecommendation === 'siu_fraud_hold',
  ).length;
  return {
    totalClaimed,
    fraudHoldExposure,
    verifiedFastTrack,
    siuCount,
    totalClaims: claims.length,
  };
}

// ------------------------------------------------------------------
// Rent Payments, Owner-to-Tenant Money Returns & Payout Accounts
// (UPI ID + Masked Bank Account & IFSC for Both Tenant and Landowner)
// ------------------------------------------------------------------
export type PayoutPreferredRail =
  | 'stripe'
  | 'upi'
  | 'bank_transfer'
  | 'iban_sepa'
  | 'swift_wire';
export type BankAccountType = 'savings' | 'current';

export interface PayoutAccount {
  id: string;
  userId: string;
  propertyId: string;
  ownerId: string;
  participantIds: string[];
  role: 'landlord' | 'tenant' | 'property_manager';
  accountHolderName: string;
  upiId?: string;
  bankName?: string;
  accountNumberMasked?: string;
  accountLast4?: string;
  ifscCode?: string;
  ibanMasked?: string;
  swiftBic?: string;
  routingNumber?: string;
  countryCode?: string;
  currency?: SupportedCurrency;
  accountType?: BankAccountType;
  preferredMethod: PayoutPreferredRail;
  verified: boolean;
  isDemo?: boolean;
  demoLabel?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RentTransactionDirection = 'tenant_to_owner' | 'owner_to_tenant';

export type RentTransactionCategory =
  | 'monthly_rent'
  | 'maintenance'
  | 'utility_bill'
  | 'rent_refund'
  | 'advance_return'
  | 'deposit_balance_return'
  | 'repair_reimbursement';

export type RentTransactionStatus =
  | 'due'
  | 'overdue'
  | 'payment_submitted'
  | 'verified'
  | 'returned';

export type RentPaymentRail =
  | 'stripe'
  | 'upi'
  | 'upi_qr'
  | 'credit_card'
  | 'debit_card'
  | 'bank_transfer'
  | 'iban_sepa'
  | 'swift_wire'
  | 'imps_neft';

export interface RentTransaction {
  id: string;
  propertyId: string;
  ownerId: string;
  participantIds: string[];
  direction: RentTransactionDirection;
  category: RentTransactionCategory;
  billingPeriod: string;
  payerUid?: string;
  payerName: string;
  payeeUid?: string;
  payeeName: string;
  currency: SupportedCurrency;
  amountDue: number;
  amountPaid: number;
  lateFee: number;
  status: RentTransactionStatus;
  paymentMethod?: RentPaymentRail;
  targetUpiId?: string;
  targetBankMasked?: string;
  targetIfsc?: string;
  utrReference?: string;
  gatewaySessionId?: string;
  cardBrand?: string;
  cardLast4?: string;
  receiptHash?: string;
  dueDate?: string;
  paidAt?: string;
  verifiedByUid?: string;
  verifiedByName?: string;
  verifiedAt?: string;
  notes?: string;
  isDemo?: boolean;
  demoLabel?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const RENT_CATEGORY_META: Record<
  RentTransactionCategory,
  { label: string; direction: RentTransactionDirection }
> = {
  monthly_rent: { label: 'Monthly Rent', direction: 'tenant_to_owner' },
  maintenance: { label: 'Society Maintenance', direction: 'tenant_to_owner' },
  utility_bill: { label: 'Utility Share', direction: 'tenant_to_owner' },
  rent_refund: { label: 'Pro-Rata Rent Refund', direction: 'owner_to_tenant' },
  advance_return: { label: 'Advance Return', direction: 'owner_to_tenant' },
  deposit_balance_return: { label: 'Deposit Balance Return', direction: 'owner_to_tenant' },
  repair_reimbursement: { label: 'Repair Reimbursement', direction: 'owner_to_tenant' },
};

export const RENT_STATUS_META: Record<
  RentTransactionStatus,
  { label: string; tone: 'emerald' | 'amber' | 'crimson' | 'slate' }
> = {
  due: { label: 'Due', tone: 'amber' },
  overdue: { label: 'Overdue', tone: 'crimson' },
  payment_submitted: { label: 'Payment Submitted', tone: 'amber' },
  verified: { label: 'Paid & Verified', tone: 'emerald' },
  returned: { label: 'Returned to Tenant', tone: 'emerald' },
};

export function maskBankAccountNumber(rawDigits: string): {
  masked: string;
  last4: string;
} {
  const digits = rawDigits.replace(/\D/g, '');
  const last4 = digits.slice(-4);
  return {
    masked: `XXXX XXXX ${last4}`,
    last4,
  };
}

export function buildUpiPayIntent(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
  currency?: string;
}): string {
  const qs = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim().slice(0, 60),
    am: String(Math.max(0, Math.round(params.amount))),
    cu: params.currency || 'INR',
    tn: params.note.trim().slice(0, 80),
  });
  return `upi://pay?${qs.toString()}`;
}

export function computeRentPortfolioStats(transactions: RentTransaction[]) {
  const tenantPayments = transactions.filter((t) => t.direction === 'tenant_to_owner');
  const ownerReturns = transactions.filter((t) => t.direction === 'owner_to_tenant');

  const totalRentCollected = tenantPayments
    .filter((t) => t.status === 'verified' || t.status === 'payment_submitted')
    .reduce((sum, t) => sum + t.amountPaid, 0);

  const verifiedRentCollected = tenantPayments
    .filter((t) => t.status === 'verified')
    .reduce((sum, t) => sum + t.amountPaid, 0);

  const pendingRentDue = tenantPayments
    .filter((t) => t.status === 'due' || t.status === 'overdue')
    .reduce((sum, t) => sum + Math.max(0, t.amountDue + t.lateFee - t.amountPaid), 0);

  const overdueCount = tenantPayments.filter((t) => t.status === 'overdue').length;

  const totalReturnedToTenants = ownerReturns
    .filter((t) => t.status === 'returned' || t.status === 'verified' || t.status === 'payment_submitted')
    .reduce((sum, t) => sum + t.amountPaid, 0);

  const totalBilled = tenantPayments.reduce((sum, t) => sum + t.amountDue, 0);
  const collectionRate = totalBilled > 0 ? Math.min(100, Math.round((totalRentCollected / totalBilled) * 100)) : 100;

  return {
    totalRentCollected,
    verifiedRentCollected,
    pendingRentDue,
    overdueCount,
    totalReturnedToTenants,
    collectionRate,
    totalTransactions: transactions.length,
  };
}

// ------------------------------------------------------------------
// ProofSnap Customer Support Agent, Escalation Cases & 5-Star Feedback
// ------------------------------------------------------------------
export type SupportCategoryId =
  | 'account_access'
  | 'properties_inspections'
  | 'photos_comparisons'
  | 'trust_disputes_reports'
  | 'rent_payments_gateway'
  | 'deposits_annexures'
  | 'insurance_fnol'
  | 'unmatched';

export type SupportPreferredChannel = 'email' | 'phone' | 'both';

export type SupportCaseStatus = 'open' | 'in_progress' | 'resolved';

export type SupportNavTarget =
  | 'overview'
  | 'properties'
  | 'inspections'
  | 'rent'
  | 'deposits'
  | 'cfo'
  | 'claims'
  | 'timeline'
  | 'comparisons'
  | 'trust'
  | 'reports'
  | 'annexure'
  | 'swarm'
  | 'team'
  | 'profile'
  | 'settings';

export interface SupportCategoryDefinition {
  id: Exclude<SupportCategoryId, 'unmatched'>;
  title: string;
  shortTitle: string;
  summary: string;
  navTarget: SupportNavTarget;
  commonIssues: Array<{
    id: string;
    label: string;
    prompt: string;
  }>;
}

export const SUPPORT_CATEGORIES: SupportCategoryDefinition[] = [
  {
    id: 'account_access',
    title: 'Account, Login & Profile',
    shortTitle: 'Account & Profile',
    summary: 'Sign-in, email verification, role switching, demo workspace, and personal contact details.',
    navTarget: 'profile',
    commonIssues: [
      {
        id: 'acc_profile',
        label: 'Update my phone number or profile info',
        prompt: 'How do I view and update my contact number, city, and profile details?',
      },
      {
        id: 'acc_roles',
        label: 'Switch between Landlord, Tenant, or Manager',
        prompt: 'How do roles and permissions work between Landlord, Tenant, and Property Manager?',
      },
      {
        id: 'acc_verify',
        label: 'Email verification or sign-in issue',
        prompt: 'Why does ProofSnap require email verification before accessing production inspections?',
      },
    ],
  },
  {
    id: 'properties_inspections',
    title: 'Properties, Rooms & Inspections',
    shortTitle: 'Inspections',
    summary: 'Registering properties, inviting tenants, move-in/move-out walkthroughs, signatures, and sealing.',
    navTarget: 'inspections',
    commonIssues: [
      {
        id: 'insp_start',
        label: 'Create a move-in or move-out inspection',
        prompt: 'How do I create a move-in or move-out inspection and link a baseline?',
      },
      {
        id: 'insp_invite',
        label: 'Invite a tenant to a property',
        prompt: 'How do I invite a tenant so they can view and sign the property inspection?',
      },
      {
        id: 'insp_finalize',
        label: 'Sign and finalize an inspection',
        prompt: 'What happens after both parties sign and finalize an inspection?',
      },
    ],
  },
  {
    id: 'photos_comparisons',
    title: 'Photos, Quality & Visual Comparisons',
    shortTitle: 'Photos & Diffs',
    summary: 'In-app camera capture, blur/lighting retakes, SSIM alignment, heatmaps, and versioned replacements.',
    navTarget: 'comparisons',
    commonIssues: [
      {
        id: 'pho_replace',
        label: 'Why can’t I delete a photo? How to replace it',
        prompt: 'Why is photo deletion blocked and how do I upload a versioned replacement?',
      },
      {
        id: 'pho_retake',
        label: 'Photo flagged for blur or low light',
        prompt: 'My uploaded photo was flagged for blur or lighting quality. How do I fix it?',
      },
      {
        id: 'pho_ssim',
        label: 'Understand SSIM score & diff heatmap',
        prompt: 'How do the before/after visual comparison, SSIM score, and diff heatmap work?',
      },
    ],
  },
  {
    id: 'trust_disputes_reports',
    title: 'Image Trust, Disputes & PDF Reports',
    shortTitle: 'Trust & Disputes',
    summary: 'C2PA provenance, EXIF/ELA pixel forensics, raising/resolving disputes, and neutral PDF packs.',
    navTarget: 'trust',
    commonIssues: [
      {
        id: 'tr_forensics',
        label: 'What do C2PA and ELA forensic flags mean?',
        prompt: 'How does the Image Trust Analyzer detect edited or AI-generated photos?',
      },
      {
        id: 'tr_dispute',
        label: 'Raise or resolve a finding dispute',
        prompt: 'How can a tenant or landlord dispute an AI finding and request manual review?',
      },
      {
        id: 'tr_pdf',
        label: 'Download verified neutral PDF report',
        prompt: 'How do I generate and verify a SHA-256 signed PDF inspection or dispute report?',
      },
    ],
  },
  {
    id: 'rent_payments_gateway',
    title: 'Rent Payments, Gateway & Payouts',
    shortTitle: 'Rent & Gateway',
    summary: 'UPI QR, Credit/Debit Card checkout, UTR confirmation, UPI ID / bank IFSC setup, and owner returns.',
    navTarget: 'rent',
    commonIssues: [
      {
        id: 'rent_gateway',
        label: 'Pay rent with UPI QR, Credit, or Debit Card',
        prompt: 'How do I pay rent using the UPI QR, Credit Card, or Debit Card payment gateway?',
      },
      {
        id: 'rent_payout',
        label: 'Add my UPI ID or Bank Account & IFSC',
        prompt: 'How do tenant and landowner add their UPI ID and bank account number safely?',
      },
      {
        id: 'rent_return',
        label: 'Owner returning money to tenant',
        prompt: 'How does a landowner send a rent refund or advance return back to a tenant?',
      },
      {
        id: 'rent_cfo',
        label: 'Use the Agentic CFO & Stripe telemetry',
        prompt: 'How does the Agentic CFO analyze my Stripe payments, cashflow forecast, and Stripe products?',
      },
    ],
  },
  {
    id: 'deposits_annexures',
    title: 'Security Deposits & WhatsApp Annexures',
    shortTitle: 'Deposits & Links',
    summary: 'Deposit demands, paid receipts, move-out deductions, refunds, and no-login WhatsApp lease links.',
    navTarget: 'deposits',
    commonIssues: [
      {
        id: 'dep_flow',
        label: 'Track security deposit paid & returned',
        prompt: 'How does ProofSnap track security money paid by the tenant and returned at move-out?',
      },
      {
        id: 'dep_whatsapp',
        label: 'Share a WhatsApp Verification Annexure link',
        prompt: 'How do WhatsApp verification annexure links work without needing a separate login?',
      },
      {
        id: 'dep_deduct',
        label: 'Dispute an unfair deposit deduction',
        prompt: 'Can normal wear and tear be deducted from the security deposit?',
      },
    ],
  },
  {
    id: 'insurance_fnol',
    title: 'Home Insurance & FNOL Claims',
    shortTitle: 'Insurance Claims',
    summary: 'Pre-policy baselines, FNOL photo forensics, SIU fraud holds, fast-track triage, and carrier dossiers.',
    navTarget: 'claims',
    commonIssues: [
      {
        id: 'ins_fnol',
        label: 'Submit FNOL damage claim photos',
        prompt: 'How do I submit FNOL damage photos and run forensic verification against the pre-policy baseline?',
      },
      {
        id: 'ins_siu',
        label: 'Why was a claim placed on SIU Fraud Hold?',
        prompt: 'What triggers an SIU Fraud Hold versus Fast-Track Eligible triage on a claim?',
      },
      {
        id: 'ins_dossier',
        label: 'Export carrier verification PDF dossier',
        prompt: 'How do I record an adjuster decision and export the carrier verification PDF?',
      },
    ],
  },
];

export interface SupportCase {
  id: string;
  caseNumber: string;
  userId: string;
  userName: string;
  userEmail: string;
  contactNumber: string;
  preferredChannel: SupportPreferredChannel;
  category: SupportCategoryId;
  detectedLanguage: string;
  subject: string;
  description: string;
  aiSummary?: string;
  status: SupportCaseStatus;
  adminResolutionNote?: string;
  resolvedByName?: string;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
}

export interface SupportFeedback {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  rating: 1 | 2 | 3 | 4 | 5;
  moodLabel: string;
  improvementNote: string;
  category?: SupportCategoryId;
  caseNumber?: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface SupportAgentReply {
  reply: string;
  detectedLanguage: string;
  matchedCategory: SupportCategoryId;
  categoryTitle: string;
  confidence: number;
  requiresHumanEscalation: boolean;
  escalationReason?: string;
  suggestedNav?: SupportNavTarget;
  suggestedNavLabel?: string;
  followUpSuggestions: string[];
  modelUsed: string;
  responseTimeMs?: number;
  engineTier?: 'instant_local' | 'server_fast_path' | 'gemini_llm';
}

export interface SupportChatTurn {
  id: string;
  sender: 'user' | 'agent';
  text: string;
  timestamp: string;
  detectedLanguage?: string;
  matchedCategory?: SupportCategoryId;
  categoryTitle?: string;
  requiresHumanEscalation?: boolean;
  suggestedNav?: SupportNavTarget;
  suggestedNavLabel?: string;
  followUpSuggestions?: string[];
  registeredCase?: SupportCase;
  responseTimeMs?: number;
  engineTier?: 'instant_local' | 'server_fast_path' | 'gemini_llm';
}

export const MASCOT_RATING_META: Record<
  1 | 2 | 3 | 4 | 5,
  {
    label: string;
    mood: 'rate_1' | 'rate_2' | 'rate_3' | 'rate_4' | 'rate_5';
    caption: string;
    accentColor: string;
  }
> = {
  1: {
    label: 'Needs Urgent Improvement',
    mood: 'rate_1',
    caption: 'I am truly sorry I missed the mark. Tell me what went wrong so we can fix it.',
    accentColor: '#F87171',
  },
  2: {
    label: 'Below Expectations',
    mood: 'rate_2',
    caption: 'Hmm, I can do better than that. Share what was unclear or missing.',
    accentColor: '#FB923C',
  },
  3: {
    label: 'Helpful, Room to Grow',
    mood: 'rate_3',
    caption: 'Got it! Let me know one thing that would make support faster next time.',
    accentColor: '#D6B26E',
  },
  4: {
    label: 'Great Support Experience',
    mood: 'rate_4',
    caption: 'Glad I could help smoothly! Any polish ideas are always welcome.',
    accentColor: '#60D394',
  },
  5: {
    label: 'Outstanding Resolution',
    mood: 'rate_5',
    caption: 'Verified excellence! Thank you so much for trusting Snap.',
    accentColor: '#45C494',
  },
};

// ------------------------------------------------------------------
// ProofSnap v3.0 — 12-Agent Swarm & Chief Rating-Evolution Engine
// ------------------------------------------------------------------
export type ProductScenarioId =
  | 'inspections'
  | 'deposits'
  | 'insurance_fnol'
  | 'rent_payouts'
  | 'annexure_portal'
  | 'evidence_timeline'
  | 'support_ux';

export type SwarmWingId =
  | 'forensics_vision'
  | 'legal_mediation'
  | 'financial_insurance'
  | 'chief_evolution';

export type SwarmAgentId =
  | 'capture_quality_guardian'
  | 'trust_forensics_auditor'
  | 'ssim_diff_specialist'
  | 'wear_damage_classifier'
  | 'dispute_lease_mediator'
  | 'compliance_chain_verifier'
  | 'whatsapp_annexure_concierge'
  | 'deposit_repair_actuary'
  | 'insurance_fnol_triage'
  | 'treasury_cfo_auditor'
  | 'rating_ux_analyst'
  | 'chief_evolution_director';

export interface SwarmAgentProfile {
  id: SwarmAgentId;
  seatNumber: number;
  name: string;
  wing: SwarmWingId;
  wingLabel: string;
  mission: string;
  coveredScenarios: ProductScenarioId[];
  status: 'active' | 'dispatched' | 'upgraded';
  lastRunAt: string;
  lastVerdict: string;
  confidence: number;
  metricsSummary: string;
}

export interface ScenarioRatingEntry {
  id: string;
  scenario: ProductScenarioId;
  rating: 1 | 2 | 3 | 4 | 5;
  reviewerName: string;
  reviewerRole: string;
  frictionNote: string;
  source: 'swarm_command' | 'snap_mascot';
  createdAt: string;
}

export interface ScenarioRatingAggregate {
  scenario: ProductScenarioId;
  label: string;
  description: string;
  averageRating: number;
  ratingCount: number;
  lowestScore: number;
  priorityBand: 'critical' | 'watch' | 'strong';
  recentNotes: Array<{
    id: string;
    rating: number;
    reviewerName: string;
    frictionNote: string;
    createdAt: string;
  }>;
}

export interface AdaptivePolicyConfig {
  captureSharpnessFloor: number;
  ssimSensitivityThreshold: number;
  aiSyntheticHoldThreshold: number;
  autoZeroNormalWear: boolean;
  strictDualSignoffRequired: boolean;
  proactiveMultilingualEscalation: boolean;
  cfoOverdueAlertDays: number;
  annexureDefaultTtlDays: number;
  activePolicyVersion: string;
  lastUpdatedAt: string;
}

export interface SwarmAgentDeliverable {
  agentId: SwarmAgentId;
  agentName: string;
  wing: SwarmWingId;
  verdict: string;
  metricBadge: string;
  recommendedUpgrade: string;
  confidence: number;
}

export interface ChiefUpgradeProposal {
  id: string;
  versionTag: string;
  targetScenario: ProductScenarioId;
  targetScenarioLabel: string;
  triggerAverageRating: number;
  title: string;
  executiveSummary: string;
  dispatchedAgentIds: SwarmAgentId[];
  deliverables: SwarmAgentDeliverable[];
  policyPatch: Partial<AdaptivePolicyConfig>;
  policyPatchSummary: string[];
  status: 'proposed' | 'applied';
  modelUsed: string;
  geminiStatus: 'live_gemini' | 'deterministic_only';
  geminiError?: string;
  createdAt: string;
  appliedAt?: string;
  auditHash?: string;
}

export interface SwarmDispatchResult {
  runId: string;
  scenario: ProductScenarioId;
  scenarioLabel: string;
  dispatchedAt: string;
  durationMs: number;
  modelUsed: string;
  geminiStatus: 'live_gemini' | 'deterministic_only';
  geminiError?: string;
  consensusSummary: string;
  overallConfidence: number;
  deliverables: SwarmAgentDeliverable[];
}

export interface ChiefUpgradeCampaign {
  campaignName: string;
  enabled: boolean;
  status: 'running' | 'paused' | 'completed';
  startedAt: string;
  endAt: string;
  cadenceMinutes: number;
  autoApplyUpgrades: boolean;
  cyclesCompleted: number;
  lastCycleAt?: string;
  nextScheduledRunAt?: string;
  lastTargetScenario?: ProductScenarioId;
  lastAppliedVersion?: string;
}

export interface RoundtableTurn {
  id: string;
  roundNumber: number;
  createdAt: string;
  scenario: ProductScenarioId;
  scenarioLabel: string;
  userInterjection?: string;
  userVoice: {
    speaker: string;
    role: string;
    rating: 1 | 2 | 3 | 4 | 5;
    message: string;
    painPoint: string;
  };
  productManager: {
    speaker: string;
    role: string;
    scorecardRating: 1 | 2 | 3 | 4 | 5;
    critique: string;
    acceptanceCriteria: string[];
  };
  chiefDirector: {
    speaker: string;
    role: string;
    decision: string;
    shippedVersion: string;
    appliedLive: boolean;
    policyChanges: string[];
    auditHash?: string;
    nextFocus: string;
  };
  modelUsed: string;
  geminiStatus: 'live_gemini' | 'deterministic_only';
  geminiError?: string;
}

export interface SwarmOverviewResponse {
  releaseVersion: string;
  agents: SwarmAgentProfile[];
  scenarioRatings: ScenarioRatingAggregate[];
  recentRatings: ScenarioRatingEntry[];
  activePolicies: AdaptivePolicyConfig;
  upgradeHistory: ChiefUpgradeProposal[];
  recentDispatches: SwarmDispatchResult[];
  roundtableTurns: RoundtableTurn[];
  campaign: ChiefUpgradeCampaign;
  stats: {
    totalAgents: number;
    totalRatings: number;
    overallAverageRating: number;
    appliedUpgradesCount: number;
    totalSwarmRuns: number;
    geminiConfigured: boolean;
  };
}







