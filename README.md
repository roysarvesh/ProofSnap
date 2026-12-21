# Six-Seat Bot Team Setup (Antigravity)

Portable Antigravity plugin and operations workspace implementing the **6-seat agent team**, **4-piece plumbing**, and **9 token-leak guardrails** so your coding agent routes cleanly, verifies work with proof before marking `Done`, gates irreversible actions by undo cost, and avoids burning tokens re-reading long chat histories.

---

## Architecture at a Glance

### The 6 Seats (`plugins/six-seat-team/agents/`)

| Seat | Role | Owns | Never Does |
| :--- | :--- | :--- | :--- |
| **`chief`** | Chief of Staff (Front Door) | Routing requests, board objectives, `<= 5`-line reports | Building or editing code directly |
| **`ops`** | Head of Operations | `~/.six-seat-team/board.md`, `playbook.md`, 05:00 standup, Friday receipts | Specialist implementation work |
| **`checker`** | Quality Gate | Independent proof verification (`Ready for Review` -> `Done`) | Fixing broken work itself |
| **`specialist-engineering`** | Engineering Specialist | Backend, Frontend/UI, DevOps/Infra, tests, builds, `./verify check` | Support tickets or general admin |
| **`specialist-ops-growth`** | Support, Research & Content | Support drafts, docs, deep research briefs, sourced reports | Production code or external sends |
| **`misc`** | General Desk | Small one-off tasks; flags `chief` after 3 repeats | Specialist domain work |

### The 4 Pieces of Plumbing
1. **The Board (`~/.six-seat-team/board.md`):** Work lives on the board (`Todo`, `Working`, `Blocked`, `Ready for Review`, `Done`), passed via 7-field handoffs rather than chat transcripts.
2. **The Clock (`routine-clock` skill):** Isolated scheduled runs (`*/30` board sweep, `03:00` nightly audit, `05:00` standup, `08:30` morning brief) that exit silently on `no_change`.
3. **The Gate (`rules/AGENTS.md`):** Stops at the first irreversible action (spending money, permissions/logins, migrations/destructive commands, production deploys, deletes, external messages).
4. **The Memory (`~/.six-seat-team/playbook.md`):** General principles only (edited solely by `ops`). Fast-changing facts (status, price, plan, CI state) are always fetched live.

---

## Installation

### Local Linux
```bash
git clone git@github.com:roysarvesh/six-seat-team-setup.git
cd six-seat-team-setup
chmod +x install.sh
./install.sh
```
This installs the plugin to `~/.gemini/config/plugins/six-seat-team/` and initializes `~/.six-seat-team/` (`board.md`, `playbook.md`, `routines/state/`, `receipts/`) without overwriting existing state unless `--force` is passed.

### Remote Linux (via SSH)
```bash
chmod +x deploy-remote.sh
./deploy-remote.sh user@your-remote-host
```

---

## How to Use the 6 Agents in Antigravity

Once installed, Antigravity automatically discovers `six-seat-team` (manageable at `customization://six-seat-team`).

### 1. Route Through `chief` (Recommended Default)
Give your request to the main chat and ask `chief` to coordinate it:

```text
Route this through chief and put it on the board:
Add rate limiting to the /api/login endpoint and verify with integration tests.
```

**What happens:**
1. `chief` logs the objective on `~/.six-seat-team/board.md` (`Todo` -> `Working`) and delegates to `specialist-engineering`.
2. `specialist-engineering` implements the change, runs tests/linters, and moves the card to `Ready for Review` with proof attached.
3. `checker` evaluates the proof in an independent context:
   - **PASS:** Moves card to `Done` and records what was verified.
   - **FAIL:** Returns card to `Working` with `FAILED` / `SAW` / `FIX`. After 2 identical failures, sets `Blocked` and pings `chief`.
4. `chief` reports back in **5 lines or less** (`Done`, `Waiting`, `Blocked`, `Needs You`).

### 2. Invoke Specific Seats Directly
Address any seat by name for targeted work:

- **Engineering:**
  > *"Have `specialist-engineering` fix the failing build in this repo and attach test output."*
- **Quality Gate:**
  > *"Have `checker` review all `Ready for Review` cards on `~/.six-seat-team/board.md`."*
- **Operations:**
  > *"Have `ops` sweep `~/.six-seat-team/board.md` for stale or blocked cards and update `~/.six-seat-team/playbook.md`."*
- **Support / Research / Content:**
  > *"Have `specialist-ops-growth` draft a reply for ticket #123 using live docs and run the pre-done checklist."*
- **General Desk:**
  > *"Send this to `misc`: clean up the CSV columns in `data.csv`."*

### 3. Use Structured Handoffs (No Transcript Bloat)
Seats pass work using this 7-field handoff instead of forwarding conversation history:

```markdown
- **from:** specialist-engineering
- **to:** checker
- **objective:** Add rate limiting to /api/login (done when unit + integration tests pass)
- **artifacts:** src/middleware/rateLimit.ts, tests/loginRateLimit.test.ts
- **decisions:** Sliding window (10 req/min per IP)
- **open questions:** None
- **next gate:** checker verification -> Done
```

### 4. Activate the 4-Schedule Clock (Isolated Runs)
Use Antigravity's `/schedule` command to run recurring routines in isolated sessions (never inside your main interactive chat):

- **Board Sweep (`*/30` or hourly):** `ops` compares `~/.six-seat-team/board.md` against `~/.six-seat-team/routines/state/board-sweep.txt` and exits silently on `no_change`.
- **Nightly Audit (`03:00`):** `specialist-engineering` checks dead code, build/test health, or bundle regressions and stages draft PRs only.
- **Daily Standup (`05:00`):** `ops` checks `~/.six-seat-team/playbook.md` against open `Working`/`Blocked` cards.
- **Morning Brief (`08:30`):** `chief` sends a `<= 5`-line summary of overdue, blocked, or approval-waiting items (silent if empty).

### 5. Run a 15-Minute Cost & Leak Audit
Ask Antigravity:
> *"Run a 15-minute cost and routine leak audit using the `cost-audit` skill."*

It checks your setup against all 9 token leaks (chatty routine sessions, endless threads, sub-hourly polling without state checks, bot-to-bot loops, LLM doing a script's job, etc.) and classifies routines as `KEEP`, `SLOW DOWN`, `EVENT TRIGGER`, `CHANGE CHECK`, or `RETIRE`.

---

## Rungs & Approval Gates

| Rung | Behavior | Use When |
| :--- | :--- | :--- |
| **`INVESTIGATE`** | Read-only analysis and reporting | Exploring unfamiliar code or live prod incidents |
| **`DRAFT`** *(default)* | Prepares code, PRs, or replies; waits for approval | Standard day-to-day work |
| **`AUTOPILOT`** | Implements, verifies, and ships on green | Well-tested, non-production tasks |
| **`FULL AUTOPILOT`** | Unattended end-to-end execution | Throwaway / sandbox projects only |

---

## Repository Structure
```text
.
├── install.sh                          # Idempotent local/remote installer
├── deploy-remote.sh                    # SSH deployment helper
├── workspace-template/
│   ├── board.md                        # Initial 5-status Kanban board
│   └── playbook.md                     # Core operating principles
└── plugins/six-seat-team/
    ├── plugin.json                     # Antigravity plugin manifest
    ├── rules/AGENTS.md                 # Always-on rules & undo-cost gates
    ├── agents/                         # 6 seat subagent definitions
    └── skills/                         # team-board, cost-audit, routine-clock
```
