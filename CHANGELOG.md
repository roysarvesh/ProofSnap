# Changelog

All notable production releases of **ProofSnap 2.0** are documented in this file.
Versioning follows [Semantic Versioning](https://semver.org/).

## [3.1.0] - 2026-12-29

### Added
- **Live Chief × Product Manager × User Upgrade Roundtable:** Added an interactive three-party roundtable engine (`POST /api/v1/swarm/roundtable/turn`) and studio UI on the Agent Swarm page where the Chief Evolution Director actively talks with a realistic User Voice (or live user interjections) and Principal Product Manager Maya Lin, collects 1–5★ scorecards and acceptance criteria, dispatches all 12 specialist agents, and activates real versioned runtime guardrail upgrades live.
- **Continuous Talk-and-Upgrade Loop:** Users can interject directly into the roundtable at any time or toggle autonomous Continuous Talk & Upgrade Mode to run recurring dialogue-and-ship cycles automatically while the Dec 30, 2026 Chief upgrade campaign runs.

## [3.0.0] - 2026-12-25

### Added
- **12-Agent ProofSnap Swarm & Chief Rating-Driven Product Evolution Engine:** Expanded the platform with 12 specialist agents across 4 wings (Forensics & Vision, Legal & Mediation, Financial & Insurance, and Product & Chief Evolution) orchestrated server-side via Gemini Interactions API (`gemini-helium`).
- **Live Scenario Rating Matrix & Adaptive Guardrails:** Aggregates real 1–5★ user ratings from both the Swarm Command workspace and Snap multilingual support feedback, letting the Chief Director dispatch all 12 agents against the lowest-rated scenario and activate live runtime policy upgrades (capture sharpness floor, SSIM sensitivity, AI-synthetic fraud threshold, normal-wear protection, CFO overdue lead time, and annexure TTL) stamped into the SHA-256 hash-chained audit trail.
- **Complete GitHub & External Deployment Artifacts:** Added `.github/workflows/ci-deploy.yml` (automated lint, Vitest, Vite build, `dist/` static asset verification, artifact upload, and Docker smoke build), `docs/GITHUB_ARTIFACTS_MANIFEST.md`, `Dockerfile`, `.dockerignore`, `render.yaml`, and verified all 15 inspection/hero JPEGs, 4 Snap mascot PNGs, and `favicon.ico` in `public/` and `dist/`.

## [2.1.0] - 2026-12-23

### Added
- **Wedge D — Home Insurance Pre-Policy & FNOL Verification:** Four-pillar forensic claim engine (controlled capture, C2PA provenance, EXIF/ELA/copy-move pixel forensics, and luminance-normalized SSIM structural diff heatmaps) with automated SIU fraud-hold triage, adjuster payout decisions, downloadable Carrier Forensic PDF Dossiers, and signed HMAC-SHA256 carrier webhook previews.
- **Wedge B — Security Deposit Ledger & WhatsApp Verification Annexure:** Full transparent deposit tracking (demanded, paid, itemized evidence-linked deductions, and refunded amounts) with HMAC-signed capability-token WhatsApp annexure links requiring no standalone sign-in.
- **Obsidian Noir & Alabaster Design System:** Dual-theme landing experience (`#050506` obsidian canvas + `#D6B26E` champagne gold + `#F6F4EF` alabaster light), Figma Tokens Studio export (`design-tokens/proofsnap.figma-tokens.json`), `Fraunces` + `Plus Jakarta Sans` + `IBM Plex Mono` typography, animated ProofSnap aperture logo, and animated editorial hero copy.
- **Dynamic Command Dashboard:** Real-time property scope filtering, animated KPI counters, interactive portfolio telemetry bars across Evidence, Deposits, and Insurance FNOL, and live searchable inspection status filters.
- **Production Security & Rules:** Hardened Firestore security rules for `security_deposits`, `annexure_links`, and `insurance_claims`, SHA-256 hash-chained audit ledger, short-lived signed download URLs, and zero hardcoded secrets or API keys.

## [2.0.0] - 2026-12-22

### Added
- Core ProofSnap 2.0 platform with Firebase Auth & Firestore persistence, six-seat agentic inspection orchestration powered by Gemini API, immutable evidence uploads with SHA-256 checksums, Image Trust Analyzer, chronological evidence timelines, and downloadable PDF reports.
