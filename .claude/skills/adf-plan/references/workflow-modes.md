# Depths, Shapes and Steps

## Choosing the Depth

SKILL.md "Planning Depth" decides. The user never has to name anything: read their words and the work, default to light, and state the choice and the reason in one line. Do not stop to ask about depth: `SKILL.md` says when to mention Thorough and go on.

A risk verdict of STOP starts no audit and ends the planning (`risk-verdict.md`): none of the step lists below runs past writing `plan.md`, and the implementation prompt of the Context Reminder is not shown.

## Scope Challenge Integration

Read the request's cues first. Then Step 0 (Scope Challenge, see `scope-challenge.md`) runs before the depth is settled and can influence it:
- **EXPANSION** → consider research or two approaches
- **REDUCTION** → light
- **HOLD** → keep the chosen depth

A depth, shape or step the request asked for stays; the answer moves only what you chose yourself.

The scope challenge is skipped for a trivial task or when the request asks for speed.

## Light (default)

Scope challenge → Codebase reading → Plan → Hydrate Tasks. No researchers.

1. Scope challenge, by the rule above
2. Read codebase docs (`docs/architecture/`, `docs/conventions/code-standards.md`); scout the code the request touches when the docs do not answer
3. Write the plan yourself; spawn the `planner` subagent only when the codebase reading would flood your context
4. Audit and validation only by the rule in `SKILL.md` (workflow steps 6 and 7)
5. Hydrate tasks (unless the request said no tasks)
6. **Context reminder:** `{absolute-plan-path}/plan.md`

A request for speed stays here even when something is unknown, unless it also asks for research: name the unknown in the plan's Risk Assessment.

## Research

Research → Scout → Plan → Hydrate Tasks.

1. Spawn max 2 `researcher` agents in parallel, one per unknown the repo cannot show (different aspects, max 5 calls each)
2. Read codebase docs; if stale/missing: use the built-in `Explore` agent to search the codebase
3. Gather research + scout report filepaths → pass to `planner` subagent, or write the plan yourself when your context allows
4. Audit and validation only by the rule in `SKILL.md` (workflow steps 6 and 7)
5. Hydrate tasks (unless the request said no tasks)
6. **Context reminder:** `{absolute-plan-path}/plan.md`

## Thorough

Only when the request asks for the most careful plan (`SKILL.md`, "Planning Depth"). Suited to major refactors touching 5+ areas with meaningful architectural debt.

Research → Per-phase scouting → Plan → Audit → Validate → Hydrate Tasks.

1. Spawn 2-3 `researcher` agents for high-level architecture analysis
2. Read all relevant docs and use the built-in `Explore` agent across the affected areas
3. For EACH planned phase, run focused scout work to:
   - inventory files to create, modify, or delete
   - count existing tests and identify missing coverage
   - list functions or interfaces that need test protection
   - identify duplicated code or risky dependency edges
4. Planner embeds the scout data into each phase file
5. Run audit review
6. Run validation
7. Hydrate tasks (unless the request said no tasks)
8. Output the standard context reminder with `{absolute-plan-path}/plan.md`

### Thorough Phase Requirements

Each phase file of a thorough plan should include:
- a file inventory table
- a test scenario matrix
- a function or interface checklist
- a dependency map for that phase

## Tests first

When the request asks for tests first, at any depth and with any shape, every implementation phase gets this structure:

```
Phase N: [Topic]
├── Step A: Write tests for current behavior
├── Step B: Add shared infrastructure or seams
├── Step C: Refactor existing code
└── Step D: Verify compile + tests
```

Each such phase should include:
- **Tests Before**: regression coverage written before refactoring
- **Refactor**: code changes those tests protect
- **Tests After**: new tests for new behavior created during the phase
- **Regression Gate**: compile/type-check + test command that must pass after
  the refactor

## Parallel (shape)

Plan with file ownership → Hydrate Tasks with dependency graph.

1. The steps of the chosen depth up to writing the plan (researchers only when the depth is Research or Thorough)
2. Planner creates phases with:
   - **Exclusive file ownership** per phase (no overlap)
   - **Dependency matrix** (which phases run concurrently vs sequentially)
   - **Conflict prevention** strategy
3. plan.md includes: dependency graph, execution strategy, file ownership matrix. The matrix may be written as each phase's `touches` (see [plan-contract.md](./plan-contract.md)), which a parallel executor can read; the prose matrix stays allowed.
4. Hydrate tasks: `addBlockedBy` for sequential deps, no blockers for parallel groups
5. Audit and validation only by the rule in `SKILL.md` (workflow steps 6 and 7)
6. **Context reminder:** `{absolute-plan-path}/plan.md`, built in parallel: one `fullstack-developer` agent per phase

