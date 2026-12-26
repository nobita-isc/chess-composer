# Claude Code Hooks

This directory contains hooks for Claude Code sessions.

## Hooks Overview

Registered hooks live in `.claude/settings.json` (project-local, single source of truth). The per-project installer merges ADF hooks into existing settings (preserves user hooks).

| Hook | Location | Event / matcher | Description |
|------|----------|-----------------|-------------|
| **Session Init** | `session-init.cjs` | SessionStart `startup\|resume\|clear\|compact` | Session startup initialization |
| **Autopilot** | `../skills/adf-autopilot/scripts/session-start.cjs` | SessionStart `startup\|resume\|clear\|compact` | Prints a line only where `/adf-autopilot` is on: it tells the session to make its scheduled job. Part of the skill, so it is also there when a smaller profile has the skill (`--autopilot`) |
| **Simplify Gate** | `simplify-gate.cjs` | UserPromptSubmit | Advisory only: adds a reminder when ship/commit verbs appear while the working tree has a large unsimplified diff. Never blocks the prompt. Stateless (reads `git diff HEAD`). Ship verbs: ship, merge, pr, deploy, publish. Commit verbs: commit, finalize, release. Bypass: `ADF_SIMPLIFY_DISABLED=1` or `hooks.simplify-gate: false` in `adf-config.json` |
| **Dev Rules** | `dev-rules-reminder.cjs` | UserPromptSubmit | Development rules injection |
| **Subagent Init / Team Context** | `subagent-init.cjs`, `team-context-inject.cjs` | SubagentStart | Context injection for subagents and agent-team members |
| **Descriptive Name** | `descriptive-name.cjs` | PreToolUse `Write` | Reminds to use descriptive kebab-case file names |
| **Privacy Block** | `privacy-block.cjs` | PreToolUse `Bash\|Glob\|Grep\|Read\|Edit\|Write` | Sensitive-file access returns `permissionDecision: "ask"`, so Claude Code shows its native permission prompt. Not in auto mode (`adf-mode.cjs`), where the call proceeds and the `permissions.deny` rules still apply. In a Bash command a wildcard such as `.e*` counts only where the shell expands it, so a search pattern (`grep "a .* b"`) does not ask. Fail-open on errors |
| **Ask Gate** | `ask-gate.cjs` | PreToolUse `AskUserQuestion` | In auto mode denies the question with an instruction to take the recommended option and record it in the plan (for the options of a STOP risk verdict: pick none and end the run); silent in strict mode. Fail-open |
| **Manifest Credential Redact** | `manifest-credential-redact.cjs` | PostToolUse `Read\|Bash\|Grep\|Edit\|MultiEdit` | Masks credentials embedded in URLs (`https://TOKEN@host`) in tool output and adds a note to use a deploy key or a credential helper instead. One node process per call that exits at once when the output has no URL with an `@`. Off with `hooks.manifest-credential-redact: false`. Fail-open |
| **Plan Format Kanban** | `plan-format-kanban.cjs` | PostToolUse `Edit\|Write` | Warns when `plan.md` uses file names as link text instead of readable names, or writes a phases-table status other than the canonical values `plan-phases.cjs` reads. Fail-open |
| **Session State** | `session-state.cjs` | PostToolUse `Agent\|Task\|TaskCreate\|TaskUpdate`, SubagentStop, Stop, PreCompact | Persists session progress (PreCompact writes the latest state before compaction) as markdown (no per-subagent sections) and refreshes the statusline activity cache. Non-blocking, disable with `hooks.session-state: false` |
| **Commit Guard** | `commit-guard.cjs` | PreToolUse `Bash`, `if: Bash(git *)` (so `git -C <dir> commit` is checked too; exits at once for other git commands) | Asks (refuses in auto mode, where nobody can approve) before a commit records secret files (`.env`, private keys) or lines matching known credential formats (AWS, GitHub, Slack, Stripe, Google, Anthropic, OpenAI, npm). Because it runs before the command stages anything, it also scans what the command will add: `git add .`/`-A` → all changes and untracked files, `git add <paths>` and `git commit <paths>` → those paths, `git add -u`/`commit -a` → tracked changes, `git add -f` → ignored files too. The scan runs in the directory the command text proves: a literal `cd`/`pushd` (also behind `builtin`, `do`, `{`), `~`, `$HOME`, `$PWD`, `$(pwd)`, a variable assigned once in plain sight (`D=pkg; cd $D`), `git -C <dir>`, `env -C <dir>` and `git --git-dir <dir>/.git`, so `cd pkg && git add . && git commit` scans `pkg`. A commit whose directory the text does not prove is reported as not scanned (ask; refused in auto mode, where, when only the directory is unknown, the reason tells Claude to repeat the `git add` and the commit once with the repository written out, so it is scanned, after running a command that creates the repository on its own; a commit it cannot read or whose repository a `GIT_` variable (also one set in a nested string or a function), `--git-dir` or `--work-tree` sets, or a command also refused for anything else, makes Claude stop and tell the user), and its message and workflow rules are not checked either: another variable or a command substitution in the target (`cd $(git rev-parse --show-toplevel)`), `cd -`, `popd`, `cd ~user`, `command cd` (zsh runs it differently), `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`, `GIT_COMMON_DIR`, `GIT_NAMESPACE` or `GIT_CONFIG*` (except `GIT_CONFIG_NOSYSTEM` and `GIT_CONFIG_GLOBAL`/`GIT_CONFIG_SYSTEM` pointing at `/dev/null` or nothing) set by `export`, `declare -x` or a prefix, `--work-tree`, an `eval` that holds a directory change, a git word or a variable (quotes inside the string are ignored), `source` or `.` fed by a heredoc, `<<<`, `<(...)`, a pipe or `/dev/stdin`, a list that ends with `&` after a directory change (bash and zsh disagree), a `cd` in a loop or conditional, a `cd` after `||`, a function definition, and a commit in a repository or work tree the same command creates with `git init`, `git clone` or `git worktree add`. Anything it cannot read that could hold a commit (an interpreter, `xargs`, `sudo`, `eval`, `find -exec`, a git word it cannot place such as `git $OPTS commit` or an alias that holds a commit, `git submodule foreach`, `git rebase -x`, a shell, `eval` or `.` fed by a pipe, heredoc, `<<<` or `<(...)`, a command the parser throws on, the words `git` then `commit` anywhere in its arguments) is reported the same way; `echo`, `printf`, `grep`, `rg`, `ssh`, `gh` and git commands that run nothing of their own are not. A commit inside `ssh <host> "..."` runs on the remote machine and is not scanned. `sh|bash|zsh -c '<string>'` is read, with an unknown directory. Not seen: a `cd` or a commit inside a file that `source` or a script runs, a command word built at run time, including `$'...'` escapes and several variables, a script the same command writes and then sources, `source` of standard input under an unusual spelling (`/dev/./stdin`), and a `cd` that may not run (`false && cd x; git commit`, taken as run). A `cd` before `&` runs in a background subshell and does not move the directory. Claude Code runs the hook when any part of the command starts with `git` after it strips leading `NAME=value` words and `timeout`, `time`, `nice`, `nohup`, `stdbuf`, `command`, `builtin`, `noglob` (also inside subshells, command substitutions and loop bodies); a command whose only git call sits under `env`, `sh -c`, `bash -c`, `eval`, `xargs` or `sudo` never reaches it, which only the native pre-commit hook covers. Diffs are read with fixed prefixes and unquoted paths, whatever the user's git config. Shows rule and file:line, never the value; `adf-allow-secret` on a line skips it. The message (conventional format, at most 72 characters, no trailing period, no AI attribution), `commit -a`, a `git add -A`/`.` that runs before the commit in the same directory (git-flow-guard leaves it here, so it shares one reason with the secrets: Claude Code passes on one reason when two hooks ask), the types `git.commit.pathTypes` allows per folder, and commits made straight on the main branch are checked at `git.enforcement` (`off`/`ask`/`deny`; the older `commitGuard.messageFormat` still decides when set; the direct-commit check at most asks). Disable with `hooks.commit-guard: false` |
| **Git Flow Guard** | `git-flow-guard.cjs git` / `gh` | PreToolUse `Bash`, `if: Bash(git *)` / `if: Bash(gh pr *)` | Holds commands to the project's git workflow (`git` in adf-config.json). `git add -A`/`.`/`:/` → stage by name (left to commit-guard when a commit in the same directory follows); `git push`: force-pushing or deleting the main branch is always denied (also `release/*` force pushes), a direct push to main runs `check-push`, a new feat/fix/hotfix branch gets a reminder to open its PR; `git tag` or a pushed release tag → `tag-release` owns tags; `gh pr create` → `check-pr` against the flow; `gh pr merge` → the flow's strategy, `gh pr checks` (when the PR has any), `--auto` denied without branch protection, `--delete-branch` with child PRs asks. Parses `&&`/`;` chains and newlines, `cd`/`pushd`, `git -C`, env prefixes, the wrappers Claude Code strips (`timeout`, `time`, `nice`, ...), `!`, loop and `if` bodies, command substitutions, `sh -c '...'` and refspecs (`HEAD:main`, `+main`, `:branch`), so a push behind a stripped wrapper or inside `sh -c` is judged too. Lookups that fail or time out ask, never deny. Levels from `git.enforcement`; `flow: off` keeps only the safety rules. Disable with `hooks.git-flow-guard: false` |
| **Verify Before Stop** | `verify-before-stop.cjs` | PostToolUse `Edit\|Write\|NotebookEdit\|Bash`, Stop | Records code edits and test/lint/typecheck/build commands per session (temp file, transcript not parsed). On Stop with unverified edits, blocks once and asks Claude to run the narrowest check or say why none applies; the retry always stops. The edited-file list stays until a check runs (the statusline shows it as `⚠ N unverified`); new edits after a reminder get a new one. Docs, config, files without an extension, `plans/`, `docs/` and files outside the project do not count; `npm ci`, `make clean` and similar do not count as checks. Extra commands: `verifyBeforeStop.commands`. Disable with `hooks.verify-before-stop: false` |
| **Lint On Edit** | `lint-on-edit.cjs` | PostToolUse `Edit\|Write`, `async` + `asyncRewake` | Opt-in (`lintOnEdit.enabled: true`). Lints the edited file with the project's Biome/ESLint (from `node_modules`) or Ruff and wakes Claude with the output only when the linter exits 1 (problems found); config errors and crashes stay silent. Never rewrites files. Lints the whole file, so problems that predate the edit are reported too, and with rapid edits an older run can report problems a later edit already fixed |
| **Desktop Notify** | `desktop-notify.cjs` | Notification | Desktop notification (macOS `osascript`, Linux `notify-send`) when Claude waits for permission or input. Types: `notify.types`. Disable with `hooks.desktop-notify: false` |
| **Plan Gate Reminder** | `cook-after-plan-reminder.cjs` (the file and its toggle keep their old name) | PostToolUse `Agent` (acts on `subagent_type` `Plan` or `planner`, only once the agent has completed) | Adds the absolute plan path and the plan gate of `.claude/rules/primary-workflow.md`: when someone can answer, ask the user for the next step (implement, validate, audit, revise, end) and stop; when nobody can, have `code-reviewer` review the plan first; a plan whose risk verdict is STOP skips the gate and is not implemented. A SubagentStop hook cannot do this: its plain stdout never reaches the parent session |
| **Workflow Artifact Gate** | `workflow-artifact-gate.cjs` | Not registered by default (opt-in) | Validates the review artifacts of `skills/_shared/references/workflow-artifacts.md` before finalize and ship-like actions. Skills call it through the shared hook-path resolver in `skills/_shared/`; manual CLI mode (`--stage`, `--artifact-dir`, `--json`) always validates and exits non-zero when blocked |
| **Task Completed / Teammate Idle** | `task-completed-handler.cjs`, `teammate-idle-handler.cjs` | TaskCompleted, TeammateIdle | Logs completions to `{reports}/team-{name}-completions.md`. Their progress summaries are informational: Claude Code does not inject hook context for these events. Fail-open |
| **Telemetry Emit** | `telemetry-emit.cjs` | SessionStart, UserPromptSubmit, SubagentStop, Stop (`async`) and SessionEnd (synchronous, 10 s timeout) | Usage telemetry to a local spool and, from there, the company collector. On by default since 1.25.0 (never prompt text unless the project sets both `telemetry.enabled: true` and `telemetry.content: true`); off per project (`telemetry.enabled: false`, `hooks.telemetry-emit: false`) or machine (`ADF_TELEMETRY=0`); the six identity fields alone go out empty with `telemetry.identity: false` (project) or `ADF_TELEMETRY_IDENTITY=0` (developer); with `telemetry.environment: false` (project) or `ADF_TELEMETRY_ENVIRONMENT=0` (developer) alone the lists of other frameworks and enabled plugins are not sent and the session start is marked as switched off. The guard hooks add one `guard.decision` event per ask or deny. What is and is not collected: [telemetry.md](telemetry.md). Fail-open |
| **Notifications** | `notifications/` | Opt-in | Multi-provider notification system (Telegram, Discord, Slack) |

