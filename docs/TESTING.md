# ProofSnap 2.0 Testing & Validation

## Automated Test Suites

Run all tests locally with:

```bash
npm test
```

### 1. Security Rules Verification (`tests/firestore.rules.test.ts`)
Verifies all 13 collections from `firebase-blueprint.json` are covered in `firestore.rules` and checks structural blocking of all 12 adversarial "Dirty Dozen" payloads (self-assigned admin role, cross-user PII read, unverified email writes, ownerId spoofing, ID poisoning, shadow field injection, client timestamp spoofing, orphaned records, immutable evidence tampering, editing finalized inspections, forging landlord signatures, and unscoped list queries).

### 2. Twelve Evaluation Scenarios (`tests/proofsnap.scenarios.test.ts`)
Exercises the real computer vision pipeline, capture quality analyzer, six-seat runtime orchestrator, neutrality sanitizer, signed file delivery, path confinement, and PDF generator across all 12 Phase 9 scenarios:

1. Clean room with no changes (`SSIM > 0.99`, `0` false diff regions)
2. New wall crack (localized region detection + heatmap PNG)
3. New ceiling water stain (upper-frame localization)
4. Broken window (structural fracture detection)
5. Missing furniture (removed sofa localized on right frame)
6. Existing damage present in both photos (`SSIM > 0.99`, zero false new-damage regions)
7. Different lighting/brightness (luminance normalization prevents false positives)
8. Camera translation shift (NCC registration aligns frame)
9. Blurry photograph (Laplacian variance drop caught deterministically)
10. Duplicate photograph (SHA-256 + dHash detection)
11. Incorrect room pairing (unalignable pair -> `UNCERTAIN` + flagged audit + `0` wasted Gemini calls)
12. Conflicting landlord & tenant observations (fault-language sanitization + disputed multi-page PDF compilation + verified HMAC download URL)