### Parallel Phase Requirements
- Each phase self-contained, no runtime deps on other phases
- Clear file boundaries — each file modified in ONE phase only
- Group by: architectural layer, feature domain, or technology stack
- Example: Phases 1-3 parallel (DB/API/UI), Phase 4 sequential (integration tests)

## Two approaches (shape)

Research → Scout → Plan 2 approaches → Compare → Hydrate Tasks.

1. The steps of the chosen depth up to writing the plan, at least Research steps 1-3
2. Planner creates 2 implementation approaches with:
   - Clear trade-offs (pros/cons each)
   - Recommended approach with rationale
3. Someone can answer: present both and ask which. Nobody can answer (auto mode, a headless run): pick the recommended one and record both options and the reason in `## Decisions`
4. Audit and validation of the selected approach only by the rule in `SKILL.md` (workflow steps 6 and 7)
5. Hydrate tasks for the selected approach (unless the request said no tasks)
6. **Context reminder:** `{absolute-plan-path}/plan.md`

## Task Hydration

| Depth or shape | Task Granularity | Dependency Pattern |
|----------------|------------------|--------------------|
| Light, Research | Phase + critical steps | Sequential + step deps |
| Thorough | Phase + per-phase inventories | Sequential + validation gates |
| Parallel | Phase + steps + ownership | Parallel groups + sequential deps |
| Two approaches | After the approach is selected | Sequential chain |

See `task-management.md` for TaskCreate patterns and metadata.

## Post-Plan Audit Review

Adversarial audit that spawns hostile reviewers to find flaws before validation.

**Runs when:** by the rule in `SKILL.md`, workflow step 6 (a thorough plan, the request, or the user's choice at the handoff).

A risk verdict of STOP starts no audit: it ends the planning (`risk-verdict.md`).

**Invocation:** Use the `Skill` tool to invoke `adf-plan` with `audit` as the first argument:
```
Skill(skill: "adf-plan", args: "audit {plan-directory-path}")
```

**Sequence:** Audit runs BEFORE validation because:
1. Audit may change the plan (added risks, removed sections, new constraints)
2. Validation should confirm the FINAL plan, not a pre-review draft
3. Validating first then auditing would invalidate validation answers

## Post-Plan Validation

Check `## Plan Context` → `Validation: mode=X, questions=MIN-MAX`:

| Mode | Behavior |
|------|----------|
| `prompt` | Ask: "Validate this plan with interview?" → Yes (Recommended) / No |
| `auto` | Use the `Skill` tool: `Skill(skill: "adf-plan", args: "validate {plan-directory-path}")` |
| `off` | Skip validation |

**Invocation (when prompt mode, user says yes):** Use the `Skill` tool to invoke `adf-plan` with `validate` as the first argument:
```
Skill(skill: "adf-plan", args: "validate {plan-directory-path}")
```

**Runs when:** by the rule in `SKILL.md`, workflow step 7 (a thorough plan, the request, or the user's choice at the handoff). The table above applies only where that rule allows validation; an explicit request in words, for validation or for a thorough plan, wins over `off`; with `off` the handoff leaves its validation option out. The handoff option is the `prompt` question, asked once: a thorough plan asks at step 7, and the handoff then leaves the option out.

## Context Reminder

After plan creation, output user-choice next steps with the **actual absolute path**:

| Plan | Implementation prompt |
|------|-----------------------------|
| Any depth, Two approaches | `Implement the plan at {path}/plan.md` |
| Parallel | `Implement the plan at {path}/plan.md, one fullstack-developer agent per phase` |

Implementation follows `.claude/rules/primary-workflow.md` ("Implementing a plan"). If the request asked for tests first, each phase already lists its tests before the code changes they protect, so the implementer writes them first.

> **Best Practice:** Run `/clear` before implementing to reduce planning-context carryover.
> Then, if the user chooses implementation, give the prompt above.
> Skip approval stops only when the user explicitly asks for autonomous implementation.

**Why absolute path?** After `/clear`, the new session loses previous context.
Always include the absolute path after presenting the plan so the user can choose a next step safely.

## Pre-Creation Check

Check `## Plan Context` in injected context:
- **"Plan: {path}"** → Ask "Continue with existing plan? [Y/n]" (nobody can answer: continue only when the request is about that plan, otherwise create a new one)
- **"Suggested: {path}"** → Branch hint only, ask if activate or create new
- **"Plan: none"** → Create new using `Plan dir:` from `## Naming`

After creating: `node .claude/scripts/set-active-plan.cjs {plan-dir}`
Pass plan directory path to every subagent during the process.
