# ProofSnap v3.0 — GitHub & External Deployment Artifacts Manifest

This manifest inventories every production asset, deployment descriptor, design token, security schema, and verification pipeline tracked in GitHub so ProofSnap deploys identically on AI Studio, Docker, Render, Cloud Run, Fly.io, or any Node 22 server.

## 1. Static Frontend Media Assets (`public/` -> bundled into `dist/`)
- `public/favicon.ico` — Brand favicon linked in `index.html`.
- `public/assets/images/` (15 JPEG assets) — Editorial hero figure, move-in/move-out before/after inspection photographs, and sample property covers served at `/assets/images/*.jpg` and read by `server/security/evidenceStore.ts`.
- `public/assets/aistudio/` (4 PNG assets) — Snap multilingual customer support mascot portraits served at `/assets/aistudio/*.png`.

## 2. Container, Cloud & CI/CD Deployment Files
- `Dockerfile` — Multi-stage Node 22 production build (`npm ci`, `npm run build`, `NODE_ENV=production tsx server.ts` on port `3000`).
- `.dockerignore` — Keeps container images lean and excludes local secrets and transient data.
- `render.yaml` — One-click Render Blueprint configuration (`PORT=3000`, health check `/api/health`).
- `.github/workflows/ci-deploy.yml` — Automated GitHub Actions workflow verifying `npm run lint`, `npm test`, `npm run build`, `dist/assets/images/*` + `dist/assets/aistudio/*` + `dist/favicon.ico`, uploading the build artifact, and smoke-building the Docker image.
- `.env.example` — Template of server-side environment variables (`GEMINI_API_KEY`, optional `GEMINI_MODEL`, optional `EVIDENCE_SIGNING_SECRET`, `APP_URL`, `STRIPE_SECRET_KEY`/`CFO_KEY`).

## 3. Firebase & Security Artifacts
- `firestore.rules` — Strict role-based and participant-scoped Firestore security rules.
- `firebase-blueprint.json` — Declarative entity schema for ProofSnap Firestore collections.
- `firebase-applet-config.json.example` — Non-secret Firebase web config template (live `firebase-applet-config.json` remains gitignored).

## 4. Multi-Agent Swarm & Core Platform Codebase (`v3.0.0`)
- `server/swarm/agentSwarmEngine.ts` + `server/api/swarmRoutes.ts` — 12-Agent ProofSnap Swarm & Chief Rating-Driven Product Evolution Engine with live adaptive runtime guardrails (`captureSharpnessFloor`, `ssimSensitivityThreshold`, `aiSyntheticHoldThreshold`, `autoZeroNormalWear`, `strictDualSignoffRequired`, `cfoOverdueAlertDays`, `annexureDefaultTtlDays`).
- `server/agents/sixSeatAgents.ts` — Six-seat inspection orchestration wired directly to Chief's live adaptive thresholds.
- `server/cfo/agenticCfoService.ts` — 5-sub-agent Agentic CFO with live Stripe `CFO_KEY` reconciliation.
- `server/support/supportAgentEngine.ts` — Sub-millisecond multilingual Snap support engine + Case ID escalation + 5-star feedback synced to Chief's rating matrix.
- `server/vision/` & `server/trust/` — Deterministic NCC alignment, windowed SSIM, heatmaps, C2PA/EXIF/ELA/AI-synthesis forensics, and SHA-256 hash-chained audit logs.
- `src/pages/SwarmCommandPage.tsx` — Executive Swarm Command & Rating-Driven Evolution UI.

## 5. Verification Commands (Pre-Push & CI)
```bash
npm ci
npm run lint
npm test
npm run build
```
