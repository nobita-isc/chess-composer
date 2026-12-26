---
description: Project brief from git and plans - handoff with ranked next steps, or a retro of git metrics over a timeframe
---
# /adf-brief - Handoff or Retrospective

$ARGUMENTS

---

## Task

Load and follow the skill definition at `.agent/skills/adf-brief/SKILL.md`.

Pass `$ARGUMENTS` to the skill: `retro` and its timeframe and flags select the retro; anything else is the focus of the handoff.

---

## Flags

| Flag | Description |
|------|-------------|
| `--fetch` | Handoff: refresh remote refs before scanning |
| `retro [timeframe]` | Retro over `7d` (default), `2w`, `1m`, `sprint` or `YYYY-MM-DD:YYYY-MM-DD` |
| `--compare` | Retro: compare against the preceding equal-length period |
| `--team` | Retro: break down metrics per author |
| `--issues` | Retro: count GitHub issues opened and closed (needs `gh`) |
| `--format html\|md` | Retro: report format (default `md`; `html` is self-contained) |

---

## Notes

- Read-only: scans Git branches, remote refs, worktrees, plans, roadmap docs and git history. The retro report is the only file written (`plans/reports/`).
- Handoff: a short report with checkbox progress and priority-ranked next steps with rationale. Use at end of session, in a fresh worktree, or on a detached checkout.
- Retro: every metric comes from the scanner script; missing data shows as `N/A`.

---

## Examples

```
/adf-brief
/adf-brief focus on the migration plan
/adf-brief retro 2w --compare
/adf-brief retro sprint --team --format html
```
