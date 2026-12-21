# ProofSnap 2.0 — Image Authenticity & Trust Analyzer

The **ProofSnap Image Trust Analyzer** (`server/trust/imageTrustAnalyzer.ts`) evaluates uploaded photographs for provenance credentials, metadata consistency, and pixel-level manipulation indicators without making overconfident or fabricated claims.

---

## 1. Five Probabilistic Assessment Categories

ProofSnap **never** outputs fabricated authenticity percentages (such as "94% Real" or "99.1% Fake") and never declares an image legally verified solely because no tampering indicators were found. Every image is assigned one of five strictly defined categories:

1. **`VERIFIED_PROVENANCE`**: Cryptographic Content Credentials (C2PA / JUMBF APP11) are present and structurally verified without conflicting manipulation cues.
2. **`INDICATORS_DETECTED`**: One or more metadata signatures (AI generator software, editing tools), EXIF/server timestamp conflicts, or forensic cues (ELA residuals, copy-move patches, quadrant noise variance) were detected.
3. **`NO_KNOWN_INDICATORS`**: No known AI-generation signatures, editing software tags, or manipulation cues were found. This does **not** prove authenticity; sophisticated edits or re-encoding can leave no obvious trace.
4. **`INSUFFICIENT_INFORMATION`**: EXIF metadata is stripped/absent (common after WhatsApp, SMS, or social-media compression) or image resolution/clarity is too low to evaluate reliably. Missing EXIF is **never** treated as proof of fraud.
5. **`MANUAL_REVIEW_REQUIRED`**: High-risk conflicts were detected (e.g., strong copy-move cloning combined with editing software tags or severe timestamp contradictions) requiring independent human review before relying on the image in a dispute.

---

## 2. Detection Signals Inspected

### A. AI-Generation & Content Credentials
- **C2PA / JUMBF (`APP11` JPEG marker & XMP manifests)**: Detects `c2pa` / `jumb` boxes and extracts `claim_generator` strings.
- **Generator Metadata Signatures**: Inspects EXIF `Software`, XMP, and PNG `tEXt`/`iTXt` chunks for known generative tool identifiers (e.g., Midjourney, DALL-E, Stable Diffusion, Firefly, ComfyUI, Imagen, Flux).
- **Watermark Presence Notes**: Records explicit watermark/content-credential hints when embedded in metadata.

### B. Manipulation & Pixel Forensics
- **Error Level Analysis (ELA) Residual Index**: Measures 8×8 block compression variance anomalies across the decoded raster.
- **Copy-Move Block Detector**: Scans 16×16 spatial patches across non-adjacent regions to identify repeated cloned texture blocks.
- **Quadrant Noise Consistency Ratio**: Compares Laplacian high-frequency variance across image quadrants to detect pasted smooth/noisy patches.
- **Editing Software Tags**: Flags image editors (e.g., Adobe Photoshop, GIMP, Lightroom, Affinity Photo, Snapseed, Facetune) in EXIF/XMP/PNG metadata.
- **EXIF Timestamp Conflicts**: Flags claimed EXIF capture times that occur in the future relative to server receipt or show extreme unexplainable anomalies.

### C. EXIF Metadata & Privacy-Safe GPS Policy
- Extracts camera make, model, orientation, resolution, software tag, and claimed `DateTimeOriginal`.
- **Opt-In GPS Policy**: GPS coordinates are **redacted by default** (`gpsStatus: 'redacted_no_consent'`) unless the uploading user explicitly enables opt-in location consent (`includeGpsConsent: true`).

---

## 3. Explicit Detection Limitations

Every Trust Analyzer output includes transparent limitation disclosures:
- Absence of manipulation indicators does not guarantee a photograph is genuine or unaltered.
- Messaging apps, mobile OS exports, and cloud galleries routinely strip EXIF metadata and re-compress JPEGs; stripped metadata alone is not evidence of tampering.
- Claimed EXIF timestamps come from device clocks and can be altered locally; only the ProofSnap server upload timestamp records when the bytes arrived at the server.
- Forensic heuristics (ELA, copy-move, quadrant noise) can produce false positives on uniform painted walls or heavily compressed files and should always be corroborated by human review.
