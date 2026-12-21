# Six-Seat Bot Team (Antigravity Plugin)

Implements the 6-seat agent architecture, 4-piece plumbing, and 9 token-leak guardrails:

## Seats (`agents/`)
1. **chief** — Front door. Routes requests, never builds, reports in <= 5 lines.
2. **ops** — Head of Operations. Owns the board, playbook, 05:00 standup, and Friday receipts.
3. **checker** — Quality Gate. Independent verification; requires proof before `Done`.
4. **specialist-engineering** — Backend, Frontend/UI, DevOps/Infra, and codebase verification.
5. **specialist-ops-growth** — Support tickets, documentation, research, and content/reports.
6. **misc** — General Desk for one-off tasks; escalates patterns (3+ repeats) to Chief.

## Plumbing (`skills/` + `~/.six-seat-team/`)
- **The Board** (`~/.six-seat-team/board.md`): `Todo`, `Working`, `Blocked`, `Ready for Review`, `Done`.
- **The Clock** (`routine-clock` skill): Scheduled sweeps, nightly audit, 05:00 standup, 08:30 brief.
- **The Gate** (`rules/AGENTS.md`): Undo-cost approval rules (Ask first for external/destructive/prod).
- **The Memory** (`~/.six-seat-team/playbook.md`): General principles, never transcripts; live data is fetched, never remembered.
