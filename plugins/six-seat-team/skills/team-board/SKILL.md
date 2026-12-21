---
name: team-board
description: >-
  Manage the 6-seat team's shared task board (~/.six-seat-team/board.md) and
  structured handoffs between Chief, Ops, Checker, Specialists, and Misc. Use
  when creating, updating, sweeping, or reviewing tasks across seats.
---

# Team Board & Handoff Protocol

Work lives on the board (`~/.six-seat-team/board.md`, or `./board.md` when a project overrides it), never in chat history.

## Allowed Statuses (5 Only)
- `Todo` — Scoped objective with owner and `done when`, not started.
- `Working` — Active owner executing.
- `Blocked` — Waiting on human input, credentials, or failed twice (`checker` escalation).
- `Ready for Review` — Owner finished and attached proof; awaiting `checker`.
- `Done` — Verified by `checker` with proof.

## Structured Handoff Block
Pass work between seats using this exact 7-field handoff instead of forwarding chat transcripts:

```markdown
- **from:** <seat>
- **to:** <seat>
- **objective:** <one sentence + done-when>
- **artifacts:** <file paths / PRs / URLs>
- **decisions:** <key choices made>
- **open questions:** <none or specific blocker>
- **next gate:** <what must pass next (e.g. checker proof / human approval)>
```

## Rules
1. Nothing is `Done` until `checker` moves it to `Done` with recorded proof.
2. Cap any back-and-forth handoff loop at **2 rounds** without progress; on failure #2, set `Blocked` and ping `chief`.
3. Only `ops` edits `~/.six-seat-team/playbook.md`; all other seats read it.
