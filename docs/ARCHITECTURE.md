# ProofSnap 2.0 Architecture

## 1. System Overview

ProofSnap 2.0 is a full-stack SaaS platform built with React, TypeScript, Tailwind CSS v4, Express, Firebase Authentication, Cloud Firestore, pure-TypeScript computer vision, and server-side Google Gemini multimodal analysis.

```text
Browser SPA (React + Tailwind CSS v4)
  ├── Firebase Auth (Google Popup + Email/Password)
  ├── Firestore Client SDK (13 scoped collections, Eight-Pillar security rules)
  └── Authenticated Fetch (Authorization: Bearer <Firebase ID Token>)
        │
        ▼
Express Backend (server.ts, Port 3000)
  ├── server/security/authMiddleware.ts      (Google JWKS RS256 token verification)
  ├── server/security/evidenceStore.ts       (Write-once SHA-256 store + HMAC expiring URLs)
  ├── server/vision/qualityAnalyzer.ts       (Laplacian blur, exposure, dHash duplicates)
  ├── server/vision/comparisonEngine.ts      (Luminance norm, NCC alignment, 8x8 SSIM, PNG heatmaps)
  ├── server/vision/geminiAnalyzer.ts        (@google/genai Interactions API, strict JSON Schema)
  ├── server/agents/sixSeatAgents.ts         (Six-seat coordinator, 7-field handoffs, auditor)
  └── server/reports/pdfGenerator.ts         (Multi-page PDFKit reports with embedded evidence)
```

## 2. Architectural Principles

1. **Deterministic-First Cost Guardrail**: Sharpness, exposure, duplicate detection, alignment, SSIM, difference heatmaps, and evidence integrity audits execute deterministically on the server without spending Gemini tokens.
2. **Neutral Evidence Design**: AI outputs document observable physical surfaces and explicitly separate observations from uncertainty. Fault-attribution phrases are stripped and never finalized without human review.
3. **Immutable Evidence Preservation**: Original photographs are stored write-once (`wx`) with SHA-256 hashes and server-generated UTC upload timestamps, distinct from client-supplied EXIF capture times.
4. **Human-in-the-Loop Finalization**: Inspections remain editable only until finalized, at which point a sealed SHA-256 `evidence_records` manifest locks the inspection record.