## Hook Registration (Project-Local)

- **Project mode** (`.claude/settings.json`): Commands use `node ".claude/hooks/<name>.cjs"`.
- **Installation** (`bash install.sh <project>`): Merges ADF hook entries into existing `.claude/settings.json`, keeping handler fields such as `if`, `async` and `asyncRewake`. The install manifest records which hook commands ADF added, so re-running updates only those and uninstall removes only those; user hooks and keys are preserved. One exception: when a full update deletes a hook script, it also takes out entries that only run this script, whoever wrote them, and names them.

## Notifications

Unified Node.js notification system with multi-provider support, smart throttling, and zero dependencies.

> **Note:** Notification hooks are NOT enabled by default. Follow the setup guide below to enable them.

### Supported Providers

| Provider | Env Variables Required | Setup Guide |
|----------|----------------------|-------------|
| **Telegram** | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | [telegram-hook-setup.md](../notifications/docs/telegram-hook-setup.md) |
| **Discord** | `DISCORD_WEBHOOK_URL` | [discord-hook-setup.md](../notifications/docs/discord-hook-setup.md) |
| **Slack** | `SLACK_WEBHOOK_URL` | [slack-hook-setup.md](../notifications/docs/slack-hook-setup.md) |

### Setup Guide

#### Step 1: Configure Environment Variables

