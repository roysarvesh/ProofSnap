# ProofSnap 2.0 Security & Evidence Integrity

## 1. Evidence Integrity Model

- **Immutable Originals**: Uploaded inspection photos are written exclusively (`wx`) under confined storage paths and never overwritten or altered by AI agents.
- **Cryptographic Hashing**: Every uploaded file receives a server-computed SHA-256 digest plus a 64-bit perceptual dHash for near-duplicate detection. Finalized inspections seal all image digests into an append-only `evidence_records` manifest hash.
- **Timestamp Provenance**: ProofSnap explicitly separates:
  1. `clientCapturedAt` — Unverified client/EXIF metadata (never treated as location or authenticity proof).
  2. `serverUploadedAt` — Server-generated UTC timestamp when bytes are received and hashed.
  3. `verifiedEventAt` — Server-recorded timestamp when an inspection is finalized and sealed.
- **No Unsubstantiated Claims**: ProofSnap does not claim blockchain notarization or automatic courtroom admissibility.

## 2. Application & Database Security

- **Server-Side Secrets**: `GEMINI_API_KEY` and `EVIDENCE_SIGNING_SECRET` remain strictly server-side in `process.env` and are never bundled into browser code.
- **Token Verification**: Backend `/api/*` endpoints verify Firebase ID tokens cryptographically via Google's public JWKS (`jose`), requiring `email_verified === true`.
- **Signed URLs & Path Confinement**: Evidence images, heatmaps, and PDFs are served through expiring HMAC-SHA256 signed URLs verified with `crypto.timingSafeEqual`, and all filesystem paths enforce `path.resolve` + trailing `path.sep` confinement.
- **Eight-Pillar Firestore Security Rules**: Enforced via `firestore.rules` (audited with `@firebase/eslint-plugin-security-rules` and `tests/firestore.rules.test.ts`):
  - Default-deny catch-all rule
  - Strict PII isolation on `users/{userId}`
  - Master Gate membership checks against `properties/{propertyId}`
  - Query-enforced `allow list` rules checking `participantIds`
  - Append-only immutability on `inspection_images`, `evidence_records`, `agent_events`, `comments`, `reports`, and `audit_logs`
  - Terminal lock preventing edits once `inspections/{id}.status == 'finalized'`
  - Strict `request.time` timestamp validation and `hasOnly` key allowlists
