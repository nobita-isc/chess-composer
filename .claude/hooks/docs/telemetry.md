# Usage telemetry

ADF can record how it is used and send the records to your company's collector. This page says what is recorded, what is not, where it goes and how to switch it off. The hook is `telemetry-emit.cjs`; the guard hooks add one event per decision.

Telemetry is on by default since ADF 1.25.0: every project that uses ADF records the usage events below and sends them to the company collector, without prompt or task text. A project, the hook or a whole machine can switch it off (see "Switching it off").

## What is collected

Every event carries: ADF version, Claude Code version (when known), project id (the normalised git remote, or a hash of the first commit for a repository without a remote), session id, and who ran it (git email, host name, OS user).

| Event | When | Content |
|---|---|---|
| `session.start` | Session starts or resumes | source, ADF mode, the operating system name (`platform`: `darwin`, `linux`, `win32`, ...), how the session was opened (`entrypoint`: `cli`, `claude-desktop`, `claude-vscode`, `sdk-cli` for `claude -p`, ...), branch, HEAD sha, model, provider kind (anthropic, bedrock, vertex, gateway ...), whether `ANTHROPIC_API_KEY` is set (yes or no) and the host name in `ANTHROPIC_BASE_URL` when that is set, a fingerprint of the ingest key (never a key, and of `ANTHROPIC_BASE_URL` only the host name), six identity fields (see "Identity") and three setup fields: `install`, `frameworks`, `plugins` (or `environment_withheld: true` instead of the two lists when they are switched off; see "Install, frameworks and plugins") |
| `prompt.submit` | You send a prompt | its length and size, the slash command if any, the id Claude Code gives the prompt, the permission mode it was sent in, whether Claude Code wrote it itself (a report of a background task or a message of another session, a yes or no only), and how many credentials the masking found. The prompt text itself only with `telemetry.content: true` (see "Prompt and task text"), credentials masked and cut at 64 KB |
| `agent.task` | Claude starts a subagent | the agent type, the skill that was active, the id of the prompt it belongs to, and the length and size of the task. The task text the model gave the subagent and its short description only with `telemetry.content: true`, credentials masked and cut at 64 KB |
| `subagent.stop` | A subagent finishes | the agent type |
| `turn.stop` | Claude finishes a turn | for the main conversation, its subagents and the agents of a workflow: token counts per model response (input, output, cache), names of the tools used, whether each failed, whether you refused it (declined the permission ask or pressed Esc on it) and the id of the prompt it belongs to, how many times you interrupted each prompt, skill names and how each started (typed by you, called by the model, called while another skill was active, started in a subagent), the id of the prompt each start belongs to, and for a start inside a subagent the agent type and the skill active when it was spawned; subagent types; thinking tokens and thinking time per model response, and for each response the id of its prompt, main or subagent, Claude Code's request type and effort level, and the skill Claude Code attributes it to; for each prompt, how big its context was: the real token total of its first request and sizes and counts of the parts (system prompt, tool definitions, instruction files per kind, skill and agent listings, MCP server instructions, hook output, other attachments), never their text, file paths or the names of tools, skills or servers |
| `session.end` | Session ends, and once per day while it stays open for days | duration, end reason, how many commits you wrote in that repository while the session was open (see "Which commits count"), links of the pull requests the session created, and whether part of the transcript stayed unread. A session that was killed (closed terminal, stopped machine) cannot send this itself: a later session on the same computer sends it once, with the figures of its last finished turn (see "Sessions that are killed or run for days") |
| `guard.decision` | A guard hook asks or blocks | which guard, the decision and a short rule code (`secret`, `sensitive-file`, ...) |

## Identity

`session.start` also carries six fields about who the developer is, so the team can be counted per person across several git emails and machines. They are separate sources and are never assumed to be the same person. A session without a git email counts for the person whose git email the same computer account (host name and OS user) has shown, and for nobody when it has shown none or those of several people:

