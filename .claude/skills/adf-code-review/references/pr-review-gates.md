# PR Review Gates

Use in the PR mode of `adf-code-review`. They run on top of the normal review and can produce findings even when the code itself is correct. The findings format at the end is what `--fix` and `--reply` consume (`pr-fix-and-reply.md`).

### 1. Understand the PR
- Read the PR title, description, and linked issues: `gh pr view <PR> --json title,body,author,comments,additions,deletions,changedFiles,isCrossRepository,reviews,reviewDecision`.
- Open change requests from people (`reviews`, `reviewDecision`) go into the report, verified like any feedback.
- The PR head for the worktree of Core 3: `git fetch <the PR's remote> pull/<n>/head`, then `FETCH_HEAD`. A review-only run never checks out the PR in the user's tree.
- For a PR from a fork (`isCrossRepository`), read the code but do not run its tests, scripts or install steps unless the user asked for that; say what was not run.
- Understand the intent and scope of the changes
- Compare stated scope vs `additions`/`deletions`/`changedFiles` — a wide gap is itself a signal
- Extract 3-7 concrete search terms from title/body/changed API names/routes/files. Use them, one or two at a time, for duplicate and prior-work checks.

### 2. Run mandatory gates

Run these gates before final verdict. They can produce findings even when the code itself is correct.

**Duplicate / prior implementation gate**
- Check whether the same outcome was already implemented, merged, opened, or rejected by someone else.
- Search GitHub PRs/issues and git history with the extracted terms:
  - `gh pr list --state all --search "<one or two terms>" --json number,title,state,mergedAt,author,headRefName,url`, once per term or pair (one query matches only items that contain all its words)
  - `gh issue list --state all --search "<one or two terms>" --json number,title,state,closedAt,url`, the same way
  - `git log --all -i --grep="<term1>" --grep="<term2>" --oneline --decorate -20` (one `--grep` is matched as a whole phrase; several are OR'd)
- Exclude the current PR from duplicate results before judging overlap.
- Grep the codebase for touched symbols, routes, command names, config keys, or UI labels that may indicate existing implementation.
- If a merged PR already satisfies the outcome, mark an **Important** duplicate finding and request closing or retargeting the PR.
- If an open PR overlaps materially, mark **Important** unless this PR is clearly the chosen successor and explains why.
- If there is partial prior art, review whether the PR extends it instead of creating a parallel implementation.

**Project standards gate**
- Prefer existing project docs in this order: `CLAUDE.md`, `AGENTS.md`, `docs/conventions/code-standards.md`, `docs/architecture/system-architecture.md`, `docs/requirements/prd.md`, `docs/requirements/roadmap.md`, then nearby package/module docs.
- If no standards doc exists, scan the codebase for naming, structure, package manager, test commands, error handling, file-size limits, i18n, security, and architecture patterns. Say in the report that the conventions are inferred, and suggest writing the standards doc as a follow-up; never create one during a review or inside someone's PR.
- Check the PR against the documented or inferred standards. Do not rely on generic best practices when project standards are available.
- If standards conflict or are stale, cite the conflict and use current code plus repo docs as evidence.

**Strategic necessity gate**
- Review as the project owner/creator/senior maintainer, not only as a code reviewer.
- Ask whether the PR creates clear value: user outcome, roadmap alignment, revenue/profit potential, security improvement, price-positioning leverage, maintainer toil reduction, reliability, or compliance.
- Do not require every PR to make money; bug fixes, security fixes, support-cost reductions, and cleanup with measurable maintenance value count.
- If the PR is correct but unnecessary, duplicates roadmap work, expands scope away from the product direction, or adds maintenance burden without clear value, mark an **Important** product-risk finding.
- If value depends on a business call the code cannot answer, list it as an unresolved question at the end.

### 3. Check for issues

On top of Core 2 and 3 in `SKILL.md` (read beyond the diff, verify before concluding):

**Correctness**
- Logic errors, off-by-one, nil/null dereference
- Missing error handling or swallowed errors
- Race conditions in concurrent code
- Edge cases not handled

**Security**
- Injection (SQL, XSS, command, SSRF, path traversal)
- Hardcoded secrets or credentials
- Missing input validation at system boundaries
- Authentication/authorization gaps

**Breaking changes**
- API contract changes (request/response shapes, status codes)
- Database schema changes without migrations
- Config format changes without backwards compatibility
- Removed or renamed exports/public interfaces

**Code quality (anti-slop — terse checklist)**
LLM-assisted PRs commonly introduce code that *runs fine* but pollutes the codebase. Scan the diff for these high-signal patterns:

- New file in dumping-ground dirs (`utils/`, `helpers/`, `lib/common/`, `*manager.ts`) without a clear domain anchor
- Parallel reimplementation of a utility that already exists in the repo (grep for prior art)
- New abstraction (interface + factory + builder) with only one caller — premature
- New config flag for behavior that should be hardcoded
- Defensive paranoia — try/catch around code that cannot throw; null checks on typed-non-null params
- Catch-and-swallow — `catch (e) { console.log(e) }` or `catch { return null }`
- Over-comment — comments paraphrasing code (`// increment counter` next to `counter++`)
- One-line wrappers that add indirection with no value
- Re-implementing stdlib (`chunk`, `range`, `groupBy`) when language or existing dep covers it
- `any` widening, `@ts-ignore`, `// eslint-disable` introduced to silence (not fix) warnings
- Phantom test coverage — tests that exercise lines without meaningful assertions
- Unused imports / exports / parameters / variables introduced
- File grows past the project's size limit (commonly 200 lines) without splitting
- Diff size doesn't match scope ("fix typo" with +800/−60)
- Touches files unrelated to stated purpose
- New dependency that the diff does not import, or uses for one trivial call
- Tests skipped, deleted or loosened to get green (`it.skip`, `t.Skip`, `@pytest.mark.skip`, a removed assertion): **Important**
- Commit messages with generic LLM phrasing ("improve code quality and enhance maintainability")

When several of these fire, or the diff adds more than 300 lines, name the pattern and its cost (duplicated logic to keep in sync, an untestable layer), not the author: flag code, never people. Do not flag a null check or try/catch at a system boundary, a one-line wrapper that names a domain concept, or repetition below three uses. No concrete cost in this codebase, no finding.

**Project-specific compliance**
- Check the diff against the conventions the Project standards gate found: the ones those docs state, or the ones inferred from the code

**Testing**
- Are new code paths covered by tests?
- Are edge cases tested?
- Watch for phantom coverage (assertions that always pass)

### 4. Summarize findings

Present your review as:

**Summary**: 1-2 sentence overview of what the PR does.

**Risk level**: Low / Medium / High — based on scope, complexity, and breakage potential.

**Mandatory gates**:
- Duplicate / prior implementation: clear | overlap found | duplicate found
- Project standards: docs found | inferred from code | conflicted
- Strategic necessity: clear value | questionable | not justified

**Findings**: by severity, on the one scale of Core 4 in `SKILL.md` (Critical, Important, Suggestion). Critical and Important both block, and `--fix` collects both.

> Anti-slop severity rule: **structural** slop (new dumping-ground file, parallel reimpl, abstraction with one caller, schema change without migration, large file growth) → **Important**. **Micro** slop (over-comments, defensive paranoia, one-line wrappers) → **Suggestion**. This keeps `--fix` from churning the diff with cosmetic rewrites the original author won't recognize.

**Verdict**: Approve, Request changes or Comment, as Core 4 in `SKILL.md` defines them. Suggestions alone do not stop an Approve.
