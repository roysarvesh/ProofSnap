# ProofSnap 2.0 — Hash-Chained Audit Trail & Anti-Forging Controls

ProofSnap 2.0 maintains an append-only, cryptographically hash-chained audit ledger (`server/trust/auditChain.ts`) to make post-hoc edits, silent deletions, or unauthorized access attempts immediately detectable.

---

## 1. Hash Chain Structure

Every audit event links to the preceding event's SHA-256 digest:

```text
eventHash = SHA-256(canonicalJson({
  id,
  propertyId,
  inspectionId,
  actorUid,
  actorRole,
  action,
  entityType,
  entityId,
  summary,
  createdAt,
  previousEventHash
}))
```

- Event #1 uses `previousEventHash = "0000000000000000000000000000000000000000000000000000000000000000"` (`GENESIS`).
- Any modification, insertion, or removal of a historical entry breaks `verifyAuditChain()`, identifying the exact `brokenAtIndex` and `brokenEventId`.
- Verification is exposed via `GET /api/audit/verify` and displayed live on the **Team & Audit** page.

---

## 2. Audited Security & Evidence Events

- `PHOTO_UPLOADED` — Original upload receipt with SHA-256, capture method, and Image Trust Analyzer category.
- `IMAGE_VERSION_REPLACED` — Non-destructive replacement (`v1 -> v2`) preserving original image bytes and logging the stated reason.
- `IMAGE_DELETE_REJECTED` — Fired whenever any user (tenant, landlord, or manager) calls `DELETE /api/evidence/:imageId`. The server rejects deletion with HTTP `403 Forbidden` and appends the attempted deletion to the ledger.
- `UNAUTHORIZED_ACCESS_DENIED` — Fired when a user attempts to inspect a property or resource outside their authorized roster (HTTP `403 Forbidden`).
- `DISPUTE_RAISED`, `DISPUTE_MANUAL_REVIEW_REQUESTED`, `DISPUTE_RESOLVED` — Neutral dispute lifecycle actions.
- `COMMENT_POSTED`, `FINDING_REVIEWED`, `NEUTRAL_DISPUTE_REPORT_GENERATED`, `INSPECTION_FINALIZED` — Collaboration and sealing events.

---

## 3. Firestore Rules & Backend Enforcement

- **Production Firestore (`firestore.rules`)**:
  - `inspection_images`: `allow update, delete: if false;` (strictly append-only).
  - `evidence_records`, `reports`, `audit_logs`, `comments`, `agent_events`: `allow update, delete: if false;`.
  - `inspections`: `allow delete: if false;` and terminal lock once `status == 'finalized'`.
- **Backend Storage (`server/security/evidenceStore.ts`)**:
  - Path confinement (`path.resolve` + base directory prefix check) prevents directory traversal.
  - Expiring HMAC-SHA256 signed URLs control evidence download access.

---

## 4. Transparent Disclosure of Hash-Chaining Limitations

Hash chaining detects post-hoc tampering of stored audit records within this server ledger, **but does not by itself constitute a legally certified timestamp authority or protect against full database replacement by a privileged infrastructure operator**. For formal legal proceedings, ProofSnap recommends exporting signed PDF reports and externally anchoring the head audit hash or manifest SHA-256 (for example, via RFC 3161 trusted timestamping or independent third-party escrow).
