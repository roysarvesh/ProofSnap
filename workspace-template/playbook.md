# Six-Seat Team Playbook

> **Governance:** All seats read this file. Only `ops` edits it.
> Record general principles, never incident stories. Test: *"Would this rule make sense to someone who was not there?"*

## Core Principles
1. **Verification before Done:** Every code change requires test/build/verify output; every non-code task requires a passed checklist with live sources.
2. **Fetch, Never Remember:** Always re-read live status, pricing, plans, and CI state before acting.
3. **Undo-Cost Gate:** Finish all reversible steps (`research`, `draft`, `stage`) and stop cleanly at the first irreversible action (`send`, `publish`, `buy`, `delete`, `permissions`, `production`).
4. **Handoffs over Transcripts:** Pass `from`, `to`, `objective`, `artifacts`, `decisions`, `open questions`, `next gate`. Cap loops at 2 rounds.
5. **Cheap State Checks:** Fast schedules must check `~/.six-seat-team/routines/state/<name>.txt` first and exit silently on `no_change`.
