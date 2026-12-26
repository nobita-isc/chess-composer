# Setup Wizard — Step-by-Step Execution

> **EXECUTION CONTRACT:**
> 1. Steps execute in strict order. Do not skip or reorder.
> 2. Steps marked **[BLOCKING]** require a tool call or user response before advancing.
> 3. When someone can answer, never infer answers to [BLOCKING] steps — always call the tool or ask the user.
> 4. Secrets: never ask for a token or password, never use one pasted into the chat, never put one on a command line, and never read or write `.env*` files (`.env.example` is fine). Name the variable and say where the user sets it; the scripts read it from there.
> 5. Nobody can answer (auto mode, a headless run): do not call `AskUserQuestion`; this rule answers the [BLOCKING] questions instead. Use the answers the request states. For each question it leaves open, take the recommended option, with two exceptions: a step that changes the user's machine or their git setup outside the project's tracked files (git hooks under `.git/hooks/`, a tool install) is skipped and reported, and Step 1 scans files directly, because writing the project docs would add files nobody asked for. So, for the questions the request leaves open: Step 2, no SonarQube, no DAST, no git hooks; Step 3, apply the summary; Step 6, install nothing and disable no gate. Stop only for an input that cannot be had: the request asks for SonarQube or DAST and gives no server or target URL. List every choice made this way in the Step 8 summary, so the user can rerun setup with other answers.

---

## Step 1: Read project context [BLOCKING]

**Action:** Check if `docs/architecture/codebase-summary.md` exists (use Glob or Read tool).

**Branch A — file exists:**
- Read `docs/architecture/codebase-summary.md`, `docs/conventions/code-standards.md`, `docs/architecture/system-architecture.md` in parallel
- Proceed to Step 2

**Branch B — file does NOT exist:**
- **[BLOCKING] Call `AskUserQuestion` NOW. Do not read any project files. Do not proceed to Step 2.**
  ```
  Header: "Project Docs"
  Question: "No docs/ found. How should I gather project context?"
  Options:
    - "Write the project docs first (Recommended)" — richer context, better config
    - "Scan files directly" — faster, less accurate for complex projects
  ```
- **If "Write the project docs first":** write them by "Writing project docs" in `.claude/rules/documentation-management.md`, then read `docs/*.md` → Step 2
- **If "Scan files directly":** read manifest files directly:
  - Check: `package.json`, `pyproject.toml`, `requirements.txt`, `go.mod`, `pom.xml`, `build.gradle`, `Gemfile`, `composer.json`, `Cargo.toml`, `Dockerfile`, `*.tf`
  - Also check: `tsconfig.json`, `.env.example`, `migrations/`, `generated/`
  - Proceed to Step 2

After reading project context, **infer extra exclude patterns** based on detected stack/tooling:

| Detected | Add to `--exclude` |
|----------|--------------------|
| Next.js / Vite / Webpack | `.next/`, `out/`, `build/`, `.turbo/` |
| Storybook | `.storybook/`, `storybook-static/` |
| Generated code (prisma, graphql-codegen, openapi) | `**/generated/**`, `**/*.generated.*` |
| Go | `vendor/` |
| Python (venv, poetry) | `.venv/`, `__pycache__/`, `*.pyc` |
| Java / Gradle / Maven | `target/`, `.gradle/`, `build/` |
| Terraform / Pulumi | `.terraform/`, `*.tfstate*` |
| iOS / macOS | `Pods/`, `DerivedData/`, `*.xcworkspace/` |
| Android | `.gradle/`, `build/`, `*.apk` |
| Monorepo (Turborepo, Nx) | `**/dist/**`, `**/.next/**`, `**/.turbo/**` |
| Docker | `.docker/` |

Collect inferred patterns as `EXTRA_EXCLUDES` — pass as `--exclude=<csv>` to generate-config.sh in Step 4. Show to user in Step 3 for confirmation.

---

## Step 2: Ask about optional gates [BLOCKING]

**Never silently skip SonarQube, DAST, or hooks.** Use `AskUserQuestion` with 3 questions in one call:

**Q1 — SonarQube:**
- Header: "SonarQube" | "Would you like to enable SonarQube quality gate?"
- "No, skip for now (Recommended)" → disable gate in config
- "Yes, I have a server" → ask for the server URL only (`SONAR_HOST_URL`, with no credentials in it); pass `--sonar-host-url=<url>` to generate-config.sh (Step 4 will also run setup-sonar.sh after config is written). For `SONAR_TOKEN`, see "SonarQube token" below

