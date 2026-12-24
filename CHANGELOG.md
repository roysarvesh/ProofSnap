# Changelog

All notable production releases of **ProofSnap 2.0** are documented in this file.
Versioning follows [Semantic Versioning](https://semver.org/).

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
