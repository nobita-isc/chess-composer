# Validate Workflow

Interview the user with critical questions to validate assumptions, confirm decisions, and surface potential issues in an implementation plan before coding begins.

## Plan Resolution

1. If `$ARGUMENTS` provided → Use that path
2. Else check `## Plan Context` section → Use active plan path
3. If no plan found → Ask user to specify path or create one first by describing the work to `/adf-plan`

## When Nobody Can Answer

In ADF auto mode or a headless run there is no interview. With no plan found, stop and say so. Otherwise run Steps 1 to 3, then in place of Step 4: for a failed claim, apply a correction only when a `file:line` proves it, else leave it in the `## Validation Log` (a glob-suggested alternative is not proof); answer every other question with its recommended option; record each correction and answer under `## Decisions` in `plan.md` with `Review later: yes`. Steps 5 to 7 run as written, except that nothing is asked: a contradiction the sweep cannot resolve is decided and recorded as `references/verification-roles.md` says, a failure with no proven correction is reported and the output then recommends revising the plan, and the next steps are listed, not asked. A plan whose risk verdict is STOP: report whether the finding holds; never change the verdict, pick one of its options, write phases or call the plan eligible for implementation. Those are the user's.

## Configuration

Check `## Plan Context` section for validation settings:
- `mode` - Controls auto/prompt/off behavior
- `questions` - Range like `3-8` (min-max)

## Workflow

### Step 1: Read Plan Files
- `plan.md` - Overview and phases list
- `phase-*.md` - All phase files
- Look for decision points, assumptions, risks, tradeoffs

### Step 2: Extract Question Topics
Load: `references/validate-question-framework.md`

### Step 2.5: Verification Pass (Auto-Scaled)

Before interviewing the user, verify plan accuracy against the actual codebase.
Load: `references/verification-roles.md`

**Guard:** If `## Audit Review` section already exists in `plan.md` with verification evidence, skip to Step 3 — limit this step to resolving any remaining `[UNVERIFIED]` tags only.

1. **Tier detection** — Count phases in the plan:
   - 1-2 phases → Light (Fact Checker only, 5 claims/phase)
   - 3-4 phases → Standard (Fact Checker + Contract Verifier, 10 claims/phase)
   - 5+ phases → Full (all 4 roles, 15+ claims/phase)
2. **For each active role at the current tier:**
   - Sample N claims per phase (per tier budget)
   - Run grep/glob to verify file paths, symbols, endpoints
   - Collect findings: VERIFIED | FAILED | UNVERIFIED
3. **Handle failures:**
   - Surface ALL failures as additional interview questions in Step 4 (with glob-suggested alternatives as "(Recommended)" options)
   - Never auto-correct plan files — all corrections require user confirmation via interview (nobody can answer: see "When Nobody Can Answer")
4. **Check `[UNVERIFIED]` tags** — Scan plan for planner-tagged unverified claims, attempt to resolve
5. **Append results** to `## Validation Log`:
   ```
   ### Verification Results
   - Claims checked: N
   - Verified: N | Failed: N | Unverified: N
   - Tier: Light|Standard|Full
   - Failures: [list with file:line evidence]
   ```

### Step 3: Generate Questions
For each detected topic, formulate a concrete question with 2-4 options.
Mark recommended option with "(Recommended)" suffix.

### Step 4: Interview User

**Present before asking:** before the first question, output a brief visible recap of the plan — phases, key decisions, and the assumptions/risks the interview will probe (5-10 bullets). The interview often runs in a fresh session where the user has not seen the plan body; questions referencing unseen plan content appear to come from nowhere. Internal reasoning is invisible — externalize it first.

Then use `AskUserQuestion` tool.
- Use question count from `## Plan Context` validation settings
- Group related questions (max 4 per tool call)
- Focus on: assumptions, risks, tradeoffs, architecture
- Write each question and option to stand alone: name the plan section or decision it refers to instead of assuming earlier turn text is visible

### Step 5: Document Answers
Add or append `## Validation Log` section in `plan.md`.
Load: `references/validate-question-framework.md` for recording format.

### Step 6: Propagate Changes to Phases
Auto-propagate validation decisions to affected phase files.
Add marker: `<!-- Updated: Validation Session N - {change} -->`

### Step 7: Whole-Plan Consistency Sweep
Load: `references/verification-roles.md` → "Whole-Plan Consistency Sweep".

After propagation, re-read `plan.md` and every `phase-*.md` file. Check the whole plan for stale or contradictory claims caused by the validation decisions.

Required checks:
- Search all plan files for old terms, renamed fields/APIs/files, rejected assumptions, and superseded validation decisions.
- Reconcile `plan.md` overview, phase summaries, implementation steps, success criteria, risk notes, and validation logs.
- If the same SQL/query/API/body/contract appears as both prose and embedded draft, update both copies or mark the unresolved conflict.
- Append `### Whole-Plan Consistency Sweep` to the current `## Validation Log`.
- If any unresolved contradiction remains, ask the user before recommending implementation.

## Output
- Number of questions asked
- Key decisions confirmed
- Phase propagation results
- Whole-plan consistency sweep results
- Recommendation: proceed or revise

## Next Steps
Present user-choice next steps with the absolute path:
> **Best Practice:** Run `/clear` before implementing to start with fresh context.
> If the user chooses implementation, the prompt is:
> ```
> Implement the plan at {ABSOLUTE_PATH_TO_PLAN_DIR}/plan.md
> ```
> **Eligibility:** If Verification Results show `Failed: 0`, the plan is eligible for implementation. Ask the user before proceeding. Skip approval stops only when the user explicitly asks for autonomous implementation. If `Failed: N > 0`, revise the plan before implementing. A plan whose risk verdict is STOP is not eligible for implementation, whatever the results: end with the finding and its options.
> **Why absolute path?** After `/clear`, the new session loses previous context.
> Fresh context helps Claude focus solely on implementation without planning context pollution.

## Important Notes
- Only ask about genuine decision points
- If plan is simple, fewer than min questions is okay
- Prioritize questions that could change implementation significantly
- Never recommend implementation until the whole-plan consistency sweep has no unresolved contradictions
