# PR Fix Loop and Reply (`--fix`, `--reply`)

Load this in PR mode when `--fix` or `--reply` is present (`/adf-code-review <PR> [--fix] [--reply]`). Without either flag PR mode is review-only. Asking before a push or a post in strict mode, and recording it in auto mode, follow the mode gates in `SKILL.md`; the answers given at the first fix and push questions cover the later iterations of the same run. The post of `--reply` is not covered by them: in strict mode it gets its own question after the loop stops, showing the review body and the verdict flag.

- **Fix loop** (`--fix`): review, fix the Critical and Important findings, resolve conflicts, commit and push, watch PR checks to a terminal state, then re-review. Repeat until none remains and the PR's required checks (when it has any) are green, or a true external blocker remains.
- **Reply** (`--reply`): after the review (or after the fix loop converges), post the final review to the PR with `gh pr review`.

Flags compose and their order does not matter. Strip them to get `PR_REF`.

## PR context

Fetch the metadata the loop needs: `gh pr view "$PR_REF" --json number,title,body,author,baseRefName,headRefName,headRefOid,isCrossRepository,maintainerCanModify,mergeStateStatus,additions,deletions,changedFiles,statusCheckRollup` and `gh pr checks "$PR_REF" --required`. When `--required` lists none while the plain command lists checks, every reported check counts. A PR with no checks at all (`gh` exits 1 with "no checks reported") has nothing to wait for: write "no CI checks" in the output and go on. Read the diff as the PR mode in `SKILL.md` says (it covers large PRs). The PR number may be bare (`123`), `#123` or a URL; with none, `SKILL.md` "Which PR" picks it.

## Fix loop mode (`--fix`)

When `--fix` is present, complete the review and then run this convergence loop. Do not stop at "code review clean" while merge conflicts or failing/pending checks remain.

### 1. Build the blocking set

Collect every blocker before fixing:
- Code review findings from this review: every **Critical** and **Important** finding (strict mode: the ones the user chose). Suggestions are listed, never fixed by the loop.
- Gate findings (duplicate or prior work, strategic necessity, project docs that contradict each other) have no code fix: they stay in the report and keep the verdict at **Request changes**. Never close, retarget or rewrite a PR to satisfy a gate. A PR that breaks a documented or inferred standard is an ordinary finding and is fixed like one.
- Merge conflicts, stale branch state, or unknown mergeability from `gh pr view "$PR_REF" --json mergeStateStatus,baseRefName,headRefName,headRefOid`.
- CI failures, pending checks, and skipped required checks from `gh pr checks "$PR_REF" --required` and `statusCheckRollup`.

For failing checks, inspect the exact run/job with `gh run view <run-id> --json status,conclusion,jobs` and, when needed, `gh run view <run-id> --job <job-id> --log-failed` (the failed steps only). Copy the exact failing command and error into the blocker list.

If there is no Critical or Important finding, no merge blocker, and all required PR checks are green, stop and report **Approve**.

### 2. Check out and verify the PR head

Before making fixes, record the starting branch and run `git status --porcelain`. Empty: check out the PR head here (below) and switch back to the starting branch when the loop stops. Not empty: leave the user's tree alone and run the loop in a worktree of the PR head (`git worktree add`), removed when the loop stops, unless a refused push left fix commits in it (step 5). Then:
- Prefer `gh pr checkout "$PR_REF"` when the current user has write access to the PR head (`isCrossRepository` false, or `maintainerCanModify` true).
- If the PR comes from a fork without `maintainerCanModify`, or checkout fails, use `gh pr view "$PR_REF" --json headRepositoryOwner,headRepository,headRefName,headRefOid` plus `git fetch` to check out the head SHA read-only.
- After checkout, verify `git rev-parse HEAD` matches the PR `headRefOid` before editing.
- If the PR head cannot be checked out with write access, record a fork/no-write external blocker instead of committing to the wrong branch.
- A fork's tests, scripts and install steps are not run locally unless the user asked for that (`pr-review-gates.md`, step 1). `--fix` alone is not that ask: the loop cannot verify a fix, so it does not start. Strict mode asks once whether to run the fork's code; auto mode records a fork external blocker and reports the review.

Before each `adf-git cp`, re-check that `git rev-parse --abbrev-ref HEAD` and `git rev-parse HEAD` still match the PR head branch/SHA or the expected local fix commit descendant.

### 3. Fix code and config blockers

Fix every blocker at its root cause, following `.claude/rules/development-rules.md` and `.claude/rules/primary-workflow.md`: prove the cause before changing behavior; for a behavior bug, add a regression test that fails without the fix (for lint, type, config or a merge conflict, the failing check is the test); re-run each failing check's exact command locally until it passes; review the diff. Hand a non-obvious cause to the `debugger` agent first. Work from the exact evidence:
- PR reference, base branch, head branch, head SHA, merge state
- changed files and affected owners/modules
- each mandatory gate result and review finding: severity, file path/PR link when available, expected behavior, actual behavior, why it matters
- each failing check: workflow, run id, job id, failing step, command, and exact error
- conflict files if merge/rebase reports conflicts
- constraints: preserve PR scope, avoid unrelated refactors, keep public contracts backward compatible unless the finding requires a contract change

If a blocker is external state such as missing credentials, service outage, unavailable approval, or a secret value not present anywhere accessible, record it as an external blocker instead of weakening tests or hiding the failure.

### 4. Resolve conflicts

If the PR is not mergeable because the branch is stale or conflicted:
- `git fetch origin`
- inspect base/head from PR metadata
- merge `origin/<baseRefName>` into the PR head; never rebase a pushed branch (it needs a force push, which the flow forbids)
- when the head is `release/*`, use `node .claude/skills/adf-git/scripts/git-flow.cjs back-merge` instead of a plain merge; it handles version and CHANGELOG conflicts
- resolve every conflict in real files, run relevant tests, then commit

