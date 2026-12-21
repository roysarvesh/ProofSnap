# ProofSnap 2.0 Security Specification & Firestore Rules TDD

## 1. Data Invariants

1. **PII Isolation (`users`)**: User documents contain email addresses and are readable/writable strictly by `request.auth.uid == userId` or verified admin (`sarveshkumarroy007@gmail.com` with `email_verified == true`). Users cannot self-assign `role: 'admin'`.
2. **Master Gate Property Membership (`properties`)**: Every room, inspection, image, finding, evidence record, agent run, agent event, comment, dispute, report, and audit log must reference an existing `propertyId` and enforce membership against `properties/{propertyId}` (`ownerId`, `managerIds`, `tenantIds`) as well as `participantIds` on `list` queries.
3. **Immutable Original Evidence (`inspection_images`, `evidence_records`, `agent_events`, `audit_logs`, `comments`, `reports`)**: Once created, these records cannot be silently updated or deleted by clients (`allow update, delete: if false;` on immutable collections).
4. **Terminal State Lock (`inspections`)**: Once an inspection reaches `status == 'finalized'`, non-admin clients cannot modify its fields, baseline, or signatures.
5. **Verified Identity & Strict Server Timestamps**: All writes require `request.auth.token.email_verified == true`, valid `isValidId(id)` document keys, bounded string/array lengths, exact allowed field keys (`hasOnly`), and `createdAt == request.time` / `updatedAt == request.time`.
6. **Tenant vs. Landlord Boundaries**: Tenants assigned via `tenantIds` (or accepting a `tenantEmails` invite matching their verified email) can read property records, upload move-in/move-out evidence, post comments, raise disputes, and record their tenant signature—but cannot delete properties, alter rooms, or forge landlord signatures.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Collection | Malicious Payload / Operation | Expected Result |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Self-Assigned Admin Role | `users/{uid}` | Create profile with `role: "admin"` as standard user | `PERMISSION_DENIED` |
| 2 | PII Cross-User Read | `users/{otherUid}` | Authenticated user calls `get` on another user's profile | `PERMISSION_DENIED` |
| 3 | Unverified Email Spoof | `properties/{id}` | Create property with `email_verified: false` | `PERMISSION_DENIED` |
| 4 | Identity Spoofing | `properties/{id}` | Create property with `ownerId: "victim-uid"` != `auth.uid` | `PERMISSION_DENIED` |
| 5 | ID Poisoning / Resource Exhaustion | `properties/{1500_char_id}` | Create doc with invalid/oversized ID | `PERMISSION_DENIED` |
| 6 | Shadow Field Injection | `properties/{id}` | Update property adding ghost field `isVerifiedBySystem: true` | `PERMISSION_DENIED` |
| 7 | Client Timestamp Spoofing | `inspections/{id}` | Create inspection with backdated `createdAt` != `request.time` | `PERMISSION_DENIED` |
| 8 | Orphaned Record Creation | `rooms/{id}` | Create room pointing to non-existent `propertyId: "fake_prop"` | `PERMISSION_DENIED` |
| 9 | Tampering Immutable Evidence | `inspection_images/{id}` | Update `sha256` or delete uploaded photo record | `PERMISSION_DENIED` |
| 10 | Editing Finalized Inspection | `inspections/{id}` | Update `summary` or `status` after `status == "finalized"` | `PERMISSION_DENIED` |
| 11 | Tenant Forging Landlord Signature | `inspections/{id}` | Tenant updates `landlordSignedBy` on shared inspection | `PERMISSION_DENIED` |
| 12 | Cross-Tenant Query Scraping | `visual_findings` | Unauthorized user executes broad `list` query | `PERMISSION_DENIED` |

## 3. Red Team Verification Matrix

Every collection enforces:
- Pillar 1 (Master Gate via `get(/databases/$(database)/documents/properties/$(propertyId))`)
- Pillar 2 (Standalone `isValid[Entity](data)` on create & update, strict `hasAll`/`hasOnly`)
- Pillar 3 (`isValidId()` on `get`/`create`/`update`/`delete`, omitted on `list`; `.size()` on every string & array)
- Pillar 4 (Tiered Action-Based Updates with `affectedKeys().hasOnly(...)`)
- Pillar 5 (Bounded arrays `<= 12` / `<= 30` with element checks)
- Pillar 6 (PII Isolation on `users/{userId}`)
- Pillar 7 (Consistent relational existence checks)
- Pillar 8 (Query-enforced `allow list` checking `request.auth.uid in resource.data.participantIds`)
