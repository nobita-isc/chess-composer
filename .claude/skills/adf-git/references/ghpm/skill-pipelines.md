# Skill Pipelines

Use this reference to chain skills around GitHub as the handoff ledger.

A pipeline lists what may follow what; it is not a go-ahead. Every step below that writes outside the working tree (an issue or Project change, a comment, a new issue, a commit, a push, a PR) runs only when the user asked for it in this session. Strict: ask before each one the request did not name. Nobody can answer (auto mode, a headless run): do only the ones the request named and list the others as proposed.

## Intake To Plan

```text
adf-git (issues) -> Explore -> researcher -> adf-plan
```

1. `adf-git` (issues): create or update issue with outcome, constraints, labels, project fields.
2. `Explore` agent: locate repo files and risks; comment findings back to issue.
3. `researcher` agent: research unstable APIs or external dependencies; attach report link.
4. `adf-plan`: create implementation plan; link plan path in issue.

## Plan To Code

```text
adf-git (issues) -> implement the plan -> run the tests -> adf-code-review -> adf-git
```

1. Move issue/project status to In Progress.
2. Implement the scoped work by `.claude/rules/primary-workflow.md`.
3. Run the test suite; comment the evidence.
4. `adf-code-review`: review changed code; create follow-up issues for non-blocking items.
5. `adf-git cp`: commit/push branch; link commit to issue.

## Bugfix

```text
adf-git (issues) -> fix at the root cause (debugger agent when unclear) -> run the tests -> adf-code-review <PR> --fix
```

Use when GitHub issue/CI/PR reports breakage. Keep the root cause, failing command, and fixed verification in the issue comments.

## Release

```text
adf-git (issues) -> adf-git ship [beta|official] -> adf-code-review <PR> --fix --reply -> adf-git (issues)
```

1. Ensure issue has release scope and acceptance criteria.
2. Run ship mode requested by user.
3. Review the PR and fix its Critical and Important findings (strict mode asks before the first fix and the first push).
4. Add final issue comment with PR URL, checks, remaining follow-ups.

## Human Handoff

```text
adf-git (issues) -> adf-brief
```

Use when another human or session needs continuation:

- `adf-brief`: summarize branch/worktree/unfinished work.
- `project-manager` agent: reconcile local plan status if plans exist.
- `adf-git` (issues): write canonical handoff comment and update Project `Next Action`.

## Automation Ideas

- Auto-label new issues with `status:triage`.
- Move issue to Ready when required fields/checklist exist.
- Mark Blocked when label `agent:human-needed` appears.
- Comment on stale In Progress items with last PR/check evidence.
- Generate weekly status issue from project items and CI runs.
- Open follow-up issue when PR review marks deferred work.
