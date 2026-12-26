---
description: Brainstorm solutions, trade-offs, and technical approaches
---
# /adf-brainstorm - Brainstorm Solutions

$ARGUMENTS

---

## Task

Load and follow `.agent/skills/adf-brainstorm/SKILL.md`. It writes a decision report (architecture, tech stack, feasibility, performance, refactoring) or a feature spec (new feature, product or UX design, unclear requirements), picked from the request.

Pass `$ARGUMENTS` to the skill as the topic or problem description. Antigravity has no subagents: run the skill's research, scout, and planning steps sequentially in this session.

---

## Flags

| Flag | Description |
|------|-------------|
| *(None)* | Default brainstorming mode |
| `--html` | Also write a self-contained editorial HTML report next to the markdown report |
| `--wiki` | Publish reports via `agentwiki` after they exist (optional; skipped when unavailable) |

---

## Examples

```
/adf-brainstorm how to structure the new project architecture   # decision report
/adf-brainstorm --html migrate from MongoDB to PostgreSQL       # decision report + HTML
/adf-brainstorm authentication strategy for mobile app          # decision report
/adf-brainstorm --wiki add team notifications                   # feature spec + wiki publish
```