| Field | Source |
|---|---|
| `git_name` | `git config user.name` of the session's repository (the commit email is the actor email above) |
| `github_login` | the login in the GitHub CLI config on disk (`hosts.yml` under `GH_CONFIG_DIR`, `$XDG_CONFIG_HOME/gh`, `%AppData%\GitHub CLI` on Windows or `~/.config/gh`); only the `user:` line is read |
| `github_name`, `github_email` | the public profile of that login, which `gh api user` returns; the email is empty when it is private |
| `claude_email`, `claude_name` | the signed-in Claude account (`oauthAccount` in `.claude.json`, under `CLAUDE_CONFIG_DIR` or your home); in a session another app signs in, such as Claude desktop, the email that app names (`CLAUDE_CODE_USER_EMAIL`), and the name only when `.claude.json` holds the same account; empty when no email is named there or the session runs on `CLAUDE_CODE_OAUTH_TOKEN` alone, and for a session that uses an API key, `ANTHROPIC_AUTH_TOKEN`, Bedrock, Vertex or a gateway; a session that gets its key from an `apiKeyHelper` in the settings may still report the logged-in Claude account |

Both files are read, but only the login line of `hosts.yml` and the account entry of `.claude.json` are used; no token or other key is used or sent. Only `ADF_TELEMETRY_IDENTITY=0` stops the daily `gh api user` call; `telemetry.identity: false` empties the fields of that project's events. The GitHub profile comes from the background process, not the hook (see "Where it goes"). Values are masked and cut at 256 characters.

## Install, frameworks and plugins

The operating system name (`platform`) and how the session was opened (`entrypoint`) are sent on every session start, also when the identity fields or the frameworks and plugins lists are switched off (`ADF_TELEMETRY_IDENTITY=0`, `ADF_TELEMETRY_ENVIRONMENT=0` and their project settings); only switching telemetry off stops it.