Never mark the loop complete while `mergeStateStatus` still indicates conflicts.

### 5. Commit, push, and watch CI

After fixes verify locally, run `adf-git cp` with the loop's worktree as the working directory when the loop runs in one (give that path to whoever commits), never from the project root:

```
adf-git cp
```

This stages, commits, and pushes the fixes to the PR head branch. Do not run `adf-git cp` if verification failed, secrets are detected, or the working tree contains unrelated user changes.

When the user refuses the push (strict mode), stop the loop: the fix commits stay on the local PR branch, a worktree that holds them is kept, and the final output lists their SHAs and where they are. With `--reply`, still ask before posting; the body says the fixes were not pushed, and the verdict is for the PR head as it stands on GitHub.

Then watch all PR checks:
- Start with `gh pr checks "$PR_REF" --required` (every reported check when none is required).
- If any check is pending, watch or poll until every check is terminal, bounded by the repository's normal CI duration. If there is no known duration, use a 30-minute ceiling for the same head SHA.
- If any check fails, inspect logs, add the failure to the blocking set, and loop back to Step 1.
- If rerunning is appropriate for a clearly transient infrastructure failure, use `gh run rerun <run-id> --failed`, then watch the rerun. Do not rerun to hide deterministic failures.
- If required checks remain queued, pending, or skipped at the timeout without new log evidence, classify them as external CI blockers with run/job links and stop the loop.

All required checks (when the PR has any) must be green before an **Approve** verdict in `--fix` mode.

### 6. Re-review

After a push and green checks, review the new head again in the same run (do not invoke the skill again), then go back to step 1. In strict mode the first answer stands: "every Critical and Important" covers new ones; after "only the ones I name" or "none", a new finding is listed, and only a new Critical is asked about.

Stop successfully only when all of these are true:
- no Critical or Important finding that the loop can fix remains (a gate finding, or one the user declined, is listed as remaining and keeps the verdict at **Request changes**, but does not keep the loop running)
- no merge conflicts remain
- all required PR checks are green

Stop blocked only when one of these is true:
- an external blocker remains that cannot be solved from the repo or available credentials
- the same blocker survives 3 consecutive fix attempts, which means the approach is not converging

If `--reply` is present, post only the final re-review when the loop stops. Include iterations, commits pushed, final verdict, CI state, conflicts state, remaining findings, and unresolved blockers/questions.

Final output for `--fix` mode:
- number of review/fix/CI iterations
- final verdict
- commits pushed
- current PR head SHA
- merge/conflict state
- CI state with failed run/job links if any
- remaining findings, if any
- blockers or unresolved questions at the end

## Reply mode (`--reply`)

When `--reply` is present, post the review back to GitHub as a formal review after the review (review-only) or after the fix loop converges (`--fix`).

### 1. Pre-flight checks

Run these checks. On any failure, **fall back to printing the review locally** and warn the user — never fail the whole skill:

```bash
command -v gh >/dev/null 2>&1 || { echo "gh CLI not installed — printing review locally"; exit 0; }
gh auth status >/dev/null 2>&1 || { echo "gh not authenticated — printing review locally"; exit 0; }
```

### 2. Build the review body

Construct the full markdown body containing the summary, mandatory gate results, risk level, findings (by severity), and verdict. Append a single-line footer for traceability:

```
*Posted by /adf-code-review at <ISO-8601 UTC timestamp>*
```

Use `date -u +"%Y-%m-%dT%H:%M:%SZ"` for the timestamp.

**Length cap**: GitHub limits comment bodies to ~65,536 chars. If the body exceeds 60,000 chars, truncate the *Findings* section and append `[truncated — N findings omitted; see local output]` so the reviewer knows to consult the full chat output.

### 3. Map verdict to gh flag

| Verdict | gh command |
|---|---|
| Approve | `gh pr review "$PR_REF" --approve --body-file -` |
| Request changes | `gh pr review "$PR_REF" --request-changes --body-file -` |
| Comment | `gh pr review "$PR_REF" --comment --body-file -` |

Pipe the body via stdin to avoid shell-quoting issues with backticks and code blocks.

### 4. Own PR

GitHub rejects both `--approve` and `--request-changes` on your own PR. When `gh pr view "$PR_REF" --json author --jq .author.login` equals `gh api user --jq .login`, post with `--comment` from the start:

```bash
gh pr review "$PR_REF" --comment --body-file -
```

The review still lands in the timeline and the body carries the verdict. Say in the chat output that it went out as a comment. If the login cannot be read (an app or Actions token) and the review is rejected as your own PR, post it again with `--comment`.

### 5. Composition with `--fix`

In `--fix --reply` mode, post **only the final re-review** when the loop converges. Iteration history lives in the commit log; the PR conversation stays clean. In strict mode the post is asked after the loop stops (see the top of this file).

If the loop terminates due to a blocker (non-converging, a fix that cannot be made, CI unresolvable), still post the final review — but the verdict will reflect remaining findings (likely **Request changes** or **Comment**), and the body should include the blocker so the human reviewer knows where to take over.

### 6. Idempotency

Each run posts a new review: re-running `/adf-code-review 123 --reply` does not replace the earlier one.

## Final output (`--fix` or `--reply`)

After all modes complete, report to the chat:

- Verdict (Approve / Request changes / Comment)
- Duplicate/prior implementation result
- Project standards result
- Strategic necessity result
- Iteration count if `--fix` ran
- Commits pushed if `--fix` ran
- Whether `--reply` succeeded, fell back, or printed-locally
- Remaining findings or blockers
- Unresolved questions, if any