**Q2 — DAST (nuclei):**
- Header: "DAST scanning" | "Would you like to enable DAST (dynamic security testing with nuclei)?"
- "No, skip (Recommended)" → disable gate in config
- "Yes, enable for CI" → pass nothing extra to generate-config.sh
- "Yes, enable locally too" → pass `--dast-allow-local` to generate-config.sh

If DAST enabled, ask for target URL immediately after (separate `AskUserQuestion` call):
- Header: "DAST target URL" | "Enter your staging/target URL(s) to scan (one per line):"
- Free-text input — write each non-empty line to `.quality-gates/endpoints.txt` (create file, skip comment lines)
- Inform user: "You can add more URLs later by editing `.quality-gates/endpoints.txt`"

Then add 2 follow-up questions to the same DAST call:

- **DAST Tags** — Header: "DAST scan scope"
  - Read `references/nuclei-templates-catalog.md` → use the Docs-Signal → Nuclei Config Mapping table to pre-select tags based on detected stack signals from Step 1
  - Present pre-selected tags as the "Recommended" option (e.g. "Recommended for your stack: sqli,xss,ssrf,rce,lfi,auth-bypass,exposure,misconfig,cve,jwt,api")
  - "Recommended for your stack: <pre-selected tags>"
  - "Broad: owasp,sqli,xss,ssrf,rce,lfi,auth-bypass,exposure,misconfig,cve"
  - "Minimal: owasp,sqli,xss"
  - "Custom" → ask for comma-separated tags

- **DAST Blocking threshold** — Header: "DAST blocking threshold"
  - "Critical only" → `dast.block_severity: critical`
  - "Critical + High (Recommended)" → `dast.block_severity: high`
  - "Critical + High + Medium" → `dast.block_severity: medium`

**Q3 — Git hooks:**
- Header: "Git hooks" | "Install quality gates as git hooks?"
- "Yes, install hooks (Recommended)" → pass `--setup-hooks` to setup-all.sh
- "No, skip hooks" → do not pass `--setup-hooks`

**SonarQube token (if enabled):**
- `sonar.host_url` → written to `.quality-gates/config.yaml` by generate-config.sh (non-sensitive)
- `SONAR_TOKEN` → the user sets it, never the wizard. Tell them where: exported in the shell that starts the agent and the gates, as a CI secret, or as a `SONAR_TOKEN=` line they add to the project's `.env` themselves (the gate scripts load `SONAR_*` from that file)
- If `.gitignore` has no `.env` entry, add one
- If a token is pasted into the chat anyway, do not use or repeat it; say it should be revoked and a new one set as above

---

## Step 3: Confirm with user [BLOCKING]

Use `AskUserQuestion`:
- Show: `Detected: <stacks + frameworks>`
- Show: TypeScript: yes/no, ORM: yes/no, Template engine: yes/no
- Show: `Extra excludes (inferred): <EXTRA_EXCLUDES csv, or "none">` — user can add/remove
- Show: coverage threshold
- Show: sonar: enabled/disabled, dast: enabled/disabled, hooks: yes/no
- Options: `Apply this config` / `Customize` / `Use minimal defaults`
- If `Customize`: ask user to provide final exclude list (pre-filled with inferred values)

---

## Step 4: Generate config

```bash
bash .claude/skills/adf-quality-gates/setup/generate-config.sh --non-interactive \
  --stacks=<stacks> \
  --coverage=<N> \
  [--exclude=<patterns-csv>] \
  [--gates=<gates-csv>] \
  [--dast-tags=<tags-csv>] \
  [--dast-block-severity=<critical|high|medium>] \
  [--dast-allow-local] \
  [--sonar-host-url=<url>] [--sonar-project-key=<key>] \
  [--force]
```

**Gitleaks config (always run after generate-config.sh):**
Read `references/gitleaks-rules-reference.md` and compose `.quality-gates/gitleaks.toml` based on stack signals from Step 1:
- Always start with the Base Config (`[extend] useDefault = true`)
- Add custom rules matching detected signals (internal token patterns, DB connection strings, etc.)
- Add allowlists matching detected patterns (test dirs, CI env refs, template vars, docs dirs)
- If no special signals detected, use the Minimal Config from the reference
- Write to `.quality-gates/gitleaks.toml` and set `gitleaks.config_path: .quality-gates/gitleaks.toml` in config.yaml

