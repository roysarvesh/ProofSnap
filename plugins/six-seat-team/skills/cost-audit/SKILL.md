---
name: cost-audit
description: >-
  Run a 15-minute token/cost and 9-leak audit on agent routines, schedules,
  chats, and skills, and implement cheap state-check gates. Use when the user
  asks to audit usage, cut token burn, or review routines.
---

# 15-Minute Cost & Leak Audit

Token burn = `WAKE-UPS × RE-READS`. Most waste comes from routines re-reading long chat histories or polling when nothing changed.

## The 9 Leaks Checklist
1. **Routines on a chatty session:** Move recurring routines into isolated scheduled runs (`schedule` / `automation`), never on your main interactive conversation.
2. **Endless conversations:** Before starting a fresh session when context grows large, save a <= 10-line summary to `~/.six-seat-team/handoff-summary.md` (what we did, decisions, file names, next step) and start a new conversation.
3. **Too-frequent clock:** Avoid sub-hourly polling without a cheap pre-check. Prefer event triggers or <= 2x/day schedules.
4. **No cheap pre-check:** Before running a full routine, check one cheap signal against `~/.six-seat-team/routines/state/<name>.txt`:
   - Read only the status field / latest commit / item count / timestamp.
   - If it matches the saved value, log `no_change` and **stop immediately**—do not open anything else or "take a quick look around".
   - If it changed, save the new value and run the job.
5. **Bot-to-bot chatter:** Use `chief` + `board.md` handoffs instead of group-chat loops. Cap handoffs at 2 rounds.
6. **Broad listeners & vague asks:** Filter triggers narrowly (e.g., `#deploys` + `FAILED`) and pass exact IDs/paths. Use connectors/APIs before browser automation.
7. **LLM doing a script's job:** If a step produces the same deterministic output every time, write a script once and have the agent read its short summary.
8. **Seats that should be skills:** Keep a dedicated agent seat only if it needs its own domain memory/context; otherwise make it a `SKILL.md`.
9. **Double charges:** Do not message a routine mid-run or run redundant manual + scheduled executions.

## Audit Output Format (Friday Receipt)
For each routine, inspect and classify as `KEEP`, `SLOW DOWN`, `EVENT TRIGGER`, `CHANGE CHECK`, or `RETIRE`:
- Frequency & useful-run ratio
- Whether a cheap state check (`routines/state/<name>.txt`) or script can replace reasoning
- Verified facts vs. estimated savings
- **Do not modify schedules or delete routines until the user approves.**
