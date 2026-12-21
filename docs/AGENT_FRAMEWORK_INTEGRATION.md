# Agent Framework Integration Audit (`six-seat-team-setup` -> ProofSnap 2.0)

## 1. Repository Audit Summary

An audit of the imported `roysarvesh/six-seat-team-setup` repository confirms that it is a **development-time coding-agent plugin and operations harness** for Antigravity, not an executable application runtime SDK.

### Inspected Files Preserved Unmodified
- `/plugins/six-seat-team/plugin.json` — Plugin manifest (`six-seat-team` v1.0.0)
- `/plugins/six-seat-team/rules/AGENTS.md` — Always-on operating rules, undo-cost gates, rungs, board handoff rules, and token guardrails
- `/plugins/six-seat-team/agents/chief.md` — Chief of Staff (Front Door)
- `/plugins/six-seat-team/agents/ops.md` — Head of Operations
- `/plugins/six-seat-team/agents/checker.md` — Quality Gate
- `/plugins/six-seat-team/agents/specialist-engineering.md` — Engineering Specialist
- `/plugins/six-seat-team/agents/specialist-ops-growth.md` — Support, Research & Content Specialist
- `/plugins/six-seat-team/agents/misc.md` — General Desk
- `/plugins/six-seat-team/skills/team-board/SKILL.md` — 5-status Kanban board & 7-field structured handoff protocol
- `/plugins/six-seat-team/skills/cost-audit/SKILL.md` — 9 token-leak guardrails & Friday receipt format
- `/plugins/six-seat-team/skills/routine-clock/SKILL.md` — 4-schedule isolated automation routines
- `/workspace-template/board.md` & `/workspace-template/playbook.md` — Workspace state templates
- `/install.sh` & `/deploy-remote.sh` — Local and SSH installation scripts

All existing framework files and conventions are preserved intact and never overwritten.

---

## 2. Actual Six Seats & Operating Mechanics Identified

| Seat | Role | Tools Declared | Owns | Explicitly Forbidden |
| :--- | :--- | :--- | :--- | :--- |
| **`chief`** | Chief of Staff (Front Door) | `read_file`, `write_file`, `edit_file`, `invoke_subagent`, `send_message`, `manage_task` | Routing, board objectives, `<= 5`-line reports | Building or auditing directly |
| **`ops`** | Head of Operations | `read_file`, `write_file`, `edit_file`, `run_command`, `send_message` | `board.md`, `playbook.md` (sole editor), 05:00 standup, Friday cost receipts | Specialist implementation |
| **`checker`** | Quality Gate | `read_file`, `write_file`, `edit_file`, `run_command`, `send_message` | Independent proof verification (`Ready for Review` -> `Done`), `FAILED / SAW / FIX` feedback | Fixing broken work itself |
| **`specialist-engineering`** | Engineering Specialist | `read_file`, `write_file`, `edit_file`, `run_command`, `search_web`, `send_message` | Backend, Frontend/UI, DevOps/Infra, tests, builds, `./verify check` | Support tickets / general admin |
| **`specialist-ops-growth`** | Support, Research & Content | `read_file`, `write_file`, `edit_file`, `run_command`, `search_web`, `send_message` | Docs, support drafts, sourced research briefs, 3-point Pre-Done Checklist | Production code / external sends |
| **`misc`** | General Desk | `read_file`, `write_file`, `edit_file`, `run_command`, `search_web`, `send_message` | One-off unowned tasks; escalates patterns to `chief` after 3 repeats | Specialist domain work |

