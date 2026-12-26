---
description: Bootstrap new projects with research, tech stack, design, planning, and implementation
---
# /adf-bootstrap - New Project Scaffolding

$ARGUMENTS

---

## Task

Load and follow the skill definition at `.agent/skills/adf-bootstrap/SKILL.md`.

Pass `$ARGUMENTS` to the skill as the project requirements.

Antigravity: perform the subagent steps (research, design, plan, implement, review) sequentially in this session.

---

## Flags

| Flag | Description |
|------|-------------|
| `--full` | Full interactive, approval at every phase and before `git init` (default) |
| `--auto` | Autonomous, explicit opt-in; approval at design only |
| `--fast` | Skip research, quick path |
| `--parallel` | Multi-agent execution (runs sequentially on Antigravity) |

---

## Notes

- Initializes git first in all modes, then research, tech stack, design, plan, implement.
- Plans with `/adf-plan`, then implements the plan by the rules in `.agent/rules/primary-workflow.md` (tests, a review of the diff, plan status), keeping the mode's approval gates.

---

## Examples

```
/adf-bootstrap a SaaS invoicing app with Next.js and Postgres
/adf-bootstrap --fast CLI tool for log parsing
/adf-bootstrap --auto REST API for a todo app
```
