---
trigger: model_decision
description: "Use this file when a task needs an implementation workflow beyond a direct answer."
---
# Primary Workflow

Use this file when a task needs an implementation workflow beyond a direct answer.

## 0. Requirements Analysis (Optional)

For projects that need formal requirements documentation:

- `/adf-specs init`: create initial SRS + use cases from codebase and PRD
- `/adf-specs analyze "feature"`: document new feature requirements
- `/adf-specs update`: sync SRS and use cases with code changes
- Test cases come from the use cases: ask for them directly (conventions in adf-specs)

Skip this step if the project does not need formal BA/QA documentation.

## 1. Classify and size

Before the first edit to any source file, scout the code the request touches and decide what it is (new feature, bug, refactor or chore, question) and its size. The size picks the gate in section 2.

| Size | Signals |
|---|---|
| Small | 1-3 files; no public contract, schema, migration or dependency change |
| Medium | several files or modules, or a contract change with known callers |
| Large | across services or modules, migrations, auth, money or security, a public API |

Size from what the scout finds, not from how short the request is; when unsure, take the larger size, and re-size if the work grows. A request you cannot turn into an expected result, acceptance criteria and an out-of-scope line needs answers first: ask when someone can answer, otherwise decide and record the assumptions in the plan.

Use a skill when the user names it or its `when_to_use` fits the request. Implementing a feature or a plan and fixing a bug need no implementation skill: this file carries them.

## 2. Plan gate

- Small: state a 3-6 bullet plan in the reply, then implement in the same turn. No plan files.
- Medium and large: write the plan with `/adf-plan` before any implementation code. Then, before the first edit to a source file:
  - Someone can answer (strict mode, interactive): present the plan path, size, key decisions and risks, ask for approval (AskUserQuestion, or a question that ends your turn), and stop. Write code only after the user approves.
  - Nobody can answer (auto mode, a headless run): spawn the `code-reviewer` agent on the plan itself, not on code. Give it the plan path and ask it to check the plan against the code: requirements covered, files and contracts right, risks, scope. Edit the plan to fix every critical and high finding, and spawn it again until none is left. Then add a line under the plan's `## Decisions`: `Plan review: <rounds>, <findings fixed>`. Only then edit source files. Writing the plan and going straight to code skips this gate.
- A plan whose risk verdict is STOP is not reviewed at the plan gate and not implemented, in auto mode too: report the finding and its options and stop. Choosing one of the options is the user's call.
- Medium and large, bugs included: after the tests pass, spawn `code-reviewer` on the diff before you report done, and fix its critical and high findings.
- Implementing a plan: read `docs/conventions/code-standards.md` when it exists. Work phase by phase, skip phases whose front matter says `status: completed`, and do only the unchecked `[ ]` items. A phase is done when its `acceptance` commands pass: list them in the reply, then run them. Keep the plan's requirements, `## Decisions` and `## Out of scope`, and give `code-reviewer` the plan path so it checks each requirement. For a parallel plan, give each phase to a `fullstack-developer` agent within the files it owns, in the order of the plan's dependency graph.
- An explicit user instruction ("just code it", "plan only") wins.

## 3. Bugs

- Reproduce the failure or trace the failing path first. Before changing code, state the root cause in the reply with `path:line` references (for example `services/oms/src/orders/order-queries.ts:42`), and fix the cause, not the symptom.
- Search for other code with the same faulty pattern: fix the places inside the reported scope and list the others in the reply.
- Write the regression test first and run it to show it failing; then fix and show it passing (see `development-rules.md`).
- When the trigger cannot be reproduced here (a deploy or restart, production data, a component outside the reported scope), the cause to prove is the defect in the code in scope that turns the reported state into the symptom: reproduce that state in a test and list the unproven trigger as an open question. Nobody can answer (auto mode): fix that defect, do not stop at the diagnosis. Someone can answer (strict mode): present the diagnosis and the proposed fix and ask before changing code.
- A medium or large bug goes through the plan gate (section 2) once the cause is known: the plan states the cause with its `path:line`, the fix, the regression test and what stays out of scope.
- Stay inside the reported scope: report nearby problems instead of fixing them. If the root cause needs a schema or contract change, re-size the task as medium.
- For a non-obvious cause, `debugger` diagnoses first.

## 4. Verify

- Run focused tests for touched behavior.
- Broaden to lint, typecheck, build, or integration tests when shared contracts changed.
- Fix regressions instead of weakening tests.

## 5. Review and Explain

- Use a reviewer or review skill for high-risk, cross-module, or public-contract changes.
- Update docs per `documentation-management.md`.
- Explain the result plainly in text; when a diagram helps with a complex workflow or architecture, write a Mermaid block, or use `/adf-tech-graph` for a rendered SVG/PNG.

## ADF Delegation

Small, focused changes need no subagents: test and review inline. When the work is substantial (multi-file, cross-module, risky), delegate in this order:

- After implementation, `tester` runs tests. Fix failures and repeat until green.
- Then `code-reviewer` reviews the tested code.
- Then, only if user-visible behavior or architecture changed, `docs-manager` updates `./docs`.
- If a plan exists, update its status inline: set `status: completed` in each finished phase's front matter, tick its done `[ ]` items to `[x]`, update its row in the `plan.md` phases table (and `plan.md` `status` once every phase is done), mark its session tasks complete, then run `node .claude/skills/adf-plan/scripts/plan-phases.cjs --check <plan-dir>`. Spawn `project-manager` only for a status report or handoff the user asks for.
- `git-manager` commits only when the user asks.
- For non-obvious bugs or CI failures, `debugger` diagnoses first, then fix and re-run `tester`.