### Key Architectural Primitives Extracted
1. **7-Field Structured Handoff (`team-board`)**: `from`, `to`, `objective`, `artifacts`, `decisions`, `open questions`, `next gate` — eliminates chat-transcript bloat between agents.
2. **5-Status Board Machine (`board.md`)**: `Todo` -> `Working` -> `Ready for Review` -> `Done`, plus `Blocked` on missing inputs or 2nd identical failure.
3. **Two-Strike Stop & Escalation (`AGENTS.md`, `checker.md`)**: Cap any agent-to-agent retry loop at **2 rounds** without progress; escalate to `Blocked` and alert the coordinator.
4. **Undo-Cost Gate (`AGENTS.md`)**: Finish all reversible work (`DRAFT` rung) and stop for human approval before irreversible actions (publishing, signing, finalizing, external sharing).
5. **Deterministic-First Cost Guardrail (`cost-audit` Leak #7)**: *"LLM doing a script's job"* — whenever a step produces deterministic outputs, run code/scripts first rather than spending LLM calls.
6. **Model Assignments**: The repository does not hardcode specific LLM model names; seats inherit the host environment's model while minimizing calls via cheap pre-checks and deterministic scripts.

---

## 3. Classification: Development-Time vs. Runtime

- **Development-Time Coding-Agent Harness**: **Yes.** `six-seat-team-setup` organizes how engineering, verification, documentation, and operations work is coordinated during development.
- **Runtime Multi-Agent Orchestration**: **No.** It contains no executable Node.js/TypeScript runtime engine or HTTP APIs.

Accordingly, ProofSnap 2.0 follows Phase 0 Rule 7:
1. We preserve `plugins/six-seat-team/` and `workspace-template/` as the development-time workflow harness.
2. We build a **dedicated server-side TypeScript runtime orchestration layer** under `server/orchestration/` and `server/agents/` that faithfully implements the six-seat architectural contract (structured JSON 7-field handoffs, 5-status execution tracking, two-strike retry cap, deterministic-first cost guardrails, independent verification gate, and human-in-the-loop undo-cost gate).

---

## 4. Seat Mapping: Framework -> ProofSnap 2.0

### A. Development-Time Mapping
- `chief` -> Sprint scoping, architectural coordination, milestone gating
- `ops` -> Schema hygiene, cost/token audits, operational docs
- `specialist-engineering` -> Full-stack React/TypeScript frontend, Express backend, Computer Vision pipeline, Firestore security rules, PDF engine
- `specialist-ops-growth` -> `docs/*` documentation, inspection guidelines, report narrative templates
- `checker` -> Build, ESLint, Firestore rules red-team audit, and test scenario verification
- `misc` -> One-off utility scripts and sample fixture generation

### B. Runtime Multi-Agent Mapping (`server/agents/` & `server/orchestration/`)

| Framework Archetype | ProofSnap Runtime Seat | Execution Mode | Primary Responsibility |
| :--- | :--- | :--- | :--- |
| **`chief` (Coordinator)** | **Agent 1: Inspection Coordinator** | Deterministic state machine | Accepts inspection requests, validates inputs, manages session lifecycle (`Todo -> Working -> Ready for Review -> Done / Blocked`), routes 7-field JSON handoffs, enforces timeouts & max-2 retries |
| **`ops` / Deterministic Pre-Check** | **Agent 2: Capture Quality Agent** | Deterministic CV first (+ optional Gemini fallback only on ambiguous cases) | Evaluates sharpness (Laplacian variance), exposure/brightness histogram, resolution, SHA-256 duplicate detection, checklist completeness, and retake guidance |
| **`specialist-engineering` (Core Analysis)** | **Agent 3: Visual Analysis Agent** | Deterministic CV alignment + SSIM + difference regions -> **Server-side Gemini multimodal analysis** | Aligns image pairs, computes luminance-normalized SSIM and diff bounding boxes, sends pair + CV context to Gemini (`ai.interactions.create`) for structured visual observations |
| **`specialist-ops-growth` (Domain Synthesis)** | **Agent 4: Condition Classification Agent** | Deterministic policy guardrail + Gemini structured classification | Maps visual observations to the 8 canonical condition classes (`NEW_DAMAGE`, `EXISTING_DAMAGE`, `NORMAL_WEAR`, `CLEANLINESS_ISSUE`, `MISSING_ITEM`, `FIXTURE_CHANGE`, `NO_SIGNIFICANT_CHANGE`, `UNCERTAIN`) while stripping fault attribution |
| **`checker` (Independent Quality Gate)** | **Agent 5: Evidence Auditor** | Deterministic audit engine | Verifies every finding cites valid photo IDs, SHA-256 hashes, server timestamps, room/viewpoint pairing, duplicate detection, and flags unsupported or contradictory claims (`PASS` / `FAIL` with `FAILED / SAW / FIX`) |
| **`checker` + `specialist-ops-growth` (Final Gate)** | **Agent 6: Report & Verification Agent** | Deterministic report compiler + verification gate | Compiles approved/unresolved findings into room-wise summaries, verifies zero unsupported claims, generates downloadable PDF evidence reports, and keeps finalization gated on human review |

---

## 5. Cost & Reliability Guardrails Inherited from `cost-audit`

1. **Zero Redundant Gemini Calls**: Image quality metrics, SHA-256 hashing, SSIM, luminance normalization, difference heatmaps, and evidence integrity audits run deterministically in Node/TypeScript without calling Gemini.
2. **Consolidated Multimodal Inference**: Visual analysis and structured condition classification are batched per room image pair using strict JSON schemas via server-side `@google/genai` (`ai.interactions.create`), with configurable model selection (`process.env.GEMINI_MODEL || 'gemini-helium'`).
3. **Immutable Evidence & Audit Trail**: Every seat emits a structured `AgentEvent` and 7-field handoff persisted to `agent_runs` and `agent_events`. No agent may mutate original `inspection_images` or signed `inspections`.
