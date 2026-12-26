# Merge PR Workflow

Run from the main session, not `git-manager`: Step 2 edits code and runs skills and subagents, which `git-manager` cannot do, and merging needs the user's go-ahead at that moment. Show the PR list and the strategy, and ask before the first merge. When nobody can answer (auto mode, a headless run), the request that names the PRs is the go-ahead for those PRs and for nothing else (see Step 6); so is the exception for autopilot in `.claude/rules/deployment.md`, for the merge it names. `git-manager` may only run the mechanical `gh` and `git` commands when told to.

## Variables
- PR_REFS: one or more PR numbers or GitHub PR URLs
- READY_LABEL: `ready to ship`

## Step 1: Parse and Inspect

Require at least one PR ref:

```bash
gh auth status
gh repo view --json nameWithOwner,defaultBranchRef
for pr in "$@"; do
  gh pr view "$pr" --json number,url,title,baseRefName,headRefName,isCrossRepository,mergeStateStatus,statusCheckRollup
done
```

If any PR ref is invalid, from another repo, closed, or not visible to `gh`, stop before reviewing or merging any PRs.

## Step 2: Review, Fix, Reply

For each PR, activate:

```bash
/adf-code-review <PR number or URL> --fix --reply
```

Do not label or merge until `adf-code-review` reports all of these:
- verdict is **Approve** or explicitly merge-ready
- no Critical or Important findings remain
- no merge conflicts remain
- the checks the PR reports are terminal and green (a PR with no checks has nothing to wait for)

If a PR still needs changes, stop the entire merge batch. Report:
- PR number/URL
- remaining findings or blockers
- exact failed checks or merge state, if any
- recommended next action

## Step 3: Apply Ready Label

Ensure the label exists, then apply it to each reviewed-ready PR:

```bash
gh label list --json name --jq '.[].name' | grep -Fx "ready to ship" >/dev/null \
  || gh label create "ready to ship" --color "0E8A16" --description "Reviewed and ready to merge"
gh pr edit "$PR_REF" --add-label "ready to ship"
```

If labeling fails for any reason other than an already-existing label, stop and report the exact `gh` error.

## Step 4: Merge

Merge reviewed-ready PRs one at a time in the order provided.

Before each merge:
- re-read `mergeStateStatus`, `baseRefName`, `headRefName` and `statusCheckRollup`
- when `gh pr checks "$PR_REF"` reports checks, wait until they pass, and do not merge over a red or pending check ("no checks reported" means there are none)
- for a PR from a fork (`isCrossRepository`), run nothing from it locally: rely on the checks the PR reports. When it reports none, strict mode asks once whether to run the fork's code here; when nobody can answer, stop the batch and report a fork blocker. For other PRs, run the project's tests and lint once at the PR head, and stop on a failure: check the PR out in the main checkout when it is clean (`gh pr checkout "$PR_REF"`), else in a temporary worktree after installing dependencies with the project's lockfile command; when neither works, stop and report. Afterwards return to the branch you started on
- take the merge method from the flow, never from habit: `node .claude/skills/adf-git/scripts/git-flow.cjs check-pr --base <base> --head <head> --json` prints `strategy` (`squash` or `merge`)
- retarget any open PR based on this PR's head branch before `--delete-branch` (deleting a base branch closes its child PRs)

Pass the method explicitly, so `gh` never prompts:

```bash
gh pr merge "$PR_REF" --delete-branch "--$STRATEGY"
```

Do not use `--auto`: on a repo without branch protection (GitHub Free private repos) it merges at once, green or not. The `git-flow-guard` hook denies it there.

After a release or hotfix PR merges (head `release/x.y.z` or `hotfix/...`), tag the merge; a feature merge needs no tag. Capture the merge commit and head first (Step 5 may be skipped when there is no CI), and let `tag-release` fetch the commit when this clone lacks it. Where `git-flow.cjs status` says the adf-git-guards workflow tags, skip this and let it run:

```bash
read -r MERGE_SHA HEAD_BRANCH < <(gh pr view "$PR_REF" --json mergeCommit,headRefName --jq '[.mergeCommit.oid, .headRefName] | @tsv')
node .claude/skills/adf-git/scripts/git-flow.cjs tag-release --sha "$MERGE_SHA" --head "$HEAD_BRANCH" --remote origin
```

Optionally publish it: `gh release create <tag> --verify-tag --notes-file <(node .claude/skills/adf-git/scripts/git-flow.cjs release-notes --tag <tag>)`.

Never force push. Never direct-push to protected target branches.

## Step 5: Watch Target-Branch CI

Only when the PR had checks or the repo has workflows for the target branch (`gh run list --branch "$BASE_BRANCH"` shows some); otherwise report "no CI" and go on to the next PR.

After each merge, capture the base branch and merge commit:

```bash
gh pr view "$PR_REF" --json baseRefName,mergeCommit
```

Watch CI/deploy workflows for that merge commit on the target branch:

```bash
gh run list --branch "$BASE_BRANCH" --commit "$MERGE_SHA" --json databaseId,status,conclusion,name,url
gh run watch "$RUN_ID" --exit-status
```

If no workflow appears immediately, poll briefly before deciding there are no workflows for the merge commit.

## Step 6: Target-Branch CI Failure

Only where Step 5 found CI. If target-branch CI fails, merge nothing more from the batch while it is red:

1. Inspect failed logs:
   ```bash
   gh run view "$RUN_ID" --json status,conclusion,jobs
   gh run view "$RUN_ID" --job "$JOB_ID" --log
   ```
2. If the failure is transient infrastructure, rerun failed jobs once:
   ```bash
   gh run rerun "$RUN_ID" --failed
   ```
3. If the failure is deterministic and repo-fixable, report the workflow, run id, job id, command, exact error and the fix you propose. The go-ahead given before the first merge covered the listed PRs only; a follow-up fix needs its own:
   - Strict: ask before opening the follow-up branch and PR, and ask again before merging that PR.
   - Nobody can answer (auto mode, a headless run): open no branch or PR and merge nothing; stop with the report.
4. An approved follow-up fixes the root cause on a new branch, following `.claude/rules/development-rules.md` (prove the cause, a regression test that fails without the fix, re-run the failing command until it passes); hand a non-obvious cause to the `debugger` agent first. Its PR goes through Steps 2 to 5 like any other.

Each follow-up go-ahead covers one action: opening one follow-up PR, or merging it. If target-branch CI is still red after that merge, or the blocker is outside the repo, stop and report; never loop.

## Output Format

```text
reviewed: PR #123 approve, checks green
labeled: PR #123 ready to ship
merged: PR #123 into dev (merge SHA abc123)
CI: green for abc123 (or: no CI)
```

If blocked:

```text
stopped: PR #123 not merge-ready
reason: <finding/check/merge blocker>
suggestion: <next action>
```
