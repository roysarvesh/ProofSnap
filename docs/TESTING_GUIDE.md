# ProofSnap 2.0 — Testing & Verification Guide

This guide documents automated and manual verification procedures for ProofSnap 2.0, including the 12 Trust Layer & Demo Data acceptance tests.

---

## 1. Running Automated Tests

```bash
# Re-seed the isolated Demo Mode dataset and 10 sample PDFs
npm run seed:demo

# Run the entire Vitest suite (Firestore rules + CV/Six-Seat scenarios + 12 Trust Layer acceptance tests)
npx vitest run

# Type-check and compile the full application
npm run build
npm run lint
```

---

## 2. Twelve Required Acceptance Tests (`tests/trustLayer.acceptance.test.ts`)

| Test ID | Scenario | Expected Behavior |
|---|---|---|
| **TEST 1** | Normal Smartphone Photo (Camera EXIF, No Editing) | Categorized `NO_KNOWN_INDICATORS`, no fabricated authenticity %, server upload time separated from unverified EXIF capture time. |
| **TEST 2** | AI-Generated Image (Generator Metadata / C2PA Claim) | Categorized `INDICATORS_DETECTED` (or `VERIFIED_PROVENANCE` when signed C2PA present) with explicit generator signature reported. |
| **TEST 3** | Edited Image (Photoshop Software Tag + Copy-Move Clones) | Categorized `MANUAL_REVIEW_REQUIRED` or `INDICATORS_DETECTED` with editing software & copy-move cues recorded. |
| **TEST 4** | Stripped-EXIF Photo (WhatsApp/SMS Re-Compressed) | Categorized `INSUFFICIENT_INFORMATION`, explicitly **not** flagged as fraud, limitation disclosed. |
| **TEST 5** | Modified Future EXIF Timestamp | Timestamp conflict detected (`conflictWarning` populated, `metadataConflictDetected: true`); server upload time remains authoritative. |
| **TEST 6** | Tenant Attempts to Delete Uploaded Evidence | `DELETE /api/evidence/:imageId` returns HTTP `403`, original image preserved, `IMAGE_DELETE_REJECTED` appended to hash-chained audit log. |
| **TEST 7** | Landlord Replaces Photo (Versioned Replacement) | `POST /api/evidence/:imageId/replace` creates `v2` with `parentImageId`, preserves `v1` intact on disk & timeline, logs `IMAGE_VERSION_REPLACED`. |
| **TEST 8** | Tenant Views Historical Move-In Inspections | Arjun Verma (`demo_tnt_arjun`) accesses `PROP-001` Move-In (`INSP-001`), Periodic (`INSP-002`), and Move-Out (`INSP-003`) records chronologically. |
| **TEST 9** | Tenant and Landlord See Identical Finalized Evidence | Comparing `INSP-001` images, SHA-256 hashes, findings, and sealed manifests returned for Arjun Verma and Ananya Mehta confirms exact parity. |
| **TEST 10** | Unauthorized Tenant Access to Unrelated Property | Arjun Verma requesting `PROP-002` (Skyline Heights) receives HTTP `403` and logs `UNAUTHORIZED_ACCESS_DENIED` to the hash-chained audit log. |
| **TEST 11** | Dispute Report Generation (Green Residency Wall Crack) | `POST /api/demo/disputes/DISP-001/report` compiles a neutral PDF stamped `DEMONSTRATION DATA - NOT A REAL INSPECTION` containing move-in vs move-out metadata, both tenant & landlord comments, and full evidence history. |
| **TEST 12** | Synthetic Demo Image & Report Transparency | Every demo image (`IMG-001`..`IMG-016`), inspection (`INSP-001`..`INSP-010`), and sample PDF (`01_...pdf`..`10_...pdf`) carries explicit `DEMO DATA` / `DEMONSTRATION DATA - NOT A REAL INSPECTION` labelling, and audit chain tamper detection immediately catches modified events. |

---

## 3. Manual Browser Walkthrough

1. Open ProofSnap 2.0 and select **Arjun Verma (Tenant)** from the Interactive Demo Mode card.
2. Verify the **Tenant Transparency Dashboard** shows Green Residency (`PROP-001`), preserved Move-In baseline photos, and the active Living Room Wall Crack dispute.
3. Open **Evidence Timeline** -> Green Residency -> Living Room -> test **Full Res**, **Trust & Metadata**, and **Compare Historical Pair** (`IMG-001` vs `IMG-003`).
4. Open **Inspections** -> `INSP-003` -> click **Delete** on a photo to confirm the `403` Protected Evidence Guard, then click **Request Manual Review** and **Generate Neutral Dispute PDF**.
5. Switch persona in the Demo Mode bar to **Ananya Mehta (Landlord)** or **Rahul Sharma (Property Manager)** to verify the **Landlord/Manager Dashboard**, all 5 properties, **Trust Analyzer** alerts (`IMG-013`), **Reports** (10 downloadable sample PDFs), and **Team & Audit** (`VALID` SHA-256 hash chain).
