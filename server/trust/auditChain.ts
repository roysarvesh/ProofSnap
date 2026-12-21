import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AuditChainVerification, AuditLog, UserRole } from '../../src/types/domain';
import { resolveConfinedPath } from '../security/evidenceStore';

const GENESIS_HASH = '0'.repeat(64);
const AUDIT_DIR = path.resolve(process.cwd(), 'data', 'audit');

export const AUDIT_CHAIN_DISCLOSURE =
  'Hash chaining links every recorded audit event to its predecessor via SHA-256 to make post-hoc edits detectable. Hash chaining alone does not establish legal authenticity or prevent a privileged backend administrator with full host access from altering the entire store; pair with immutable off-host backups and role-based access controls.';

export type AuditEventAction =
  | 'IMAGE_UPLOAD'
  | 'IMAGE_REPLACEMENT_VERSIONED'
  | 'IMAGE_DELETE_REJECTED'
  | 'IMAGE_METADATA_UPDATE'
  | 'TRUST_ANALYSIS'
  | 'AI_ANALYSIS'
  | 'HUMAN_REVIEW'
  | 'COMMENT_ADDED'
  | 'DISPUTE_CREATED'
  | 'DISPUTE_UPDATED'
  | 'REPORT_GENERATED'
  | 'REPORT_FINALIZED'
  | 'UNAUTHORIZED_ACCESS_DENIED';

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function computeCanonicalEventHashes(params: {
  id: string;
  userId: string;
  propertyId: string;
  inspectionId?: string;
  evidenceId?: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  serverTimestamp: string;
  previousEventId: string;
  previousEventHash: string;
}): { payloadHash: string; eventHash: string } {
  const canonicalPayload = JSON.stringify({
    propertyId: params.propertyId,
    inspectionId: params.inspectionId ?? null,
    evidenceId: params.evidenceId ?? null,
    userId: params.userId,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    summary: params.summary,
  });
  const payloadHash = sha256Hex(canonicalPayload);
  const eventHash = sha256Hex(
    JSON.stringify({
      id: params.id,
      serverTimestamp: params.serverTimestamp,
      previousEventId: params.previousEventId,
      previousEventHash: params.previousEventHash,
      payloadHash,
    }),
  );
  return { payloadHash, eventHash };
}

export function createHashChainedEvent(
  chain: AuditLog[],
  input: {
    id?: string;
    propertyId: string;
    inspectionId?: string;
    evidenceId?: string;
    ownerId: string;
    actorUid: string;
    actorName?: string;
    actorRole?: UserRole;
    participantIds: string[];
    action: AuditEventAction | string;
    entityType: string;
    entityId: string;
    summary: string;
    serverTimestamp?: string;
  },
): AuditLog {
  const prev = chain.length > 0 ? chain[chain.length - 1] : undefined;
  const previousEventId = prev?.id ?? 'GENESIS';
  const previousEventHash = prev?.eventHash ?? GENESIS_HASH;
  const id = input.id ?? `aud_${crypto.randomBytes(6).toString('hex')}`;
  const serverTimestamp = input.serverTimestamp ?? new Date().toISOString();

  const { payloadHash, eventHash } = computeCanonicalEventHashes({
    id,
    userId: input.actorUid,
    propertyId: input.propertyId,
    inspectionId: input.inspectionId,
    evidenceId: input.evidenceId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    summary: input.summary,
    serverTimestamp,
    previousEventId,
    previousEventHash,
  });

  const entry: AuditLog = {
    id,
    propertyId: input.propertyId,
    inspectionId: input.inspectionId,
    evidenceId: input.evidenceId,
    ownerId: input.ownerId,
    actorUid: input.actorUid,
    actorName: input.actorName,
    actorRole: input.actorRole,
    participantIds: input.participantIds,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    summary: input.summary,
    previousEventId,
    previousEventHash,
    payloadHash,
    eventHash,
    createdAt: serverTimestamp,
  };

  chain.push(entry);
  return entry;
}

export function verifyAuditChain(chain: AuditLog[]): AuditChainVerification {
  let expectedPrevId = 'GENESIS';
  let expectedPrevHash = GENESIS_HASH;

  for (const entry of chain) {
    const serverTimestamp = typeof entry.createdAt === 'string' ? entry.createdAt : '';
    const { payloadHash, eventHash } = computeCanonicalEventHashes({
      id: entry.id,
      userId: entry.actorUid,
      propertyId: entry.propertyId,
      inspectionId: entry.inspectionId,
      evidenceId: entry.evidenceId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      summary: entry.summary,
      serverTimestamp,
      previousEventId: expectedPrevId,
      previousEventHash: expectedPrevHash,
    });

    if (
      entry.previousEventId !== expectedPrevId ||
      entry.previousEventHash !== expectedPrevHash ||
      entry.payloadHash !== payloadHash ||
      entry.eventHash !== eventHash
    ) {
      return {
        valid: false,
        totalEvents: chain.length,
        headHash: chain[chain.length - 1]?.eventHash ?? GENESIS_HASH,
        brokenAtEventId: entry.id,
        disclosure: AUDIT_CHAIN_DISCLOSURE,
      };
    }

    expectedPrevId = entry.id;
    expectedPrevHash = eventHash;
  }

  return {
    valid: true,
    totalEvents: chain.length,
    headHash: expectedPrevHash,
    disclosure: AUDIT_CHAIN_DISCLOSURE,
  };
}

/**
 * Persisted append-only server ledger for production API actions (separate from demo_data).
 */
function getLedgerFilePath(scope: 'production' | 'demo'): string {
  fs.mkdirSync(AUDIT_DIR, { recursive: true });
  return resolveConfinedPath(AUDIT_DIR, `${scope}_audit_chain.json`);
}

export function readServerAuditChain(scope: 'production' | 'demo'): AuditLog[] {
  const filePath = getLedgerFilePath(scope);
  if (!fs.existsSync(filePath)) return [];
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as AuditLog[];
  } catch {
    return [];
  }
}

export function appendServerAuditEvent(
  scope: 'production' | 'demo',
  input: Parameters<typeof createHashChainedEvent>[1],
): AuditLog {
  const chain = readServerAuditChain(scope);
  const entry = createHashChainedEvent(chain, input);
  const filePath = getLedgerFilePath(scope);
  fs.writeFileSync(filePath, JSON.stringify(chain, null, 2), 'utf8');
  return entry;
}
