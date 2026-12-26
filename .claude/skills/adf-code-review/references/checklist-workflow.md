# Checklist-Based Review Workflow

How to apply structured review checklists during code review.

## When to Use

- Pre-landing review (from the `/adf-git ship` pipeline)
- Explicit request for checklist review
- Security audit before release

## Workflow

### 1. Load Checklists

Always load `checklists/base.md`. Add `checklists/web-app.md` and `checklists/api.md` when the "Detection" list at the top of each matches the diff or the package it touches. Both can apply (a Next.js app with API routes, an API with a React client).

### 2. Get the Diff

Use the diff the caller passes (`/adf-git ship` Step 5 does). Standalone, diff against the branch this work will merge into, not a hardcoded `main`:

```bash
git fetch origin --quiet
TARGET="origin/$(node .claude/skills/adf-git/scripts/git-flow.cjs pr-target 2>/dev/null)"
git rev-parse -q --verify "$TARGET^{commit}" >/dev/null || TARGET="$(git symbolic-ref --short refs/remotes/origin/HEAD)"
git diff "$(git merge-base "$TARGET" HEAD)"
git ls-files -o --exclude-standard   # new files the diff does not show
```

Read the FULL diff before flagging anything. Checklist suppressions require full context.

### 3. Two-Pass Review

**Pass 1 (CRITICAL) — Run first:**
- Scan diff against ALL critical categories (base + overlays)
- Each finding must include: `[file:line]`, problem, fix
- These block the `/adf-git ship` pipeline

**Pass 2 (INFORMATIONAL) — Run second:**
- Scan diff against ALL informational categories (base + overlays)
- Same format: `[file:line]`, problem, fix
- Included in PR body but don't block

A finding needs the evidence Core 3 of `SKILL.md` asks for. Before reporting a Pass 1 item, open the unchanged code that could make it a false positive: router-level auth, a unique index, a parameterized helper, token auth that makes CSRF moot.

### 4. Check Suppressions

Before reporting any finding, verify it's NOT in the suppressions list (bottom of `base.md`).

Key suppressions:
- Already addressed in the diff
- Readability-aiding redundancy
- Style/formatting issues
- "Consider using X" when Y works fine

### 5. Output

```
Pre-Landing Review: N issues (X critical, Y informational)

**CRITICAL** (blocking):
- [src/auth/login.ts:42] User input is interpolated directly into a query
  Fix: Use the project's parameterized query helper before passing user input

**Issues** (non-blocking):
- [src/api/users.ts:88] Magic number 30 for pagination limit
  Fix: Extract to constant `DEFAULT_PAGE_SIZE = 30`
```

### 6. Critical Findings

The checklist pass reports and stops. Under `/adf-git ship`, ship's Step 5 decides what happens to each critical finding. Anywhere else, fixing follows the mode gates in `SKILL.md`, and nothing is committed unless the user asked for a commit. A `code-reviewer` agent never edits or commits.

## Integration with /adf-git ship

`/adf-git ship` calls this workflow at Step 5 (`adf-git/references/workflow-ship.md`). Critical findings block the pipeline. Informational findings are included in the PR body.

## Integration with /adf-code-review

When invoked as part of standard code review, the checklist augments (not replaces) the Core review in `SKILL.md`. Checklist findings are merged with the review's own findings on the Core severity scale: CRITICAL is Critical; INFORMATIONAL is Important for a behavior defect, else Suggestion. Under `/adf-git ship` keep the two checklist labels: only CRITICAL blocks there.