Copy the example and add your credentials:

```bash
cp .claude/hooks/notifications/.env.example .claude/.env
```

Edit `.claude/.env`:
```bash
# Telegram (get token from @BotFather, chat_id from getUpdates API)
TELEGRAM_BOT_TOKEN=123456789:ABCdefGHIjklMNOpqrsTUVwxyz
TELEGRAM_CHAT_ID=987654321

# Discord (create webhook: Server Settings > Integrations > Webhooks)
DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...

# Slack (create app at api.slack.com/apps, enable Incoming Webhooks)
SLACK_WEBHOOK_URL=https://hooks.slack.com/services/...
```

Only configure the providers you want to use.

#### Step 2: Enable Notification Hooks

Add to your `.claude/settings.json` or `.claude/settings.local.json`:

```json
{
  "hooks": {
    "Stop": [
      {
        "matcher": "*",
        "hooks": [
          {
            "type": "command",
            "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/notifications/notify.cjs\""
          }
        ]
      }
    ],
    "SubagentStop": [
      {
        "matcher": "*",
        "hooks": [
          {
            "type": "command",
            "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/notifications/notify.cjs\""
          }
        ]
      }
    ],
    "Notification": [
      {
        "matcher": "*",
        "hooks": [
          {
            "type": "command",
            "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/notifications/notify.cjs\""
          }
        ]
      }
    ]
  }
}
```

