---
trigger: model_decision
description: "Use this file when creating plans, changing project documentation, writing a journal entry, or answering how much work something is or when it will be done."
---
# Project Documentation Management

Use this file when creating plans, changing project documentation, writing a journal entry, or answering how much work something is or when it will be done.

## Layout

`docs/` is the project's living truth; `plans/` holds dated working artifacts. Test: when it stops being true, must someone fix it? Yes → `docs/`; no → `plans/`. `docs/README.md` is the map.

- `requirements/`: prd.md, srs.md, brd.md (optional), roadmap.md, usecases/{module}/
- `design/`: design-system/, mockups/{flow}/, wireframes/
- `architecture/`: system-architecture.md, codebase-summary.md, decisions/ (ADRs); in a workspace also system-map.json and services/<name>.md
- `testing/`: testcases/{module}/, test-summary.md, test-config.md, exports/
- `conventions/`: code-standards.md, deployment.md, deployment/<env>.md, glossary.md, `<topic>.md`; each file has a front matter `description:` line and is listed at session start as an index, so read the ones that match the task
- `guides/`: user-facing guides
- Outside `docs/`: `CHANGELOG.md`, `assets/` (generated media), `plans/journals/`

Create a folder only when it has content. Project rules go in `docs/conventions/<topic>.md`.

This list is the one source for the layout. Skills and agents name only the folder they write to and point here; they do not copy the tree. `docs/README.md` is the project's map: who owns each folder and where ambiguous content goes.

## When To Update Docs

Update docs only when the change affects user-visible behavior, setup, commands, architecture, security posture, public contracts, or future maintainer decisions. Never edit `CHANGELOG.md` by hand on a feature branch: `git-flow.cjs changelog --write` writes it on the release branch.

Before updating docs, read the existing document. After updating, verify dates, links, and claims match the actual change.

## Writing project docs

- A first documentation pass (`docs/` means the Docs path from session context, `paths.docs`) writes `docs/requirements/prd.md`, `docs/architecture/codebase-summary.md`, `docs/architecture/system-architecture.md`, `docs/conventions/code-standards.md` (front matter `description`), `docs/conventions/glossary.md` (fill the seeded starter, when it exists, with the terms found in the code, the PRD and the SRS, one meaning each; a project that deleted it or keeps its terms in another file does not get it recreated unasked), `docs/requirements/roadmap.md`, and fills the `docs/README.md` map with what now exists; in a workspace, also `docs/architecture/services/<name>.md` per component via `/adf-workspace` scaffold. Scout the code first; for a large codebase give the `docs-manager` agent the scout reports.
- Deployment docs are written only when they are missing, a deploy-related file changed (pipeline, Dockerfile or compose file, hosting config, migration) or the user asks; otherwise report the `FILL:` lines left and change nothing. When `node .claude/skills/adf-docs/scripts/deploy-docs.cjs detect --json` reports `required: true`, write one file per detected environment with the headings of `.claude/templates/docs/conventions/deployment/staging.md` (`local.md` for a local environment), filled from the repo (CI files, platform config, `.env.example` names, never values). Leave a `FILL:` line only for what the repo cannot answer, with the question. List seeded starters for environments the repo lacks and never delete them unasked; show `dynamic` and `rejected` entries to the user. An index without an Environments table is an old format: offer the migration, do not rewrite it unasked. Then run `deploy-docs.cjs check` (exit 3 = a secret: remove the value, tell the user to rotate it).

## Plan Location

Save plans under `plans/<timestamp>-<descriptive-slug>/`.

Use:

```text
plans/<slug>/
  plan.md
  phase-01-<name>.md
  reports/
```

Keep `plan.md` short: status, phases, dependencies, acceptance criteria, and links to phase files.

Phase files should include only the detail needed to execute safely:

- context links
- requirements
- files to modify/create/delete
- implementation steps
- tests or validation
- risks and rollback notes

## Journal Entries

Write one only when the user asks or the work hit a real setback or a hard decision; routine completions need none. Save it in `plans/journals/` with the `## Naming` pattern, and keep it short: what happened, the cause, the decision and rejected options, the lesson, next steps. State only what was checked; mark anything still unknown (data loss, a backup, a threshold) as open instead of writing it as fact. For a decision record, keep the agreed revisit triggers as they were agreed and label any you add as your own.

## Estimates

When someone asks how much work something is or when it will be done, answer with `size` and `human_effort` (the hours a person spends clarifying, deciding, reviewing and testing) and the unknowns that could grow it. Take them from the plan when one exists. Do not convert those hours into working days, dates or a promise, and do not call them coding hours: agent run time is not the limit, and the team adds its own buffer and sets the date. Sizing rules: `.claude/skills/adf-plan/references/output-standards.md#estimates`.
