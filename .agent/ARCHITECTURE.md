# Agentic Development Framework — Architecture

> AI-powered development orchestration for building professional software with CLI Coding Agents.

---

## Overview

ADF is a modular framework consisting of:

- **11 Specialist Agents** — Role-based AI personas for development tasks
- **15 Skills** — Domain-specific knowledge modules loaded on-demand
- **7 Workflows** — Slash command procedures
- **6 Rule Sets** — Development behavioral constraints and standards

---

## Directory Structure

```plaintext
.agent/
├── ARCHITECTURE.md          # This file
├── agents/                  # 11 Specialist Agents (symlink → .claude/agents/)
├── skills/                  # 15 Skills (symlink → .claude/skills/)
├── workflows/               # 7 Slash Commands
└── rules/                   # 6 Rule Sets (symlink → .claude/rules/)
```

> **Note:** `agents/`, `skills/`, and `rules/` are symlinks to `.claude/` (`../.claude/<name>`) — single source of truth for both Claude Code and Antigravity.

---

## Agents (11)

Specialist AI personas for different development concerns.

| Agent | Focus | Skills Used |
|-------|-------|-------------|
| `planner` | Research, architecture, implementation plans | adf-plan, adf-brainstorm |
| `researcher` | Technical investigation, best practices | (none; follows stack-docs.md) |
| `fullstack-developer` | Code implementation (backend + frontend) | (none; follows primary-workflow.md) |
| `code-reviewer` | Quality analysis, standards enforcement | adf-code-review |
| `code-simplifier` | Refactoring, clarity, maintainability | adf-code-review |
| `tester` | Test execution, coverage, validation | (none; follows development-rules.md) |
| `debugger` | Root cause analysis, diagnostics | (none; follows development-rules.md) |
| `docs-manager` | Documentation sync and maintenance | (none; follows documentation-management.md) |
| `git-manager` | Commits, PRs, branch management | adf-git |
| `project-manager` | Progress tracking, plan sync-back | adf-plan (task-management), adf-brief |
| `ui-ux-designer` | Interface design, design systems | adf-design-system |

---

## Skills (15)

Modular knowledge domains loaded on-demand based on task context.

> The tables below list core skills. The full set (15) lives in `.claude/skills/*/SKILL.md`.

### Business Analysis & QA

| Skill | Description |
|-------|-------------|
| `adf-specs` | SRS, BRD and use case management (init, analyze, update, brd) |

### Planning & Architecture

| Skill | Description |
|-------|-------------|
| `adf-plan` | Phased implementation plans (depth chosen from the request) |
| `adf-brainstorm` | Decision report or feature spec before planning (--html, --wiki) |

### Testing & Quality

| Skill | Description |
|-------|-------------|
| `adf-code-review` | Evidence-based review of a diff, PR, commit or the codebase; fixes and posts behind the mode gates |
| `adf-quality-gates` | Security & quality gates (secrets, deps, SAST, DAST, coverage, file-size, SonarQube) |

### UI/UX & Design

| Skill | Description |
|-------|-------------|
| `adf-design-system` | Design system documentation and enforcement |
| `adf-tech-graph` | Diagrams: checked SVG/PNG in 8 styles; Mermaid notes |

### DevOps & Infrastructure

| Skill | Description |
|-------|-------------|
| `adf-git` | Conventional commits, PRs, branch management |

---

## Workflows (7)

Slash command procedures. Each proxies to the corresponding ADF skill.

| Command | Description | Skill |
|---------|-------------|-------|
| `/adf-specs` | Requirements analysis, SRS, BRD, use cases | `adf-specs` |
| `/adf-plan` | Create implementation plans | `adf-plan` |
| `/adf-code-review` | Automated code quality analysis | `adf-code-review` |
| `/adf-brainstorm` | Decision report or feature spec | `adf-brainstorm` |
| `/adf-git` | Commits, push, PRs, ship a branch, merge, GitHub Issues and Projects | `adf-git` |
| `/adf-brief` | Handoff report and next steps, or a retro of git metrics | `adf-brief` |
| `/adf-bootstrap` | Scaffold a new project | `adf-bootstrap` |

> **Antigravity:** no Task/Agent tools. Workflows that spawn subagents (`adf-git ship`, `adf-code-review --fix`, `adf-bootstrap`) run those steps sequentially in one session.

---

## Rules (7)

Development behavioral constraints and standards.

| Rule Set | Purpose |
|----------|---------|
| `primary-workflow` | End-to-end development pipeline |
| `development-rules` | Code quality, file naming, modularization |
| `orchestration-protocol` | Agent delegation, sequential/parallel patterns |
| `documentation-management` | Docs structure, update triggers, plan format |
| `review-audit-self-decision` | Self-decision rules for review and audit findings |
| `stack-docs` | Check library and platform APIs against the pinned version's docs |
| `deployment` | Deploy, environment and infrastructure guardrail in `deployment.md` (always on in Antigravity) |

---

## Skill Loading Protocol

```plaintext
User Request → Skill Description Match → Load SKILL.md
                                            ↓
                                    Read references/
                                            ↓
                                    Execute scripts/ (optional)
```

### Skill Structure

```plaintext
skill-name/
├── SKILL.md           # (Required) Metadata & instructions
├── scripts/           # (Optional) Python/Bash helpers
├── references/        # (Optional) Templates, docs, guides
└── assets/            # (Optional) Images, logos
```

---

## Cross-Platform Compatibility

ADF works across multiple AI coding tools:

| Tool | Config Directory | Instruction File | Workflows |
|------|-----------------|------------------|-----------|
| **Claude Code** | `.claude/` | `CLAUDE.md` | Skills (slash commands) |
| **Antigravity** | `.agent/` (symlinked) | `AGENTS.md` | `.agent/workflows/` |
| **Codex** | `.agents/skills` (symlinked), `.codex/agents/` (generated) | `AGENTS.md` | Skills |

Skills, agents, and rules are shared via symlinks — zero duplication.

---

## Statistics

| Metric | Value |
|--------|-------|
| **Total Agents** | 11 |
| **Total Skills** | 15 |
| **Total Workflows** | 7 |
| **Total Rules** | 7 |
| **Platforms** | Claude Code, Antigravity, Codex |
| **Principles** | YAGNI, KISS, DRY |

---

## Quick Reference

| Need | Agent | Skills |
|------|-------|--------|
| Analyze requirements | (main session) | adf-specs |
| Plan a feature | `planner` | adf-plan, adf-brainstorm |
| Build it | `fullstack-developer` | (none; follows primary-workflow.md) |
| Diagnose a bug | `debugger` | (none; follows development-rules.md) |
| Run tests | `tester` | (none; follows development-rules.md) |
| Review code | `code-reviewer` | adf-code-review |
| Design UI | `ui-ux-designer` | adf-design-system |
| Update docs | `docs-manager` | (none; follows documentation-management.md) |
| Ship it | `git-manager` | adf-git |
