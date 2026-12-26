---
name: adf-workspace
description: "Sets up and checks a multi-repo workspace or polyglot monorepo: workspace manifest, ignore blocks, system map, cloning member repos, and scope and drift checks."
user-invocable: true
when_to_use: "Invoke when a project is a set of independent repos under services/, apps/, contracts/ or infra/, when a new machine needs the member repos cloned, or when the workspace manifest or system map needs writing or checking."
category: dev-tools
keywords: [workspace, multi-repo, monorepo, manifest, system-map, bootstrap, members, contracts]
argument-hint: "init|check|bootstrap|seed-map|scope|scaffold|drift|repos|pr-links|sync|attach"
metadata:
  author: adf
  version: "1.0.0"
---

# Workspace

A workspace is a small git repo (manifest, `CLAUDE.md`, `.claude/`, `docs/`, `plans/`) whose members are independent, gitignored clones under role dirs. File formats and rules: `references/workspace-files.md`.

Run: `node .claude/skills/adf-workspace/scripts/workspace.cjs <command> [options]`. Common options: `--json` (one JSON object on stdout, errors included), `--dry-run`, `--yes`, `--cwd <dir>`. The script's usage text lists every flag.

| Command | Use when / does |
|---|---|
| `init [--workspace] [--add-member <path>=<repo>,...] [--org a,b] [--archetype <id>]` | Write the manifest, ignore blocks, `bootstrap.sh`, map and contracts policy. Workspace mode when role dirs hold repos, else monorepo mode (map only). `--add-member` lists members not cloned yet. `org` comes from `--org`, then origins, then the existing map; it is the trusted-owner list. A map placed by `path` is converted to member placement (rules in the reference). |
| `check` | Validate manifest, map, join, members, ignore rules and blocks; exit 1 on errors. |
| `bootstrap [--only a,b] [--pull] [--allow-local] [--protocol ssh\|https\|auto]` | Clone missing members. A local repo clones without `--allow-local` only when the workspace repo has no remote. |
| `seed-map [--merge] [--archetype <id>]` | Build the map; without `--merge` it refuses to replace one. `consumes` come from git pins and, in a monorepo, relative paths and local packages. `calls` are never inferred: add them by hand. |
| `scope [--plan <dir>] [--paths a,b] [--write-settings\|--clear-settings]` | Show the scope of a plan or paths and what to load. Exits 1 when an entry is not a path, component name or contract id, or the list passes 50 entries. |
| `scaffold [<component>] [--only agents-md\|claude-md\|service-docs]` | Write a missing `AGENTS.md`/`CLAUDE.md` per component and its service doc. |
| `drift [--fail-on a,b] [--allow-missing]` | Report the ref each consumer pins per contract; local files only. |
| `repos [--plan <dir> \| --paths a,b \| --changed]` | Per-repo branch, changes, upstream and PR base; used to commit per member. |
| `pr-links --branch <b> [--write]` | List the open same-repo PRs of a branch (needs `gh`); `--write` adds a related-PRs block to each. |
| `sync [--member <n>] [--check] [--force]` | Write the marker and system-context block into members' `CLAUDE.md`/`AGENTS.md`. Never commits; then run `repos --changed`. |
| `attach <workspace-url> [--dir <path>]` | In a standalone member: clone its workspace and grant it in `.claude/settings.local.json`; the URL must match the marker's host and `org`. |

One worktree per member in a plan's scope: `node .claude/skills/adf-workspace/scripts/member-worktrees.cjs create|remove <feature> --plan <dir> [--prefix <type> | --no-prefix] [--force] [--dry-run]` (remove keeps the branches).

## Rules

1. `init`, `bootstrap`, `scaffold`, `sync`, `attach` and `scope --write-settings|--clear-settings` only plan until `--yes`. Run the dry run, show it, and pass `--yes` only after the user confirms: for `init` the seeded `org` list and `git.directPush.paths`, for `attach` and `scope` the settings diff. After `sync`, say it did not commit.
2. Never edit member files outside a generated block; `init` never writes inside a member.
3. When `bootstrap` refuses a path (not ignored, symlinked, local, other remote), do not clone it another way; run `init` or ask.
4. Report failures as printed. Output never holds credentials: `init` and `bootstrap` print the `git remote set-url` fix, and `--fix-remotes` applies it.
