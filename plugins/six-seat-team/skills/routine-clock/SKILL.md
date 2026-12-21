---
name: routine-clock
description: >-
  Configure and run the 6-seat team's scheduled routines (board sweep, nightly
  audit, 05:00 standup, 08:30 morning brief) in isolated Antigravity automations
  with silent no-change behavior.
---

# The Clock (Scheduled Routines)

Build routines in strict order: **do it by hand -> get a reliable result -> save it as a skill -> give it a schedule**.

## Recommended 4-Schedule Clock
1. **Board Sweep (`*/30 * * * *` or hourly)** — `ops` checks `~/.six-seat-team/board.md` + CI/review state against `~/.six-seat-team/routines/state/board-sweep.txt`. Silent if `no_change`.
2. **Nightly Engineering Audit (`0 3 * * *`)** — `specialist-engineering` checks dead code, build/test health, or bundle regressions; prepares small draft PRs with proof (never merges).
3. **Daily Standup (`0 5 * * *`)** — `ops` reviews `~/.six-seat-team/playbook.md` against `Working`/`Blocked` cards and updates the board.
4. **Morning Brief (`30 8 * * *`)** — `chief` sends one <= 5-line brief: overdue items, blocked cards, and items waiting on user approval. Silent if all three are empty.

## Routine Frame & Guardrails
- **Isolated context:** Run each routine in its own scheduled automation (use `/schedule` or the `automation` skill), never inside a long interactive chat.
- **No-change exit:** Always compare a cheap signal against `~/.six-seat-team/routines/state/<name>.txt` first. If unchanged, stop silently.
- **3 a.m. approval trap:** Background approvals expire quickly. Never schedule an irreversible action at night—stop at `DRAFT` (`Ready for Review`) and wait for morning approval.