**SonarQube (if enabled):**
Read `references/sonar-properties-reference.md` → select snippets matching detected stacks → pass as context when running setup-sonar.sh:
```bash
SONAR_HOST_URL=<url> bash .claude/skills/adf-quality-gates/setup/setup-sonar.sh
```
setup-sonar.sh generates `sonar-project.properties` — after it runs, augment the file with stack-specific settings from the reference (test paths, coverage report paths, exclusions).

Check that the token is set, the way the gate scripts read it. This prints `is set` or `is not set` per variable, never a value:
```bash
bash .claude/skills/adf-quality-gates/setup/sonar-connection.sh check
```
Exit 4 (not set): name the missing variable and where to set it (Step 2), then continue; the sonar gate skips until it is set.

**SonarQube quality profile (token set, per detected language):**
1. List the server's profiles: `bash .claude/skills/adf-quality-gates/setup/sonar-connection.sh profiles <lang>`. Exit 1 (server unreachable, or HTTP 401: the token was rejected): warn, skip the profile step, continue
2. Select profile name: prefer `"Sonar way Recommended"` if available, else `"Sonar way"`
3. Assigning it changes the server, so ask first; when nobody can answer, do not run it and print the command for the user:
```bash
bash .claude/skills/adf-quality-gates/setup/sonar-connection.sh assign-profile <lang> "<selected-profile-name>"
```
4. If assignment fails (HTTP 403 = insufficient permissions, 404 = profile or project not found): warn user, continue without blocking setup.

The gate scripts create `.quality-gates/reports/` (git-ignored by its own `.gitignore`) on the first run.

---

## Step 5: Setup + install validation

```bash
bash .claude/skills/adf-quality-gates/setup/setup-all.sh --non-interactive --json \
  --stacks=<stacks> --coverage=<N> --file-max-loc=<N> \
  --gates=<gates> [--setup-dast] [--setup-hooks]
```

Parse JSON: `installed[]`, `missing[]`, `configured[]`, `skipped[]`.

---

## Step 6: Install guidance (per tool in missing[])

For each tool in `missing[]`:
1. Explain why the gate needs it
2. Use `AskUserQuestion`: "Install later (Recommended) / Install now / Disable gate"
   - **Later:** note as pending, with the install command for the user
   - **Install:** run install command, verify with `command -v <tool>`. Never pipe a download into a shell: print such a command for the user to run
   - **Disable:** re-run setup-all.sh with remaining gates
   - Nobody can answer (auto mode, a headless run): install nothing unless the request asked for it, and disable no gate; note each tool as pending
3. Re-run setup-all.sh to confirm final status

---

## Step 7: CI workflow (when the user or the project's standards ask for CI)

CI runs on a fresh clone, so it can use only what the repository tracks:

- Call the tools directly (`gitleaks detect`, the project's own test and coverage command), or scripts this setup writes under `.quality-gates/` and leaves to be committed. Never call a script under `.claude/` unless `git ls-files .claude/skills/adf-quality-gates` lists it: many projects exclude `.claude/` from git, and the job then fails on its first run.
- A limit the standards state as a rule (coverage, max file length, no secrets) fails the job. The `file-size` gate only warns (exit 2), so for a hard line limit add a step that fails on any file over `file_max_loc`, with the same `scope.exclude`.
- Point the CI secret scan at the same config the local gate uses (`gitleaks.config_path`, normally `.quality-gates/gitleaks.toml`); CI does not find it on its own.
- Gate reports go under `.quality-gates/reports/`, which ignores itself; never commit them or copy them elsewhere in the repo.
- Before Step 8, check that every path the workflow names exists in the repository or in this change, and remove any stub or placeholder config you created and did not fill.

---

## Step 8: Summary

Print:
- Gates enabled and status
- Tools installed / missing
- Config files created, and the CI workflow if one was written
- `Run /adf-quality-gates run to verify`
- Pending installs checklist (if any)
- Choices made because nobody could answer (if any), and that setup can be rerun with other answers
