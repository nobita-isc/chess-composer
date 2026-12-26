---
description: Create implementation plans
---
# /adf-plan - Create Implementation Plans

$ARGUMENTS

---

## Task

Load and follow the skill definition at `.agent/skills/adf-plan/SKILL.md`.

Pass `$ARGUMENTS` to the skill as the task description.

---

## What to say

There are no flags. Describe the work; the skill chooses how deep to plan and says which depth it used. Say in words when you want something else:

| You say | The plan gets |
|---------|---------------|
| "quick" | Light depth, no scope questions |
| "research the library docs first" | Researchers for what the repo cannot show |
| "as thorough as possible" | Research, per-phase scouting, an audit and a validation interview |
| "compare two approaches" | Two options, one chosen |
| "build the parts in parallel" | Phases with file ownership |
| "tests first" | Tests listed before the code they protect, in each phase |
| "no tasks" | No task list |
| "give me the plan as HTML" | A rendered `plan.html` |
| "open an issue for this plan" | A GitHub issue, labelled `ready to review` |
| "publish the plan to the wiki" | The plan on AgentWiki when available |

These words count only when they are about the plan, not about the product ("a quick search box" is a feature).

### Operations

| Operation | Description |
|-----------|-------------|
| `archive` | Write journal entry and archive plans |
| `audit` | Adversarial plan audit |
| `validate` | Critical questions interview |

---

## Examples

```
/adf-plan add user authentication with OAuth2
/adf-plan a quick plan to refactor the database layer
/adf-plan migrate from REST to GraphQL, research the client libraries first
/adf-plan implement real-time notifications, compare two approaches
/adf-plan refactor the auth module, tests first, and give me the plan as HTML
/adf-plan audit
```
