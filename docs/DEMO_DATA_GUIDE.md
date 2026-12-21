# ProofSnap 2.0 — Demo Data Guide

This document describes the isolated **Interactive Demo Mode** dataset generated for ProofSnap 2.0. All demo records, user personas, synthetic property photographs, historical timestamps (`Asia/Kolkata`), and sample PDF reports are fictional demonstration artifacts and are strictly separated from production Firebase Authentication accounts and Firestore databases.

---

## 1. Fictional Demo Accounts

Demo Mode uses passwordless, server-issued HMAC-signed bearer tokens (`demo.<payload>.<signature>`) held strictly in browser memory (never persisted in `localStorage` or `sessionStorage`). No production credentials or hardcoded passwords exist.

| Account | Name | Email | Role | UID | Authorized Scope |
|---|---|---|---|---|---|
| Account A | Rahul Sharma | `rahul.manager@proofsnap.demo` | Property Manager | `demo_mgr_rahul` | All 5 properties (`PROP-001`..`PROP-005`) |
| Account B | Ananya Mehta | `ananya.landlord@proofsnap.demo` | Landlord | `demo_lld_ananya` | All 5 properties owned by Ananya Mehta |
| Account C | Arjun Verma | `arjun.tenant@proofsnap.demo` | Tenant | `demo_tnt_arjun` | `PROP-001` (Green Residency) only |
| Account D | Priya Kapoor | `priya.tenant@proofsnap.demo` | Tenant | `demo_tnt_priya` | `PROP-002` (Skyline Heights) only |

Cross-property access attempts (for example, Arjun requesting `PROP-002`) are rejected with HTTP `403 Forbidden` and logged to the hash-chained audit trail as `UNAUTHORIZED_ACCESS_DENIED`.

---

## 2. Seeded Properties & Room Inventories

| Property ID | Name | Location | Type | Occupancy | Landlord | Tenant | Rooms |
|---|---|---|---|---|---|---|---|
| `PROP-001` | Green Residency | Sector 45, Gurugram | 2 BHK apartment | Occupied | Ananya Mehta | Arjun Verma | Living Room, Master Bedroom, Second Bedroom, Kitchen, Master Bathroom, Guest Bathroom, Balcony |
| `PROP-002` | Skyline Heights | Sector 62, Noida | 3 BHK apartment | Occupied | Ananya Mehta | Priya Kapoor | Living Room, Master Bedroom, Second Bedroom, Third Bedroom, Kitchen, Master Bathroom, Second Bathroom, Balcony |
| `PROP-003` | Urban Nest | Dwarka, New Delhi | 1 BHK apartment | Vacant | Ananya Mehta | None | Living Room, Bedroom, Kitchen, Bathroom |
| `PROP-004` | Maple Residency | Indirapuram, Ghaziabad | 2 BHK apartment | Inspection Pending | Ananya Mehta | None | Living Room, Master Bedroom, Second Bedroom, Kitchen, Bathroom, Balcony |
| `PROP-005` | Lakeview Homes | Greater Noida | 3 BHK apartment | Vacant | Ananya Mehta | None | Living Room, Master Bedroom, Second Bedroom, Third Bedroom, Kitchen, Master Bathroom, Second Bathroom, Balcony |

---

## 3. Ten Mock Inspection Scenarios (`Asia/Kolkata` IST · `DEMO DATA`)

1. **`INSP-001` — Perfect Move-In Condition (`PROP-001` Living Room, `01 Oct 2026 10:30 AM IST · DEMO DATA`)**: Clean move-in baseline captured via In-App Camera (`IMG-001`) with `NO_SIGNIFICANT_CHANGE`.
2. **`INSP-002` — Existing Wall Damage (`PROP-001` Living Room, `01 Nov 2026 11:15 AM IST · DEMO DATA`)**: Periodic inspection documenting pre-existing minor wall marks (`IMG-002`).
3. **`INSP-003` — New Wall Crack + Active Dispute (`PROP-001` Living Room, `01 Dec 2026 03:20 PM IST · DEMO DATA`)**: Move-out inspection showing a new diagonal wall crack near the window (`IMG-003` compared to `IMG-001`), CV difference heatmap, tenant/landlord comments, and active dispute `DISP-001`.
4. **`INSP-004` — Water Leakage Stain (`PROP-001` Living Room / Bathroom)**: Moisture staining compared against clean baseline (`IMG-004`, `IMG-008`).
5. **`INSP-005` — Broken Window (`PROP-002` Living Room)**: Cracked living room window pane (`IMG-005`) compared against baseline.
6. **`INSP-006` — Missing Furniture (`PROP-002` Master Bedroom)**: Missing bedroom desk/chair compared to move-in inventory (`IMG-006` vs `IMG-009`).
7. **`INSP-007` — Normal Wear and Tear (`PROP-002` Master Bedroom / Kitchen)**: Minor floor scuffs and cabinet wear classified as `NORMAL_WEAR` / `NEW_DAMAGE` (`IMG-007`, `IMG-010`).
8. **`INSP-008` — Different Lighting Conditions (`PROP-003` Living Room)**: Warm evening lighting vs daylight baseline (`IMG-011`) where luminance-normalized SSIM avoids false-positive damage claims.
9. **`INSP-009` — Blurry Photograph (`PROP-004` Living Room)**: Out-of-focus photograph (`IMG-012`) triggering `retake_required` quality gate and `INSUFFICIENT_INFORMATION` / `UNCERTAIN` handling.
10. **`INSP-010` — Suspected Manipulated Photograph (`PROP-005` Living Room)**: Imported photograph with Adobe Photoshop editing tag, EXIF/upload timestamp conflict, and copy-move cues (`IMG-013`) flagged `MANUAL_REVIEW_REQUIRED` by the Image Trust Analyzer.

---

## 4. Dataset Manifest Directory (`demo_data/`)

Running `npm run seed:demo` (or clicking **Reset Demo** as Manager/Admin) deterministically generates:

```text
demo_data/
  users.json
  properties.json
  rooms.json
  inspections.json
  findings.json
  evidence.json
  comments.json
  disputes.json
  reports.json
  audit_logs.json
  expected_results.json
  images/          # 16 synthetic room photographs (Categories A-J) + 6 CV heatmaps
  reports/         # 10 sample PDFs stamped DEMONSTRATION DATA - NOT A REAL INSPECTION
```

---

## 5. Admin Controls & Separation Guarantees

- **Strict Storage Isolation**: Demo files live strictly under `demo_data/images` and `demo_data/reports` and are served through `demo_image` and `demo_report` HMAC-signed URLs. Real user uploads live under `data/evidence` and `data/reports`.
- **Auth Middleware Separation**: Production Firebase routes (`requireFirebaseAuth`) explicitly reject demo tokens with HTTP `403`.
- **Admin Toggle**: The bootstrapped admin (`sarveshkumarroy007@gmail.com`) can enable or disable Demo Mode at any time via `POST /api/admin/demo-mode` or **Settings -> Demo Sandbox Governance**.