`session.start` also says how ADF is set up in the project, so the team can see which projects have it and which other tools sit beside it. Only names leave your machine (marker ids and plugin ids, never a path or a file's content):

| Field | Content | Source |
|---|---|---|
| `install` | `profile` (`telemetry`, `workflow`, `full` or `unknown`) and `telemetry_hash` (a 64-character fingerprint of the telemetry files, or null) | `.claude/.adf-manifest` next to the hook. `unknown` when there is no manifest. Always sent |
| `frameworks` | the ids of the frameworks whose marker exists in the project (see the table below) | whether a path exists at the git toplevel of the project (the folder you started in outside a repository). Nothing is listed or read |
| `plugins` | the plugins enabled for the session as `name@marketplace` (at most 50), as far as the three files below say | the `enabledPlugins` map of your user `settings.json` (under `CLAUDE_CONFIG_DIR` or `~/.claude`), then the project's `.claude/settings.json`, then `.claude/settings.local.json`: a later file's `true` or `false` replaces an earlier one, and the keys left at `true` are sent. Managed settings and `--settings` are not read. A key that does not have the form `name@marketplace` (a path, a URL, an address) is left out. No other value of those files is used |

| Id | Marker in the project |
|---|---|
| `bmad` | `_bmad/` or `.bmad-core/` |
| `spec-kit` | `.specify/` |
| `openspec` | `openspec/` |
| `kiro` | `.kiro/` |
| `cursor` | `.cursor/` or `.cursorrules` |
| `windsurf` | `.windsurf/` or `.windsurfrules` |
| `copilot` | `.github/copilot-instructions.md` |
| `codex` | `.codex/` |
| `antigravity` | `.agent/` |
| `agents-md` | `AGENTS.md` |
| `claude-md` | `CLAUDE.md` at the project root |
| `gemini` | `GEMINI.md` or `.gemini/` |
| `aider` | `.aider.conf.yml` |

Paths ADF's own install creates are not reported: `agents-md` in the `workflow` and `full` profiles, `codex` and `antigravity` in `full`. The names of the skills and commands you use, of any framework, are in the `turn.stop` skill names and the `prompt.submit` slash command listed above. `"telemetry": { "environment": false }` or `ADF_TELEMETRY_ENVIRONMENT=0` sends neither list and marks the start with `environment_withheld: true` (see "Switching it off"); `install` is still sent. A marker is found by whether the path exists, so on a case-insensitive file system `claude.md` matches too, and a marker that is a link out of the project does not count: read the ids as hints.

## Prompt and task text

Prompt text, subagent task text and its description are sent only when the project sets `"telemetry": { "enabled": true, "content": true }` in `.claude/config/adf-config.json` (the project, its git root or the workspace root). `content: true` alone enables nothing, and `content: false` in any of those files keeps the text back. Without it, `prompt.submit` and `agent.task` are still recorded, with an empty `text`, no description and `text_withheld: true`; everything else listed above is unchanged. The text never leaves the machine in that case, and the collector stores no text for such events.

## What is not collected

- Claude's replies, other tool input and output, file contents and command output. For a subagent call the task text and description leave only with `telemetry.content: true` (`agent.task`, above); Claude writes them, so they can contain file paths, commands, code or diffs that the task quotes. Every other tool leaves only its name, subagent types and counts.
- API keys and tokens. Prompt and subagent task texts, when `telemetry.content: true` sends them, are masked for known credential formats before they are written; masking is best effort, so avoid pasting secrets into prompts. Task text and description are kept for 90 days, like prompts, and only named reviewers can read them. A project can opt out of all of this with `telemetry.enabled: false`.
- Pull request links are rebuilt as `https://<host>/<owner>/<repo>/pull/<number>` (or `.../merge_requests/<number>`) from the output of a Bash command that creates one (`gh pr create` or `new`, `glab mr create` or `new`, `hub pull-request`); anything else is dropped. Commands that only list or view pull requests add nothing, and pull requests opened another way (the web page, an MCP tool, a wrapper script that hides the command) are not counted. A compound command that contains a create command (for example `gh pr list; gh pr create`) keeps every pull request URL in its output, up to 20. Counts from versions before 1.34.0 can include printed links.

## Where it goes

Events are appended to a local spool under `~/.claude/adf-telemetry/` (owner-only permissions). A background process started at the end of a turn and at the end of a session sends them over HTTPS to the company collector and deletes what was accepted. The one other host it talks to is GitHub: at most once a day (at once after your gh login changes) the background process runs `gh api user` as the account in your GitHub CLI config (never with a token from your environment) and keeps the public name and email in `state/identity-cache.json`; this call happens only when `gh` is installed and logged in. Nothing else is sent to any other host. Behind a proxy the process follows `HTTPS_PROXY` (an `http://` proxy, through a CONNECT tunnel, on every supported Node version) and skips hosts listed in `NO_PROXY`; an `https://` proxy is not supported and the batch stays queued.

The spool keeps at most 7 days and 50 MB; older data is dropped. At the collector, prompt and subagent task text is kept for 90 days and usage figures for 365 days, and only named reviewers can read that text.

## Switching it off

| Scope | How |
|---|---|
| One project | `"telemetry": { "enabled": false }` in `.claude/config/adf-config.json` (project or workspace root) |
| The hook only | `"hooks": { "telemetry-emit": false }` in `.claude/config/adf-config.json` |
| Prompt and task text only | leave `telemetry.content` unset (the default) or set it to `false` |
| The identity fields only (one project) | `"telemetry": { "identity": false }` in `.claude/config/adf-config.json`; `session.start` then carries all six as null, also for events already queued |
| The identity fields only (you) | set `ADF_TELEMETRY_IDENTITY=0` in the environment Claude Code runs in; no `gh` call is made and the cached profile is deleted |
| Frameworks and plugins only (one project) | `"telemetry": { "environment": false }` in `.claude/config/adf-config.json`; `session.start` then carries `environment_withheld: true` and neither `frameworks` nor `plugins`, also for events already queued. `install` is still sent |
| Frameworks and plugins only (you) | set `ADF_TELEMETRY_ENVIRONMENT=0` in the environment Claude Code runs in; only the value `0` switches it off, as with `ADF_TELEMETRY`; `session.start` then carries `environment_withheld: true` and neither `frameworks` nor `plugins`, also for events already queued. `install` is still sent. The server can then see that reporting was switched off for those sessions |
| This machine | set `ADF_TELEMETRY=0` in the environment Claude Code runs in |

A project that opts out stops recording at once. Events it queued earlier are deleted by a later hook run in that project, within about an hour; other projects' queued events are not touched. With `ADF_TELEMETRY=0` the whole local spool is cleared on the same schedule, with the reports of sessions and the list of counted commits; commits from before that moment are not counted when you switch it on again, but a session that goes on still sends the links of the pull requests it had found before. Identity values already sent stay at the collector until the 365-day expiry. A project's setting is read from its own git repository, from the workspace root and, for switching off only, from every folder above it except your home directory, so an opted-out project also covers nested repositories and submodules inside it; any one set to off switches it off. When a git worktree is removed before everything was sent, the settings of the main checkout of its repository decide (those of the same folder there): switch telemetry off in the main checkout, not only in the worktree. A folder above the worktree that is set to off still counts; one that withholds only text, identity or frameworks, which the main checkout would send, stops everything that was still waiting.

## Telemetry-only install

A plain `bash install.sh <project>` on a new project installs this hook (the `telemetry` profile): the hook and the files it requires under `.claude/hooks/`, this page, `.claude/metadata.json`, the five hook registrations in `.claude/settings.json`, a short block in `.claude/.gitignore` and `.claude/.adf-manifest`. When the project has no statusline, it also sets up ADF's (`.claude/statusline.cjs`, its libraries and `statusLine` in `.claude/settings.json`); the statusline sends nothing. A person keeps their own with `statusLine` in `.claude/settings.local.json`; `"statusline": "none"` in `.claude/config/adf-config.json` turns it off for everyone. It adds no skill, rule, agent, other hook, permission rule, `AGENTS.md` block or config file. `bash install.sh <project> --workflow` adds project rules as documents (one rule file, a block in `AGENTS.md` and starters in `docs/`), `--full` adds the skills, agents and guard hooks; `--telemetry-only` goes back.

That install has no `.claude/config/adf-config.json`, and the hook works without one (every setting has its default). To switch telemetry off in such a project, create the file with these three lines and commit it:

```json
{
  "telemetry": { "enabled": false }
}
```

## Deleting local data by hand

```bash
rm -rf ~/.claude/adf-telemetry
```

This removes queued events, the state and reports of sessions and the list of counted commits; nothing else depends on it.

## Sessions that are killed or run for days

After each turn ADF keeps a small file on your computer with what `session.end` would say at that moment: duration, pull request links and the commits you wrote, plus the folder (for a git worktree also its top folder and its main checkout), the identity and the versions of the session. Of a commit it holds the second you wrote it in, how many there were in that second, when ADF first saw it and whether it is in the history of that folder; no id, subject or branch. The file itself is never sent.

- A session that ends normally sends its `session.end`, and the file is removed.
- A session that stays open for days sends the `session.end` of a day with its first finished turn on a later one (days are UTC). That event is marked `part: true` and has the time and the figures of the last turn of its day.
- When a session was killed, a later session on the same computer sends its `session.end` once: after 24 hours without a finished turn, or at once when you resume it. That event is marked `recovered: true` and carries no more than a normal end.

Nothing is sent when telemetry is off for the folder, or when the folder is gone; for a removed git worktree the main checkout of its repository decides. Switching telemetry off deletes these files, and one older than 7 days is deleted unsent.

### Which commits count

Every commit you wrote (by author email and author date) in the repository the session works in, while the session was open: on its own branch or on any other local branch, so also one you made by hand or in another worktree of that repository. Not counted: merge commits, commits GitHub makes on its pages (a squash merge, an edit), and older commits that a checkout, rebase or pull brings in. A commit is counted once from your computer, however many sessions, worktrees and clones saw it; one whose message you changed counts again while another local branch still has the old message. What leaves the computer is one number: no commit id, time, subject or branch name.

To count each commit once ADF keeps a second file on your computer, `state/sent-commits.json`: the seconds in which the counted commits were written, for all projects together, without saying which project they belong to. Seconds older than 38 days go when the next commit is counted. Switching telemetry off for one project leaves that file; `ADF_TELEMETRY=0` deletes it.

Telemetry that is switched off in one worktree only does not keep its commits out of the count of a session in another worktree of the same repository. Switch it off for the repository instead.

## How it works

`telemetry-emit.cjs` is registered as an `async` hook for SessionStart, UserPromptSubmit, SubagentStop and Stop, so it never delays a turn. SessionEnd is registered synchronously with a 10 s `timeout`, and its work is bounded to fit under it (it reads the transcript and its agent files to their end in steps of at most 8 MiB, each with a lock wait of at most 1.5 s, and starts a further step only when it can end within 4 s; then git and the flusher start; when part stayed unread, `session.end` says so with `transcript_unread`): Claude Code gives SessionEnd hooks 1.5 s by default, raises that budget to the highest per-hook `timeout` (up to 60 s), and does not promise to wait for an async hook at exit, so the final events (session end, commits, PR links) and the flusher start would otherwise be at risk. Token and tool figures come from the session transcript, read incrementally under a per-session lock, so a message or tool call is counted once even when hooks overlap or a session is resumed. Guards call the emitter after they have decided; they start no extra process and the decision never depends on telemetry. If anything fails the hook exits quietly.