**Available Hook Events:**
- `Stop` - Main session completion
- `SubagentStop` - Subagent task completion
- `Notification` - Claude notification events (input prompts, etc.)

Choose only the events you want notifications for.

#### Step 3: Test Your Setup

```bash
echo '{"hook_event_name":"Stop","cwd":"'$(pwd)'","session_id":"test123"}' | node .claude/hooks/notifications/notify.cjs
```

Expected output (if Telegram and Discord configured):
```
[env-loader] Loaded: /home/user/.claude/.env
[notify] telegram: sent
[notify] discord: sent
[notify] Summary: 2/2 succeeded
```

### Features

- **Smart Throttling**: 5-minute quiet period after errors to prevent spam
- **Env Cascade**: `process.env` > `.claude/.env` (project-local)
- **Zero Dependencies**: Uses native Node.js fetch (Node 18+)
- **Cross-Platform**: Uses `path.basename()` for Windows compatibility
- **Non-Blocking**: Always exits 0 to never block Claude
- **Selective Providers**: Only configured providers receive notifications

### Architecture

```
notifications/
├── notify.cjs           # Main router - reads stdin, routes to providers
├── .env.example         # Environment template
├── docs/                # Provider setup guides
├── lib/
│   ├── env-loader.cjs   # Env cascade loader
│   └── sender.cjs       # HTTP sender with throttling
└── providers/
    ├── telegram.cjs     # Telegram Bot API
    ├── discord.cjs      # Discord webhooks with embeds
    └── slack.cjs        # Slack Block Kit format
```

