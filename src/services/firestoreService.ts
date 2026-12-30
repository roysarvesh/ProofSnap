import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AgentEvent,
  AgentRun,
  AnnexureLink,
  AuditLog,
  BankAccountType,
  Comment,
  DepositCustodyType,
  DepositDeductionCategory,
  DepositDeductionItem,
  Dispute,
  EvidenceRecord,
  Inspection,
  InspectionImage,
  InspectionReport,
  InspectionType,
  InsuranceClaimCase,
  InsurancePerilType,
  PayoutAccount,
  PayoutPreferredRail,
  Property,
  PropertyType,
  RentPaymentRail,
  RentTransaction,
  RentTransactionCategory,
  RentTransactionDirection,
  Room,
  RoomType,
  SecurityDepositLedger,
  SupportCase,
  SupportCategoryId,
  SupportFeedback,
  SupportPreferredChannel,
  SupportedCurrency,
  UserProfile,
  UserRole,
  VisualFinding,
} from '../types/domain';
import { maskBankAccountNumber, ROOM_CHECKLIST_TEMPLATES } from '../types/domain';
import type { OrchestrationResponse } from '../../server/orchestration/types';
import { seedDemoEvidenceAssets } from './apiClient';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) clean[k] = v;
  }
  return clean as T;
}

