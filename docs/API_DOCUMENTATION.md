# ProofSnap 2.0 Backend API Documentation

All protected `/api/*` endpoints verify `Authorization: Bearer <Firebase ID Token>` against Google's public JWKS (`RS256`, matching `projectId` and `email_verified === true`).

## Endpoints

- **`GET /api/health`** *(Public)*
  Returns `{ ok, service, configuredModel, geminiConfigured, serverTime }`. Never exposes secrets.

- **`POST /api/evidence/upload`** *(Authenticated, `multipart/form-data`)*
  Accepts `file` (JPEG/PNG, max 15 MB) + metadata (`propertyId`, `inspectionId`, `roomId`, `surfaceTag`, `viewpointLabel`, optional `clientCapturedAt`, `existingHashes`).
  Validates decoded image bytes, computes SHA-256 + dHash, saves immutably, runs deterministic Capture Quality analysis (Laplacian blur variance, exposure, duplicate detection), and returns signed expiring URL + metadata.

- **`POST /api/evidence/seed-demo-assets`** *(Authenticated, JSON)*
  Explicitly triggered only when the user selects "Load Demo Workspace". Copies demo room photographs into the immutable store and computes real SHA-256 hashes, quality scores, SSIM metrics, and difference heatmaps.

- **`POST /api/inspections/analyze`** *(Authenticated, JSON)*
  Executes the Six-Seat Runtime Orchestration pipeline:
  1. Inspection Coordinator (baseline-current pairing)
  2. Capture Quality Agent (deterministic checks + checklist completeness)
  3. Visual Analysis Agent (NCC alignment + luminance-normalized SSIM + heatmap PNG + server-side Gemini multimodal structured JSON)
  4. Condition Classification Agent (8 canonical classes + neutral wording enforcement)
  5. Evidence Auditor (hash, timestamp, room correspondence & claim verification)
  6. Report & Verification Agent (completeness check -> `Ready for Review`)

- **`POST /api/evidence/seal-manifest`** *(Authenticated, JSON)*
  Computes a deterministic SHA-256 manifest hash over sorted image hashes, finding IDs, inspection version, and server UTC timestamp.

- **`POST /api/reports/generate`** *(Authenticated, JSON)*
  Compiles a multi-page PDF report embedding original photographs, comparison photographs, difference heatmaps, comments, disputes, signatures, and SHA-256 manifest. Returns `reportId`, `pdfSha256`, and signed expiring `downloadUrl`.

- **`GET /api/files/:kind?key=...&exp=...&sig=...`** *(HMAC-SHA256 Signed URL)*
  Serves confined `evidence`, `heatmap`, or `report` files only when the HMAC signature matches (`timingSafeEqual`) and `exp` has not elapsed.

- **`POST /api/files/resign`** *(Authenticated, JSON)*
  Issues fresh expiring signed URLs for existing stored evidence or report keys.
