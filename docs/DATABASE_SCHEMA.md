# ProofSnap 2.0 Database Schema (`firebase-blueprint.json`)

ProofSnap 2.0 uses Cloud Firestore (`firestoreDatabaseId` configured in `firebase-applet-config.json`) with 13 structured collections synchronized against `firebase-blueprint.json` and enforced by `firestore.rules`.

| Collection | Mutability | Access Boundary | Purpose |
| :--- | :--- | :--- | :--- |
| `users/{userId}` | Owner/Admin | Owner or Admin only (PII isolated) | User role (`landlord`, `tenant`, `property_manager`, `admin`), display name, organization |
| `properties/{propertyId}` | Owner/Manager + Invited Tenant claim | `ownerId`, `managerIds`, `tenantIds`, `participantIds`, `tenantEmails` | Master access source of truth for rental units |
| `rooms/{roomId}` | Owner/Manager | Property members | Room metadata, registered fixtures, capture checklists |
| `inspections/{inspectionId}` | Locked once `status == 'finalized'` | Property members (tiered landlord vs tenant update actions) | Move-in, periodic, maintenance, and move-out sessions |
| `inspection_images/{imageId}` | **Append-only** | Property members | SHA-256 hash, dHash, signed URL, server upload time, quality metrics |
| `visual_findings/{findingId}` | Review status only (pre-finalization) | Property members | SSIM, alignment, diff regions, classification, observation, audit status |
| `evidence_records/{recordId}` | **Append-only** | Property members | Sealed SHA-256 manifest snapshots for finalized inspections |
| `agent_runs/{runId}` | Locked once `boardStatus == 'Done'` | Property members / Admin | Six-seat execution duration, model used, Gemini calls, retries, seat statuses |
| `agent_events/{eventId}` | **Append-only** | Property members / Admin | Per-seat 7-field handoff events and execution summaries |
| `comments/{commentId}` | **Append-only** | Property members | Landlord, manager, and tenant collaboration notes |
| `disputes/{disputeId}` | Locked once `status == 'resolved'` | Property members | Disputed findings with resolution tracking |
| `reports/{reportId}` | **Append-only** | Property members | Verified PDF reports with PDF SHA-256 and share expiry |
| `audit_logs/{logId}` | **Append-only** | Property members | End-to-end evidence integrity and review audit log |
