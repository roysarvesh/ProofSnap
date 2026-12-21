# ProofSnap 2.0 — Evidence Provenance & Capture Transparency

ProofSnap 2.0 distinguishes **how** a photograph was captured and **where** every timestamp originated so landlords, tenants, property managers, and independent reviewers can assess evidence reliability transparently.

---

## 1. Two Capture Methods

### Method A: In-App Camera Capture (`in_app_camera`)
- Captured directly inside the ProofSnap inspection workspace using the device camera stream (`getUserMedia` / `capture="environment"`).
- Immediately hashed (`SHA-256` + 64-bit perceptual `dHash`) upon receipt by the server and stamped with the authoritative server upload timestamp.
- Carries stronger chain-of-custody provenance than an imported gallery image because it originates directly inside an active inspection session.
- *Limitation*: Browser camera capture reduces casual gallery-file substitution, but does not provide hardware-backed TEE attestation against photographing a secondary display.

### Method B: Imported Photograph (`imported_photo`)
- Uploaded from an existing local file or device gallery.
- Explicitly labelled **`Imported Photograph`** across the Evidence Timeline, Inspection Gallery, Image Trust Analyzer, and PDF reports.
- EXIF capture timestamps from imported files are displayed strictly as **Claimed Capture Time (Unverified)** and never promoted to verified provenance time.

---

## 2. Strict Separation of Four Timestamp Fields

ProofSnap never merges client metadata with server time. Every evidence record separates:

| Timestamp Field | Source | Verification Status |
|---|---|---|
| **Claimed EXIF Capture Time** | Embedded EXIF `DateTimeOriginal` inside the image file | **Unverified** (device clock or editable metadata) |
| **Device-Provided Time** | Browser `File.lastModified` / client clock at submission | **Unverified** (client-controlled) |
| **Server Upload Time** | Authoritative UTC clock on the ProofSnap backend at upload | **Server-Recorded** (immutable once hashed) |
| **Verified Provenance Time** | Validated cryptographic C2PA credential or sealed event record | **Verified** only when cryptographically backed |

All demonstration dates in Demo Mode are rendered in `Asia/Kolkata` (IST) and explicitly suffixed with **`DEMO DATA`**. Real user uploads are never assigned synthetic historical timestamps.

---

## 3. Non-Destructive Evidence Versioning & Chronological Timeline

- **Original Uploads Preserved Verbatim**: ProofSnap never overwrites or deletes an uploaded photograph.
- **Versioned Replacement (`POST /api/evidence/:imageId/replace`)**: When a clearer retake is required, a new version (`v2`, `v3`, ...) is appended with `parentImageId`, `version`, and a mandatory `replacementReason`. The original `v1` photograph remains accessible on the Property Evidence Timeline marked `Superseded by <newId> (Original preserved)`.
- **Shared Chronological Timeline**: Both landlords and tenants view the identical chronological progression (`Move-In -> Periodic -> Move-Out`), with full-resolution lightbox inspection, original file download, JSON timeline export, and on-demand **Compare Any Two Historical Photographs** (side-by-side slider + luminance-normalized SSIM heatmap).