// ------------------------------------------------------------------
// User Profiles
// ------------------------------------------------------------------
export async function getOrCreateUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  preferredRole?: UserRole;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  try {
    const ref = doc(db, 'users', params.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const safeRole: UserRole =
      params.email.toLowerCase() === 'sarveshkumarroy007@gmail.com'
        ? 'admin'
        : params.preferredRole && ['landlord', 'tenant', 'property_manager'].includes(params.preferredRole)
          ? params.preferredRole
          : 'landlord';
    const profile: UserProfile = {
      uid: params.uid,
      email: params.email,
      displayName: (params.displayName || params.email.split('@')[0] || 'User').slice(0, 120),
      role: safeRole,
      organization: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: {
    displayName: string;
    organization: string;
    role: UserRole;
    phone?: string;
    city?: string;
    country?: string;
    timezone?: string;
    preferredLanguage?: string;
    supportChannelPreference?: SupportPreferredChannel;
  },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const safeRole = updates.role === 'admin' ? 'landlord' : updates.role;
    const payload = stripUndefined({
      displayName: updates.displayName.trim().slice(0, 120),
      organization: updates.organization.trim().slice(0, 160),
      role: safeRole,
      phone: updates.phone !== undefined ? updates.phone.trim().slice(0, 32) : undefined,
      city: updates.city !== undefined ? updates.city.trim().slice(0, 100) : undefined,
      country: updates.country !== undefined ? updates.country.trim().slice(0, 80) : undefined,
      timezone: updates.timezone !== undefined ? updates.timezone.trim().slice(0, 64) : undefined,
      preferredLanguage:
        updates.preferredLanguage !== undefined
          ? updates.preferredLanguage.trim().slice(0, 48)
          : undefined,
      supportChannelPreference: updates.supportChannelPreference,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ------------------------------------------------------------------
// Scoped Workspace Loader (Quota-Efficient Bounded Queries)
// ------------------------------------------------------------------
export interface WorkspaceData {
  users?: UserProfile[];
  properties: Property[];
  rooms: Room[];
  inspections: Inspection[];
  images: InspectionImage[];
  findings: VisualFinding[];
  evidenceRecords: EvidenceRecord[];
  agentRuns: AgentRun[];
  agentEvents: AgentEvent[];
  comments: Comment[];
  disputes: Dispute[];
  reports: InspectionReport[];
  deposits: SecurityDepositLedger[];
  annexureLinks: AnnexureLink[];
  insuranceClaims: InsuranceClaimCase[];
  payoutAccounts: PayoutAccount[];
  rentTransactions: RentTransaction[];
  supportCases: SupportCase[];
  supportFeedback: SupportFeedback[];
  auditLogs: AuditLog[];
  invitedProperties: Property[];
}

export async function loadWorkspaceData(
  uid: string,
  email: string,
  isAdmin = false,
): Promise<WorkspaceData> {
  const fetchScoped = async <T>(colName: string, cap = 100): Promise<T[]> => {
    try {
      const q = isAdmin
        ? query(collection(db, colName), limit(cap))
        : query(
            collection(db, colName),
            where('participantIds', 'array-contains', uid),
            limit(cap),
          );
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const fetchOwnerScoped = async <T>(colName: string, cap = 50): Promise<T[]> => {
    try {
      const q = isAdmin
        ? query(collection(db, colName), limit(cap))
        : query(
            collection(db, colName),
            where('userId', '==', uid),
            limit(cap),
          );
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    } catch {
      return [];
    }
  };

  const fetchAllUsersForAdmin = async (): Promise<UserProfile[]> => {
    if (!isAdmin) return [];
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(100)));
      return snap.docs.map((d) => d.data() as UserProfile);
    } catch {
      return [];
    }
  };

  const fetchInvitedProperties = async (): Promise<Property[]> => {
    if (!email) return [];
    try {
      const q = query(
        collection(db, 'properties'),
        where('tenantEmails', 'array-contains', email.toLowerCase()),
        limit(25),
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => d.data() as Property)
        .filter((p) => !p.participantIds.includes(uid));
    } catch {
      return [];
    }
  };

  const [
    users,
    properties,
    rooms,
    inspections,
    images,
    findings,
    evidenceRecords,
    agentRuns,
    agentEvents,
    comments,
    disputes,
    reports,
    deposits,
    annexureLinks,
    insuranceClaims,
    payoutAccounts,
    rentTransactions,
    supportCases,
    supportFeedback,
    auditLogs,
    invitedProperties,
  ] = await Promise.all([
    fetchAllUsersForAdmin(),
    fetchScoped<Property>('properties', isAdmin ? 120 : 50),
    fetchScoped<Room>('rooms', 150),
    fetchScoped<Inspection>('inspections', isAdmin ? 150 : 100),
    fetchScoped<InspectionImage>('inspection_images', 150),
    fetchScoped<VisualFinding>('visual_findings', 150),
    fetchScoped<EvidenceRecord>('evidence_records', 60),
    fetchScoped<AgentRun>('agent_runs', 60),
    fetchScoped<AgentEvent>('agent_events', 150),
    fetchScoped<Comment>('comments', 150),
    fetchScoped<Dispute>('disputes', 100),
    fetchScoped<InspectionReport>('reports', 80),
    fetchScoped<SecurityDepositLedger>('security_deposits', isAdmin ? 120 : 60),
    fetchScoped<AnnexureLink>('annexure_links', 80),
    fetchScoped<InsuranceClaimCase>('insurance_claims', isAdmin ? 100 : 60),
    fetchScoped<PayoutAccount>('payout_accounts', 80),
    fetchScoped<RentTransaction>('rent_transactions', isAdmin ? 150 : 120),
    fetchOwnerScoped<SupportCase>('support_cases', isAdmin ? 100 : 50),
    fetchOwnerScoped<SupportFeedback>('support_feedback', isAdmin ? 100 : 50),
    fetchScoped<AuditLog>('audit_logs', 150),
    fetchInvitedProperties(),
  ]);

  return {
    users,
    properties,
    rooms,
    inspections,
    images,
    findings,
    evidenceRecords,
    agentRuns,
    agentEvents,
    comments,
    disputes,
    reports,
    deposits,
    annexureLinks,
    insuranceClaims,
    payoutAccounts,
    rentTransactions,
    supportCases,
    supportFeedback,
    auditLogs,
    invitedProperties,
  };
}

// ------------------------------------------------------------------
// Audit Log Helper (Append-Only)
// ------------------------------------------------------------------
export async function appendAuditLog(params: {
  property: Property;
  inspectionId?: string;
  actorUid: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}): Promise<void> {
  const id = makeId('aud');
  const path = `audit_logs/${id}`;
  try {
    await setDoc(
      doc(db, 'audit_logs', id),
      stripUndefined({
        id,
        propertyId: params.property.id,
        inspectionId: params.inspectionId,
        ownerId: params.property.ownerId,
        actorUid: params.actorUid,
        participantIds: params.property.participantIds,
        action: params.action.slice(0, 100),
        entityType: params.entityType.slice(0, 60),
        entityId: params.entityId,
        summary: params.summary.slice(0, 600),
        createdAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ------------------------------------------------------------------
// Properties & Rooms
// ------------------------------------------------------------------
export async function createPropertyRecord(params: {
  ownerId: string;
  name: string;
  address: string;
  unitNumber?: string;
  propertyType: PropertyType;
  country?: string;
  timezone?: string;
  defaultCurrency?: SupportedCurrency;
  tenantEmail?: string;
  coverImageUrl?: string;
  isDemo?: boolean;
}): Promise<Property> {
  const id = makeId('prop');
  const tenantEmails = params.tenantEmail?.trim() ? [params.tenantEmail.trim().toLowerCase()] : [];
  const property: Property = stripUndefined({
    id,
    ownerId: params.ownerId,
    name: params.name.trim().slice(0, 160),
    address: params.address.trim().slice(0, 300),
    unitNumber: params.unitNumber?.trim().slice(0, 40) || undefined,
    propertyType: params.propertyType,
    country: params.country?.trim().slice(0, 80) || undefined,
    timezone: params.timezone?.trim().slice(0, 64) || undefined,
    defaultCurrency: params.defaultCurrency || undefined,
    coverImageUrl: params.coverImageUrl || undefined,
    managerIds: [],
    tenantIds: [],
    tenantEmails,
    participantIds: [params.ownerId],
    isDemo: Boolean(params.isDemo),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'properties', id), property);
    await appendAuditLog({
      property,
      actorUid: params.ownerId,
      action: 'PROPERTY_CREATED',
      entityType: 'property',
      entityId: id,
      summary: `Registered property "${property.name}" at ${property.address}.`,
    });
    return property;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `properties/${id}`);
  }
}

export async function inviteTenantToProperty(
  property: Property,
  tenantEmail: string,
  actorUid: string,
): Promise<void> {
  const cleanEmail = tenantEmail.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) return;
  const nextEmails = Array.from(new Set([...property.tenantEmails, cleanEmail])).slice(0, 10);
  const path = `properties/${property.id}`;
  try {
    await updateDoc(doc(db, 'properties', property.id), {
      tenantEmails: nextEmails,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog({
      property,
      actorUid,
      action: 'TENANT_INVITED',
      entityType: 'property',
      entityId: property.id,
      summary: `Invited tenant (${cleanEmail}) for shared inspection review.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function acceptTenantPropertyInvite(property: Property, tenantUid: string): Promise<void> {
  const path = `properties/${property.id}`;
  const nextTenants = Array.from(new Set([...property.tenantIds, tenantUid])).slice(0, 10);
  const nextParticipants = Array.from(new Set([...property.participantIds, tenantUid])).slice(0, 22);
  try {
    await updateDoc(doc(db, 'properties', property.id), {
      tenantIds: nextTenants,
      participantIds: nextParticipants,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createRoomRecord(params: {
  property: Property;
  name: string;
  roomType: RoomType;
  description?: string;
  fixtures: string[];
  actorUid: string;
}): Promise<Room> {
  const id = makeId('room');
  const room: Room = stripUndefined({
    id,
    propertyId: params.property.id,
    ownerId: params.property.ownerId,
    participantIds: params.property.participantIds,
    name: params.name.trim().slice(0, 120),
    roomType: params.roomType,
    description: params.description?.trim().slice(0, 600) || undefined,
    fixtures: params.fixtures.map((f) => f.trim()).filter(Boolean).slice(0, 30),
    checklistItems: ROOM_CHECKLIST_TEMPLATES[params.roomType] || ['Walls', 'Flooring', 'Ceiling'],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'rooms', id), room);
    await appendAuditLog({
      property: params.property,
      actorUid: params.actorUid,
      action: 'ROOM_ADDED',
      entityType: 'room',
      entityId: id,
      summary: `Added room "${room.name}" with ${room.fixtures.length} fixtures.`,
    });
    return room;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${id}`);
  }
}

// ------------------------------------------------------------------
// Inspections & Images
// ------------------------------------------------------------------
export async function createInspectionRecord(params: {
  property: Property;
  createdBy: string;
  type: InspectionType;
  title: string;
  baselineInspectionId?: string;
}): Promise<Inspection> {
  const id = makeId('insp');
  const inspection: Inspection = stripUndefined({
    id,
    propertyId: params.property.id,
    ownerId: params.property.ownerId,
    createdBy: params.createdBy,
    participantIds: params.property.participantIds,
    type: params.type,
    title: params.title.trim().slice(0, 180),
    baselineInspectionId: params.baselineInspectionId || undefined,
    status: 'in_progress' as const,
    version: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'inspections', id), inspection);
    await appendAuditLog({
      property: params.property,
      inspectionId: id,
      actorUid: params.createdBy,
      action: 'INSPECTION_CREATED',
      entityType: 'inspection',
      entityId: id,
      summary: `Created ${params.type.replace('_', ' ')} inspection "${inspection.title}".`,
    });
    return inspection;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `inspections/${id}`);
  }
}

export async function saveInspectionImageRecord(params: {
  property: Property;
  inspectionId: string;
  roomId: string;
  uploadedBy: string;
  surfaceTag: string;
  viewpointLabel: string;
  upload: {
    id: string;
    storageKey: string;
    fileUrl: string;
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
  };
}): Promise<InspectionImage> {
  const img: InspectionImage = stripUndefined({
    id: params.upload.id,
    propertyId: params.property.id,
    inspectionId: params.inspectionId,
    roomId: params.roomId,
    ownerId: params.property.ownerId,
    uploadedBy: params.uploadedBy,
    participantIds: params.property.participantIds,
    surfaceTag: params.surfaceTag.slice(0, 80),
    viewpointLabel: params.viewpointLabel.slice(0, 120),
    fileUrl: params.upload.fileUrl,
    storageKey: params.upload.storageKey,
    sha256: params.upload.sha256,
    dHash: params.upload.dHash,
    mimeType: params.upload.mimeType,
    fileSizeBytes: params.upload.fileSizeBytes,
    width: params.upload.width,
    height: params.upload.height,
    clientCapturedAt: params.upload.clientCapturedAt,
    serverUploadedAt: params.upload.serverUploadedAt,
    qualityStatus: params.upload.qualityStatus,
    qualityScore: params.upload.qualityScore,
    blurVariance: params.upload.blurVariance,
    brightnessMean: params.upload.brightnessMean,
    qualityNotes: params.upload.qualityNotes?.slice(0, 500),
    isDuplicate: params.upload.isDuplicate,
    createdAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'inspection_images', img.id), img);
    await appendAuditLog({
      property: params.property,
      inspectionId: params.inspectionId,
      actorUid: params.uploadedBy,
      action: 'EVIDENCE_PHOTO_UPLOADED',
      entityType: 'inspection_image',
      entityId: img.id,
      summary: `Uploaded ${img.surfaceTag} photo (quality ${img.qualityScore}/100, SHA-256 ${img.sha256.slice(0, 12)}…).`,
    });
    return img;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `inspection_images/${img.id}`);
  }
}

// ------------------------------------------------------------------
// Persist Six-Seat Orchestration Results Atomically
// ------------------------------------------------------------------
export async function persistOrchestrationResults(params: {
  property: Property;
  inspection: Inspection;
  actorUid: string;
  result: OrchestrationResponse;
}): Promise<void> {
  try {
    const batch = writeBatch(db);

    // 1. Agent Run document
    batch.set(
      doc(db, 'agent_runs', params.result.runId),
      stripUndefined({
        id: params.result.runId,
        propertyId: params.property.id,
        inspectionId: params.inspection.id,
        ownerId: params.property.ownerId,
        triggeredBy: params.actorUid,
        participantIds: params.property.participantIds,
        boardStatus: params.result.boardStatus,
        modelUsed: params.result.modelUsed,
        totalDurationMs: params.result.totalDurationMs,
        geminiCallsCount: params.result.geminiCallsCount,
        retryCount: params.result.retryCount,
        seatStatuses: params.result.seatStatuses,
        summary: params.result.summary.slice(0, 1200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // 2. Append-only Agent Events (6 seats)
    for (const ev of params.result.events) {
      const evId = makeId('aev');
      batch.set(
        doc(db, 'agent_events', evId),
        stripUndefined({
          id: evId,
          runId: params.result.runId,
          propertyId: params.property.id,
          inspectionId: params.inspection.id,
          ownerId: params.property.ownerId,
          actorUid: params.actorUid,
          participantIds: params.property.participantIds,
          seat: ev.seat,
          task: ev.task.slice(0, 200),
          status: ev.status,
          durationMs: ev.durationMs,
          retries: ev.retries,
          outputSummary: ev.outputSummary.slice(0, 1000),
          errorDetail: ev.errorDetail?.slice(0, 500),
          handoffTo: ev.handoff.to,
          nextGate: ev.handoff.nextGate.slice(0, 200),
          createdAt: serverTimestamp(),
        }),
      );
    }

    // 3. Visual Findings
    for (const f of params.result.findings) {
      batch.set(
        doc(db, 'visual_findings', f.id),
        stripUndefined({
          id: f.id,
          propertyId: params.property.id,
          inspectionId: params.inspection.id,
          ownerId: params.property.ownerId,
          participantIds: params.property.participantIds,
          roomId: f.roomId,
          baselineImageId: f.baselineImageId,
          currentImageId: f.currentImageId,
          heatmapUrl: f.heatmapUrl,
          classification: f.classification,
          surface: f.surface.slice(0, 100),
          observation: f.observation.slice(0, 1200),
          uncertaintyNote: f.uncertaintyNote?.slice(0, 600),
          confidence: f.confidence,
          ssimScore: f.ssimScore,
          alignmentStatus: f.alignmentStatus,
          regions: f.regions,
          auditStatus: f.auditStatus,
          auditNotes: f.auditNotes.slice(0, 600),
          reviewStatus: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }

    // 4. Update Inspection summary & status -> pending_review (if not finalized)
    if (params.inspection.status !== 'finalized') {
      batch.update(doc(db, 'inspections', params.inspection.id), {
        status: 'pending_review',
        summary: params.result.summary.slice(0, 2000),
        version: params.inspection.version + 1,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    await appendAuditLog({
      property: params.property,
      inspectionId: params.inspection.id,
      actorUid: params.actorUid,
      action: 'SIX_SEAT_ANALYSIS_COMPLETED',
      entityType: 'agent_run',
      entityId: params.result.runId,
      summary: `Six-seat pipeline (${params.result.modelUsed}) generated ${params.result.findings.length} finding(s) in ${params.result.totalDurationMs}ms.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `agent_runs/${params.result.runId}`);
  }
}

// ------------------------------------------------------------------
// Human Review, Collaboration, Disputes, Signatures & Sealing
// ------------------------------------------------------------------
export async function updateFindingReviewStatus(params: {
  property: Property;
  finding: VisualFinding;
  reviewStatus: 'accepted' | 'disputed' | 'resolved';
  reviewerUid: string;
}): Promise<void> {
  const path = `visual_findings/${params.finding.id}`;
  try {
    await updateDoc(doc(db, 'visual_findings', params.finding.id), {
      reviewStatus: params.reviewStatus,
      reviewedBy: params.reviewerUid,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog({
      property: params.property,
      inspectionId: params.finding.inspectionId,
      actorUid: params.reviewerUid,
      action: `FINDING_${params.reviewStatus.toUpperCase()}`,
      entityType: 'visual_finding',
      entityId: params.finding.id,
      summary: `Marked finding on ${params.finding.surface} as ${params.reviewStatus}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function postInspectionComment(params: {
  property: Property;
  inspectionId: string;
  findingId?: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  body: string;
}): Promise<void> {
  const id = makeId('cmt');
  try {
    await setDoc(
      doc(db, 'comments', id),
      stripUndefined({
        id,
        propertyId: params.property.id,
        inspectionId: params.inspectionId,
        findingId: params.findingId,
        ownerId: params.property.ownerId,
        authorId: params.authorId,
        authorName: params.authorName.slice(0, 120),
        authorRole: params.authorRole,
        participantIds: params.property.participantIds,
        body: params.body.trim().slice(0, 2000),
        createdAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `comments/${id}`);
  }
}

export async function raiseFindingDispute(params: {
  property: Property;
  finding: VisualFinding;
  raisedBy: string;
  raisedByRole: UserRole;
  reason: string;
}): Promise<void> {
  const id = makeId('dsp');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'disputes', id), {
      id,
      propertyId: params.property.id,
      inspectionId: params.finding.inspectionId,
      findingId: params.finding.id,
      ownerId: params.property.ownerId,
      raisedBy: params.raisedBy,
      raisedByRole: params.raisedByRole,
      participantIds: params.property.participantIds,
      reason: params.reason.trim().slice(0, 1500),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'visual_findings', params.finding.id), {
      reviewStatus: 'disputed',
      reviewedBy: params.raisedBy,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await appendAuditLog({
      property: params.property,
      inspectionId: params.finding.inspectionId,
      actorUid: params.raisedBy,
      action: 'DISPUTE_OPENED',
      entityType: 'dispute',
      entityId: id,
      summary: `Opened dispute on ${params.finding.surface}: ${params.reason.slice(0, 180)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `disputes/${id}`);
  }
}

export async function resolveDisputeRecord(params: {
  property: Property;
  dispute: Dispute;
  resolvedBy: string;
  resolutionNote: string;
}): Promise<void> {
  const path = `disputes/${params.dispute.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'disputes', params.dispute.id), {
      status: 'resolved',
      resolutionNote: params.resolutionNote.trim().slice(0, 1500),
      resolvedBy: params.resolvedBy,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'visual_findings', params.dispute.findingId), {
      reviewStatus: 'resolved',
      reviewedBy: params.resolvedBy,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function signInspectionRecord(params: {
  property: Property;
  inspection: Inspection;
  signerUid: string;
  signerSide: 'landlord' | 'tenant';
}): Promise<void> {
  const path = `inspections/${params.inspection.id}`;
  const nowIso = new Date().toISOString();
  try {
    if (params.signerSide === 'landlord') {
      await updateDoc(doc(db, 'inspections', params.inspection.id), {
        landlordSignedBy: params.signerUid,
        landlordSignedAt: nowIso,
        status: params.inspection.status === 'draft' ? 'pending_review' : params.inspection.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'inspections', params.inspection.id), {
        tenantSignedBy: params.signerUid,
        tenantSignedAt: nowIso,
        status: 'pending_review',
        updatedAt: serverTimestamp(),
      });
    }
    await appendAuditLog({
      property: params.property,
      inspectionId: params.inspection.id,
      actorUid: params.signerUid,
      action: `${params.signerSide.toUpperCase()}_SIGNED`,
      entityType: 'inspection',
      entityId: params.inspection.id,
      summary: `Recorded ${params.signerSide} digital acknowledgement at ${nowIso}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function finalizeAndSealInspection(params: {
  property: Property;
  inspection: Inspection;
  actorUid: string;
  manifestSha256: string;
  imageCount: number;
  findingCount: number;
}): Promise<void> {
  const recId = makeId('evr');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'evidence_records', recId), {
      id: recId,
      propertyId: params.property.id,
      inspectionId: params.inspection.id,
      ownerId: params.property.ownerId,
      sealedBy: params.actorUid,
      participantIds: params.property.participantIds,
      manifestSha256: params.manifestSha256,
      imageCount: params.imageCount,
      findingCount: params.findingCount,
      version: params.inspection.version,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'inspections', params.inspection.id), {
      status: 'finalized',
      verifiedEventAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await appendAuditLog({
      property: params.property,
      inspectionId: params.inspection.id,
      actorUid: params.actorUid,
      action: 'INSPECTION_FINALIZED_AND_SEALED',
      entityType: 'evidence_record',
      entityId: recId,
      summary: `Finalized and sealed inspection v${params.inspection.version} (Manifest SHA-256 ${params.manifestSha256.slice(0, 16)}…). Record is now locked.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `evidence_records/${recId}`);
  }
}

export async function saveGeneratedReportMetadata(params: {
  property: Property;
  inspection: Inspection;
  generatedBy: string;
  reportId: string;
  pdfSha256: string;
  downloadUrl: string;
  shareExpiresAt: string;
  verificationStatus: 'verified' | 'flagged';
  unresolvedCount: number;
}): Promise<void> {
  const path = `reports/${params.reportId}`;
  try {
    await setDoc(doc(db, 'reports', params.reportId), {
      id: params.reportId,
      propertyId: params.property.id,
      inspectionId: params.inspection.id,
      ownerId: params.property.ownerId,
      generatedBy: params.generatedBy,
      participantIds: params.property.participantIds,
      title: `${params.property.name} — ${params.inspection.title}`,
      verificationStatus: params.verificationStatus,
      pdfSha256: params.pdfSha256,
      downloadUrl: params.downloadUrl,
      shareExpiresAt: params.shareExpiresAt,
      unresolvedCount: params.unresolvedCount,
      createdAt: serverTimestamp(),
    });
    await appendAuditLog({
      property: params.property,
      inspectionId: params.inspection.id,
      actorUid: params.generatedBy,
      action: 'PDF_REPORT_GENERATED',
      entityType: 'report',
      entityId: params.reportId,
      summary: `Generated verified PDF report (${params.verificationStatus}, SHA-256 ${params.pdfSha256.slice(0, 12)}…).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ------------------------------------------------------------------
// Explicit User-Triggered Demo Workspace Seeder (Clearly Marked Demo)
// ------------------------------------------------------------------
export async function createDemoWorkspaceForUser(uid: string, displayName: string): Promise<string> {
  const propId = makeId('prop_demo');
  const moveInId = makeId('insp_demo_in');
  const moveOutId = makeId('insp_demo_out');

  const seeded = await seedDemoEvidenceAssets({
    propertyId: propId,
    moveInInspectionId: moveInId,
    moveOutInspectionId: moveOutId,
  });

  const property: Property = {
    id: propId,
    ownerId: uid,
    name: 'The Cedars — Unit 4B (Demo Workspace)',
    address: '418 Cedar Terrace, Portland, OR 97205',
    unitNumber: 'Unit 4B',
    propertyType: 'apartment',
    coverImageUrl: '/assets/images/demo_property_exterior_1797846260226.jpg',
    managerIds: [],
    tenantIds: [],
    tenantEmails: ['alex.rivera.demo@example.com'],
    participantIds: [uid],
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const livingRoomId = makeId('room_demo');
  const kitchenRoomId = makeId('room_demo');
  const bedroomRoomId = makeId('room_demo');

  const batch = writeBatch(db);
  batch.set(doc(db, 'properties', propId), property);

  const rooms: Room[] = [
    {
      id: livingRoomId,
      propertyId: propId,
      ownerId: uid,
      participantIds: [uid],
      name: 'Living Room',
      roomType: 'living_room',
      description: 'South-facing living area with natural oak flooring and double-pane windows.',
      fixtures: ['Oak hardwood flooring', 'Double-pane windows & blinds', 'Flush ceiling fixture', 'Baseboard heater'],
      checklistItems: ROOM_CHECKLIST_TEMPLATES.living_room,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    {
      id: kitchenRoomId,
      propertyId: propId,
      ownerId: uid,
      participantIds: [uid],
      name: 'Kitchen',
      roomType: 'kitchen',
      description: 'Open galley kitchen with quartz countertops, subway tile backsplash, and matte cabinetry.',
      fixtures: ['Quartz countertop', 'Stainless steel sink & chrome faucet', 'Upper matte cabinets', 'Range & dishwasher'],
      checklistItems: ROOM_CHECKLIST_TEMPLATES.kitchen,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    {
      id: bedroomRoomId,
      propertyId: propId,
      ownerId: uid,
      participantIds: [uid],
      name: 'Master Bedroom',
      roomType: 'bedroom',
      description: 'Primary bedroom with low-pile neutral carpet and double sliding closet doors.',
      fixtures: ['Low-pile neutral carpet', 'Double sliding closet doors', 'Vinyl window & blinds'],
      checklistItems: ROOM_CHECKLIST_TEMPLATES.bedroom,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
  ];

  for (const r of rooms) {
    batch.set(doc(db, 'rooms', r.id), r);
  }

  // Move-in baseline inspection (finalized)
  batch.set(doc(db, 'inspections', moveInId), {
    id: moveInId,
    propertyId: propId,
    ownerId: uid,
    createdBy: uid,
    participantIds: [uid],
    type: 'move_in',
    title: 'Move-In Baseline Inspection (Demo)',
    status: 'finalized',
    version: 1,
    landlordSignedBy: uid,
    landlordSignedAt: new Date(Date.now() - 86400000 * 180).toISOString(),
    verifiedEventAt: new Date(Date.now() - 86400000 * 180).toISOString(),
    summary: 'Clean move-in baseline established across Living Room, Kitchen, and Master Bedroom with verified sharp captures.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Move-out inspection (pending review so user can inspect, run Gemini, comment, dispute & generate PDF)
  batch.set(doc(db, 'inspections', moveOutId), {
    id: moveOutId,
    propertyId: propId,
    ownerId: uid,
    createdBy: uid,
    participantIds: [uid],
    type: 'move_out',
    title: 'Move-Out Condition Inspection (Demo)',
    baselineInspectionId: moveInId,
    status: 'pending_review',
    version: 1,
    summary: 'Move-out comparison detected observable wall cracking and floor scuffing in Living Room, plus a ceiling water stain in Kitchen. Pending landlord-tenant review.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Save seeded demo images
  const imgEntries: Array<{ data: any; roomId: string; inspectionId: string }> = [
    { data: seeded.images.living_before, roomId: livingRoomId, inspectionId: moveInId },
    { data: seeded.images.kitchen_before, roomId: kitchenRoomId, inspectionId: moveInId },
    { data: seeded.images.bedroom_before, roomId: bedroomRoomId, inspectionId: moveInId },
    { data: seeded.images.living_after, roomId: livingRoomId, inspectionId: moveOutId },
    { data: seeded.images.kitchen_after, roomId: kitchenRoomId, inspectionId: moveOutId },
  ];

  for (const entry of imgEntries) {
    batch.set(doc(db, 'inspection_images', entry.data.id), {
      id: entry.data.id,
      propertyId: propId,
      inspectionId: entry.inspectionId,
      roomId: entry.roomId,
      ownerId: uid,
      uploadedBy: uid,
      participantIds: [uid],
      surfaceTag: entry.data.surfaceTag,
      viewpointLabel: entry.data.viewpointLabel,
      fileUrl: entry.data.fileUrl,
      storageKey: entry.data.storageKey,
      sha256: entry.data.sha256,
      dHash: entry.data.dHash,
      mimeType: entry.data.mimeType,
      fileSizeBytes: entry.data.fileSizeBytes,
      width: entry.data.width,
      height: entry.data.height,
      serverUploadedAt: entry.data.serverUploadedAt,
      qualityStatus: entry.data.qualityStatus,
      qualityScore: entry.data.qualityScore,
      blurVariance: entry.data.blurVariance,
      brightnessMean: entry.data.brightnessMean,
      qualityNotes: entry.data.qualityNotes,
      isDuplicate: false,
      createdAt: serverTimestamp(),
    });
  }

  // Save genuine CV-derived demo findings (users can also re-run live Gemini six-seat analysis anytime)
  const f1Id = makeId('fnd_demo');
  const f2Id = makeId('fnd_demo');

  batch.set(doc(db, 'visual_findings', f1Id), {
    id: f1Id,
    propertyId: propId,
    inspectionId: moveOutId,
    roomId: livingRoomId,
    ownerId: uid,
    participantIds: [uid],
    baselineImageId: seeded.images.living_before.id,
    currentImageId: seeded.images.living_after.id,
    heatmapUrl: seeded.comparisons.living.heatmapUrl,
    classification: 'NEW_DAMAGE',
    surface: 'Left Plaster Wall & Oak Flooring',
    observation:
      'Vertical plaster wall fissure and dark horizontal scuff marks are visible along the left wall near the window frame, accompanied by dark surface abrasions across the foreground oak planks not present in the move-in baseline.',
    uncertaintyNote:
      'Camera angle shifted slightly right compared to baseline; run live Gemini Six-Seat Analysis or confirm wall depth in person.',
    confidence: 0.87,
    ssimScore: seeded.comparisons.living.ssimScore,
    alignmentStatus: seeded.comparisons.living.alignmentStatus,
    regions: seeded.comparisons.living.regions,
    auditStatus: 'pass',
    auditNotes: `Verified: references photo ${seeded.images.living_after.id} (SHA-256 ${seeded.images.living_after.sha256.slice(0, 12)}…).`,
    reviewStatus: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'visual_findings', f2Id), {
    id: f2Id,
    propertyId: propId,
    inspectionId: moveOutId,
    roomId: kitchenRoomId,
    ownerId: uid,
    participantIds: [uid],
    baselineImageId: seeded.images.kitchen_before.id,
    currentImageId: seeded.images.kitchen_after.id,
    heatmapUrl: seeded.comparisons.kitchen.heatmapUrl,
    classification: 'NEW_DAMAGE',
    surface: 'Kitchen Ceiling & Sink Backsplash',
    observation:
      'A circular brownish water discoloration stain is visible on the white ceiling surface above the upper cabinets, alongside localized staining on the tile backsplash right of the sink.',
    uncertaintyNote:
      'Overhead plumbing inspection is required to determine moisture source; photographs document visible surface discoloration only.',
    confidence: 0.89,
    ssimScore: seeded.comparisons.kitchen.ssimScore,
    alignmentStatus: seeded.comparisons.kitchen.alignmentStatus,
    regions: seeded.comparisons.kitchen.regions,
    auditStatus: 'pass',
    auditNotes: `Verified: references photo ${seeded.images.kitchen_after.id} (SHA-256 ${seeded.images.kitchen_after.sha256.slice(0, 12)}…).`,
    reviewStatus: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Initial demo comment
  const cmtId = makeId('cmt_demo');
  batch.set(doc(db, 'comments', cmtId), {
    id: cmtId,
    propertyId: propId,
    inspectionId: moveOutId,
    findingId: f2Id,
    ownerId: uid,
    authorId: uid,
    authorName: displayName || 'Property Manager',
    authorRole: 'property_manager',
    participantIds: [uid],
    body: 'Scheduled building plumber check for upper unit drainage pipe to inspect ceiling moisture source before finalizing move-out review.',
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return propId;
}

// ------------------------------------------------------------------
// Production Security Deposit Ledger CRUD (Firestore)
// ------------------------------------------------------------------
export async function createSecurityDepositFirestore(params: {
  property: Property;
  actorUid: string;
  actorName: string;
  leaseReference: string;
  currency: SupportedCurrency;
  monthlyRent: number;
  demandedAmount: number;
  custodyType: DepositCustodyType;
  dueDate?: string;
  tenantName?: string;
  notes?: string;
}): Promise<SecurityDepositLedger> {
  const id = makeId('dep');
  const nowIso = new Date().toISOString();
  const payload = stripUndefined({
    id,
    propertyId: params.property.id,
    ownerId: params.property.ownerId,
    participantIds: params.property.participantIds,
    landlordName: (params.property.landlordName || params.actorName || 'Landlord').slice(0, 120),
    tenantId: params.property.tenantIds[0],
    tenantName: params.tenantName?.trim().slice(0, 120) || params.property.tenantName,
    leaseReference: params.leaseReference.trim().slice(0, 80),
    currency: params.currency,
    monthlyRent: Math.max(0, Number(params.monthlyRent) || 0),
    demandedAmount: Math.max(0, Number(params.demandedAmount) || 0),
    custodyType: params.custodyType,
    status: 'demand_issued' as const,
    demandedAt: nowIso,
    dueDate: params.dueDate || undefined,
    paidAmount: 0,
    deductions: [] as DepositDeductionItem[],
    returnedAmount: 0,
    notes: params.notes?.trim().slice(0, 1200) || undefined,
    isDemo: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'security_deposits', id), payload);
    await appendAuditLog({
      property: params.property,
      actorUid: params.actorUid,
      action: 'DEPOSIT_DEMAND_ISSUED',
      entityType: 'security_deposit',
      entityId: id,
      summary: `Issued ${params.currency} ${params.demandedAmount} deposit demand (${params.leaseReference}).`,
    });
    return payload as unknown as SecurityDepositLedger;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `security_deposits/${id}`);
  }
}

export async function updateSecurityDepositFirestore(
  depositId: string,
  updates: Record<string, unknown>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'security_deposits', depositId), {
      ...stripUndefined(updates),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `security_deposits/${depositId}`);
  }
}

// ------------------------------------------------------------------
// Production Home Insurance Pre-Policy & FNOL Claims (Firestore)
// ------------------------------------------------------------------
export async function createInsuranceClaimFirestore(params: {
  property: Property;
  actorUid: string;
  actorName: string;
  policyNumber: string;
  insurerName: string;
  policyholderName?: string;
  perilType: InsurancePerilType;
  currency: SupportedCurrency;
  coverageLimit: number;
  deductibleAmount: number;
  claimedAmount: number;
  roomId?: string;
  roomLabel?: string;
  prePolicyBaselineImageId?: string;
  prePolicyBaselineUrl?: string;
  fnolImageId?: string;
  fnolImageUrl?: string;
  notes?: string;
}): Promise<InsuranceClaimCase> {
  const id = makeId('clm');
  const nowIso = new Date().toISOString();
  const netEligible = Math.max(
    0,
    Math.min(params.claimedAmount, params.coverageLimit) - params.deductibleAmount,
  );
  const payload = stripUndefined({
    id,
    propertyId: params.property.id,
    ownerId: params.property.ownerId,
    participantIds: params.property.participantIds,
    policyNumber: params.policyNumber.trim().slice(0, 80),
    insurerName: params.insurerName.trim().slice(0, 120),
    policyholderName: (
      params.policyholderName?.trim() ||
      params.property.landlordName ||
      params.actorName ||
      'Policyholder'
    ).slice(0, 120),
    perilType: params.perilType,
    claimStage: params.fnolImageId ? ('fnol_submitted' as const) : ('pre_policy_baseline' as const),
    currency: params.currency,
    coverageLimit: Math.max(0, Number(params.coverageLimit) || 0),
    deductibleAmount: Math.max(0, Number(params.deductibleAmount) || 0),
    claimedAmount: Math.max(0, Number(params.claimedAmount) || 0),
    recommendedPayout: params.fnolImageId ? netEligible : 0,
    incidentDate: nowIso,
    reportedAt: nowIso,
    roomId: params.roomId || undefined,
    roomLabel: params.roomLabel?.trim().slice(0, 120) || undefined,
    prePolicyBaselineImageId: params.prePolicyBaselineImageId || undefined,
    prePolicyBaselineUrl: params.prePolicyBaselineUrl || undefined,
    fnolImageId: params.fnolImageId || undefined,
    fnolImageUrl: params.fnolImageUrl || undefined,
    notes: params.notes?.trim().slice(0, 1200) || undefined,
    isDemo: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'insurance_claims', id), payload);
    await appendAuditLog({
      property: params.property,
      actorUid: params.actorUid,
      action: 'INSURANCE_CLAIM_CREATED',
      entityType: 'insurance_claim',
      entityId: id,
      summary: `Opened FNOL claim ${id} (${params.policyNumber}) for ${params.currency} ${params.claimedAmount}.`,
    });
    return payload as unknown as InsuranceClaimCase;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `insurance_claims/${id}`);
  }
}

export async function updateInsuranceClaimFirestore(
  claimId: string,
  updates: Record<string, unknown>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'insurance_claims', claimId), {
      ...stripUndefined(updates),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `insurance_claims/${claimId}`);
  }
}

// ------------------------------------------------------------------
// Production Payout Accounts (UPI ID & Masked Bank Account) & Rent Ledger
// ------------------------------------------------------------------
export async function upsertPayoutAccountFirestore(params: {
  existingId?: string;
  property: Property;
  userId: string;
  role: 'landlord' | 'tenant' | 'property_manager';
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
  const id = params.existingId || makeId('pay');
  const masked = params.accountNumber ? maskBankAccountNumber(params.accountNumber) : null;
  const cleanIban = params.ibanNumber?.replace(/\s+/g, '').toUpperCase() || undefined;
  const maskedIban = cleanIban
    ? {
        masked: `${cleanIban.slice(0, 4)} •••• •••• ${cleanIban.slice(-4)}`,
        last4: cleanIban.slice(-4),
      }
    : null;
  const cleanUpi = params.upiId?.trim() || undefined;
  const cleanBank = params.bankName?.trim() || undefined;
  const cleanIfsc = params.ifscCode?.trim().toUpperCase() || undefined;
  const cleanSwift = params.swiftBic?.replace(/\s+/g, '').toUpperCase() || undefined;
  const cleanRouting = params.routingNumber?.replace(/\s+/g, '') || undefined;
  const cleanCountry = params.countryCode?.trim().toUpperCase().slice(0, 3) || undefined;

  try {
    if (params.existingId) {
      const updates = stripUndefined({
        accountHolderName: params.accountHolderName.trim().slice(0, 120),
        upiId: cleanUpi,
        bankName: cleanBank,
        accountNumberMasked: masked?.masked,
        accountLast4: masked?.last4 || maskedIban?.last4,
        ifscCode: cleanIfsc,
        ibanMasked: maskedIban?.masked,
        swiftBic: cleanSwift,
        routingNumber: cleanRouting,
        countryCode: cleanCountry,
        currency: params.currency,
        accountType: masked ? params.accountType || 'savings' : undefined,
        preferredMethod: params.preferredMethod,
        verified: true,
        participantIds: params.property.participantIds,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'payout_accounts', id), updates);
      return {
        id,
        userId: params.userId,
        propertyId: params.property.id,
        ownerId: params.property.ownerId,
        participantIds: params.property.participantIds,
        role: params.role,
        accountHolderName: params.accountHolderName.trim().slice(0, 120),
        upiId: cleanUpi,
        bankName: cleanBank,
        accountNumberMasked: masked?.masked,
        accountLast4: masked?.last4 || maskedIban?.last4,
        ifscCode: cleanIfsc,
        ibanMasked: maskedIban?.masked,
        swiftBic: cleanSwift,
        routingNumber: cleanRouting,
        countryCode: cleanCountry,
        currency: params.currency,
        accountType: masked ? params.accountType || 'savings' : undefined,
        preferredMethod: params.preferredMethod,
        verified: true,
      };
    }

    const payload = stripUndefined({
      id,
      userId: params.userId,
      propertyId: params.property.id,
      ownerId: params.property.ownerId,
      participantIds: params.property.participantIds,
      role: params.role,
      accountHolderName: params.accountHolderName.trim().slice(0, 120),
      upiId: cleanUpi,
      bankName: cleanBank,
      accountNumberMasked: masked?.masked,
      accountLast4: masked?.last4 || maskedIban?.last4,
      ifscCode: cleanIfsc,
      ibanMasked: maskedIban?.masked,
      swiftBic: cleanSwift,
      routingNumber: cleanRouting,
      countryCode: cleanCountry,
      currency: params.currency,
      accountType: masked ? params.accountType || 'savings' : undefined,
      preferredMethod: params.preferredMethod,
      verified: true,
      isDemo: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'payout_accounts', id), payload);
    await appendAuditLog({
      property: params.property,
      actorUid: params.userId,
      action: 'PAYOUT_ACCOUNT_SAVED',
      entityType: 'payout_account',
      entityId: id,
      summary: `Saved ${params.role} global payout rail (${cleanUpi || maskedIban?.masked || masked?.masked || params.preferredMethod}).`,
    });
    return payload as unknown as PayoutAccount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payout_accounts/${id}`);
  }
}

export async function createRentTransactionFirestore(params: {
  property: Property;
  actorUid: string;
  actorName: string;
  direction: RentTransactionDirection;
  category: RentTransactionCategory;
  billingPeriod: string;
  currency: SupportedCurrency;
  amountDue: number;
  lateFee: number;
  dueDate?: string;
  paymentMethod?: RentPaymentRail;
  targetUpiId?: string;
  targetBankMasked?: string;
  targetIfsc?: string;
  utrReference?: string;
  notes?: string;
}): Promise<RentTransaction> {
  const id = makeId('rent');
  const nowIso = new Date().toISOString();
  const isOwnerReturn = params.direction === 'owner_to_tenant';
  const paidNow = isOwnerReturn || Boolean(params.utrReference);
  const amountPaid = paidNow ? params.amountDue + params.lateFee : 0;
  const payload = stripUndefined({
    id,
    propertyId: params.property.id,
    ownerId: params.property.ownerId,
    participantIds: params.property.participantIds,
    direction: params.direction,
    category: params.category,
    billingPeriod: params.billingPeriod.trim().slice(0, 40),
    payerUid: isOwnerReturn ? params.actorUid : params.property.tenantIds[0] || params.actorUid,
    payerName: (isOwnerReturn
      ? params.property.landlordName || params.actorName
      : params.property.tenantName || params.actorName
    ).slice(0, 120),
    payeeUid: isOwnerReturn ? params.property.tenantIds[0] : params.property.ownerId,
    payeeName: (isOwnerReturn
      ? params.property.tenantName || 'Tenant'
      : params.property.landlordName || 'Landlord'
    ).slice(0, 120),
    currency: params.currency,
    amountDue: Math.max(0, Number(params.amountDue) || 0),
    amountPaid,
    lateFee: Math.max(0, Number(params.lateFee) || 0),
    status: paidNow ? ('payment_submitted' as const) : ('due' as const),
    paymentMethod: paidNow ? params.paymentMethod || 'upi' : undefined,
    targetUpiId: params.targetUpiId,
    targetBankMasked: params.targetBankMasked,
    targetIfsc: params.targetIfsc,
    utrReference: paidNow ? params.utrReference?.trim().slice(0, 120) : undefined,
    dueDate: params.dueDate || undefined,
    paidAt: paidNow ? nowIso : undefined,
    notes: params.notes?.trim().slice(0, 1200) || undefined,
    isDemo: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'rent_transactions', id), payload);
    await appendAuditLog({
      property: params.property,
      actorUid: params.actorUid,
      action: isOwnerReturn ? 'OWNER_RETURN_RECORDED' : 'RENT_DEMAND_ISSUED',
      entityType: 'rent_transaction',
      entityId: id,
      summary: `${isOwnerReturn ? 'Owner money return' : 'Rent entry'} (${params.billingPeriod}) for ${params.currency} ${params.amountDue}.`,
    });
    return payload as unknown as RentTransaction;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rent_transactions/${id}`);
  }
}

export async function updateRentTransactionFirestore(
  txId: string,
  updates: Record<string, unknown>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'rent_transactions', txId), {
      ...stripUndefined(updates),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rent_transactions/${txId}`);
  }
}

export async function createSupportCaseFirestore(params: {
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
}): Promise<SupportCase> {
  const id = makeId('case');
  const year = new Date().getFullYear();
  const code = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, 'X');
  const caseNumber = `CASE-${year}-${code}`;
  const nowIso = new Date().toISOString();
  const payload = stripUndefined({
    id,
    caseNumber,
    userId: params.userId,
    userName: params.userName.trim().slice(0, 120),
    userEmail: params.userEmail.trim().slice(0, 254),
    contactNumber: params.contactNumber.trim().slice(0, 32),
    preferredChannel: params.preferredChannel,
    category: params.category,
    detectedLanguage: (params.detectedLanguage || 'English').trim().slice(0, 48),
    subject: params.subject.trim().slice(0, 180),
    description: params.description.trim().slice(0, 2000),
    aiSummary: params.aiSummary?.trim().slice(0, 600),
    status: 'open' as const,
    isDemo: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'support_cases', id), payload);
    return {
      ...(payload as unknown as SupportCase),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `support_cases/${id}`);
  }
}

export async function createSupportFeedbackFirestore(params: {
  userId: string;
  userName: string;
  userEmail: string;
  rating: 1 | 2 | 3 | 4 | 5;
  moodLabel: string;
  improvementNote: string;
  category?: SupportCategoryId;
  caseNumber?: string;
}): Promise<SupportFeedback> {
  const id = makeId('sfb');
  const nowIso = new Date().toISOString();
  const payload = stripUndefined({
    id,
    userId: params.userId,
    userName: params.userName.trim().slice(0, 120),
    userEmail: params.userEmail.trim().slice(0, 254),
    rating: params.rating,
    moodLabel: params.moodLabel.trim().slice(0, 80),
    improvementNote: params.improvementNote.trim().slice(0, 1200),
    category: params.category,
    caseNumber: params.caseNumber?.trim().slice(0, 40),
    isDemo: false,
    createdAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'support_feedback', id), payload);
    return {
      ...(payload as unknown as SupportFeedback),
      createdAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `support_feedback/${id}`);
  }
}

export async function verifyPropertyFirestore(params: {
  property: Property;
  actorUid: string;
  actorName: string;
  verificationStatus: NonNullable<Property['verificationStatus']>;
  verificationNote?: string;
  verificationChecklist?: Property['verificationChecklist'];
  name?: string;
  address?: string;
  unitNumber?: string;
  propertyType?: Property['propertyType'];
  country?: string;
  timezone?: string;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const updates = stripUndefined({
    name: params.name?.trim().slice(0, 160),
    address: params.address?.trim().slice(0, 300),
    unitNumber: params.unitNumber !== undefined ? params.unitNumber.trim().slice(0, 40) : undefined,
    propertyType: params.propertyType,
    country: params.country !== undefined ? params.country.trim().slice(0, 80) : undefined,
    timezone: params.timezone !== undefined ? params.timezone.trim().slice(0, 64) : undefined,
    verificationStatus: params.verificationStatus,
    verificationNote: params.verificationNote?.trim().slice(0, 1200),
    verificationChecklist: params.verificationChecklist,
    verifiedByUid: params.actorUid,
    verifiedByName: params.actorName.trim().slice(0, 120),
    verifiedAt: nowIso,
    updatedAt: serverTimestamp(),
  });
  try {
    await updateDoc(doc(db, 'properties', params.property.id), updates);
    await appendAuditLog({
      property: params.property,
      actorUid: params.actorUid,
      action:
        params.verificationStatus === 'verified'
          ? 'ADMIN_PROPERTY_VERIFIED'
          : params.verificationStatus === 'changes_requested'
            ? 'ADMIN_PROPERTY_CHANGES_REQUESTED'
            : params.verificationStatus === 'suspended'
              ? 'ADMIN_PROPERTY_SUSPENDED'
              : 'ADMIN_PROPERTY_RESET_REVIEW',
      entityType: 'property',
      entityId: params.property.id,
      summary: `Admin set ${params.name || params.property.name} verification to ${params.verificationStatus}${
        params.verificationNote ? ` — ${params.verificationNote}` : ''
      }.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `properties/${params.property.id}`);
  }
}

export async function updateSupportCaseAdminFirestore(params: {
  caseId: string;
  status: SupportCase['status'];
  adminResolutionNote?: string;
  resolvedByName: string;
}): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'support_cases', params.caseId),
      stripUndefined({
        status: params.status,
        adminResolutionNote: params.adminResolutionNote?.trim().slice(0, 1500),
        resolvedByName: params.resolvedByName.trim().slice(0, 120),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `support_cases/${params.caseId}`);
  }
}

export type { DepositDeductionCategory };