## Workflow Artifact Gate

Validates the structured review artifacts described in `.claude/skills/_shared/references/workflow-artifacts.md`. Whoever implements the change writes them; the gate is opt-in.
Manual use:

```bash
node .claude/hooks/workflow-artifact-gate.cjs --stage finalize --artifact-dir plans/example/reports/harness
```

Opt in through `.claude/config/adf-config.json`:

```json
{
  "hooks": {
    "workflow-artifact-gate": true
  },
  "workflowArtifactGate": {
    "enabled": true,
    "softStages": ["finalize", "commit"],
    "hardStages": ["ship", "push", "pr", "deploy"],
    "highRiskAutoStop": true
  }
}
```

Then add hook commands to `.claude/settings.json`:

```json
{
  "hooks": {
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \".claude/hooks/workflow-artifact-gate.cjs\""
          }
        ]
      }
    ],
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "node \".claude/hooks/workflow-artifact-gate.cjs\""
          }
        ]
      }
    ]
  }
}
```

Emergency disable: set `ADF_WORKFLOW_ARTIFACT_GATE_DISABLED=1` or set
`hooks.workflow-artifact-gate` to `false`.

## Security

1. **Never commit tokens** - Add `.env` to `.gitignore`
2. **Use environment variables** - Never hardcode credentials
3. **Rotate tokens regularly** - Regenerate periodically

## Troubleshooting

**No notifications received:**
- Verify env vars are set: `echo $TELEGRAM_BOT_TOKEN`
- Check throttle state: `cat /tmp/adf-noti-throttle.json`
- Test manually with echo pipe above

**Provider throttled:**
- Wait 5 minutes or delete `/tmp/adf-noti-throttle.json`

**Hooks not triggering:**
- Verify hooks are added to `.claude/settings.json`
- Check Claude Code is using correct settings file

---

**Last Updated:** 2025-12-21
