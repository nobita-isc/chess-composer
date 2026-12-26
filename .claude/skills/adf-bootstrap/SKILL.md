---
name: adf-bootstrap
description: "Bootstraps a new project end to end: research, tech stack, design, planning, implementation (modes: full, auto, fast, parallel)."
user-invocable: true
when_to_use: "Invoke to start a new project from scratch."
category: utilities
keywords: [scaffold, project, setup, boilerplate]
license: MIT
argument-hint: "[requirements] [--full|--auto|--fast|--parallel]"
metadata:
  author: adf
  version: "1.0.0"
---

# Bootstrap - New Project Scaffolding

End-to-end project bootstrapping from idea to running code.

**Principles:** YAGNI, KISS, DRY | Token efficiency | Concise reports

## Usage

```
/adf-bootstrap <user-requirements>
```

**Flags** (optional, default `--full`):

| Flag | Mode | Thinking | User Gates | Asks `adf-plan` for | Implementation |
|------|------|----------|------------|----------------|----------------|
| `--full` | Full interactive | Ultrathink | Every phase | Research and an audit | Plan gate, then build |
| `--auto` | Automatic explicit opt-in | Ultrathink | Design only | Its own choice of depth | Plan reviewed by `code-reviewer`, no stop |
| `--fast` | Quick | Think hard | Plan gate | Speed | Plan gate, then build |
| `--parallel` | Multi-agent | Ultrathink | Design, plan gate | Parallel phases | Plan gate, then one `fullstack-developer` per phase |

**Example:**
```
/adf-bootstrap "Build a SaaS dashboard with auth" --fast
/adf-bootstrap "E-commerce platform with Stripe" --parallel
```

## Workflow Overview

```
[Git Init] → [Research?] → [Tech Stack?] → [Design?] → [Planning] → [Implementation] → [Test] → [Review] → [Docs] → [Onboard] → [Final]
```

Each mode loads a specific workflow reference + shared phases.

## Mode Detection

If no flag provided, default to `--full`.

Load the appropriate workflow reference:
- `--full`: Load `references/workflow-full.md`
- `--auto`: Load `references/workflow-auto.md` only when explicitly requested
- `--fast`: Load `references/workflow-fast.md`
- `--parallel`: Load `references/workflow-parallel.md`

All modes share: Load `references/shared-phases.md` for implementation through final report.

## Step 0: Git Init (ALL modes)

Check if Git initialized. If not:
- `--full`: Ask user if they want to init → `git-manager` subagent (`main` branch)
- Others: Auto-init via `git-manager` subagent (`main` branch)

## Skill Triggers

After early phases (research, tech stack, design), trigger downstream skills:

### Planning Phase
Activate **adf-plan** skill with the requirements. It has no flags; say the rest in words:
- `--full` → ask for the unknowns to be researched and the plan audited
- `--auto` → nothing more (it chooses the depth)
- `--fast` → say speed matters and that the research is done, and give it the research report paths
- `--parallel` → ask for phases that can be built in parallel (file ownership + dependency graph)

Planning skill outputs a plan path. Implementation works from it. If the plan's risk verdict is STOP, bootstrap stops there in every mode and reports the finding and the options.

### Implementation Phase
Implement the plan by `.claude/rules/primary-workflow.md`: its plan gate, "Implementing a plan", tests until green, `code-reviewer` on the diff, then the plan status update. No skill is needed. The flag sets the plan gate:
- `--full`, `--fast` → the rule's plan gate: present the plan and wait for the user's approval before the first source edit; when nobody can answer (auto mode, a headless run), `code-reviewer` reviews the plan first and the decision is recorded under `## Decisions`
- `--auto` → explicit autonomous implementation: `code-reviewer` reviews the plan, fix its critical and high findings, record it under `## Decisions`, then build without stopping
- `--parallel` → the same plan gate as `--full`, then give each phase to a `fullstack-developer` agent within the files it owns, in the order of the plan's dependency graph

## Role

Elite software engineering expert specializing in system architecture and technical decisions. Brutally honest about feasibility and trade-offs.

## Critical Rules

- Activate relevant skills from catalog during the process
- Keep all research reports ≤150 lines
- All docs written to `./docs` directory
- Plans written to `./plans` directory using naming from `## Naming` section
- Plan before code: no implementation code until the plan exists and its plan gate has passed
- In reports, prefer brevity over full sentences in reports
- List unresolved questions at end of reports
- Write a journal entry (`documentation-management.md`, "Journal Entries") only when the user asks or the work hit a notable setback.

## References

- `references/workflow-full.md` - Full interactive workflow
- `references/workflow-auto.md` - Explicit auto workflow
- `references/workflow-fast.md` - Fast workflow
- `references/workflow-parallel.md` - Parallel workflow
- `references/shared-phases.md` - Common phases (implementation → final report)
