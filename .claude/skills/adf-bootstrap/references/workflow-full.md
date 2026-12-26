# Full Interactive Workflow (`--full`)

**Thinking level:** Ultrathink
**User gates:** Every major phase requires user approval before proceeding.

## When Nobody Can Answer

In ADF auto mode or a headless run nobody answers the questions and gates below, so do not wait at them:
- Step 1: take the requirements from the request; where it leaves a choice open, take the smallest reading that fits it.
- Steps 2 and 3: continue with the option the research recommends.
- Step 4: design only when the request describes a user interface or asks for a design.
- Step 5: the plan gate of `.claude/rules/primary-workflow.md` applies (`code-reviewer` reviews the plan).
- Step 6: no onboarding questions, list the variables to set in the final report; do not commit or push unless the request asked for it.

Record each assumption and choice under `## Decisions` in the plan written in Step 5, with `Review later: yes`, and list them in the final report.

## Step 1: Clarify Requirements

Use `AskUserQuestion` to probe user's request, constraints, true objectives.
- Ask 1 question at a time, wait for answer before next
- Question everything — don't assume
- Challenge assumptions — best solution often differs from initial vision
- Continue until 100% certain about requirements

## Step 2: Research

Spawn multiple `researcher` subagents in parallel:
- Explore request validity, challenges, best solutions
- Keep every report ≤150 lines

**Gate:** Present findings to user. Proceed only with approval.

## Step 3: Tech Stack

1. Ask user for preferred tech stack. If provided, skip to step 4.
2. Use `planner` + multiple `researcher` subagents in parallel to find best-fit stack
3. Present 2-3 options with pros/cons via `AskUserQuestion`
4. Write approved tech stack to `./docs` directory

**Gate:** User approves tech stack before continuing.

## Step 4: Wireframe & Design

1. Ask user if they want wireframes/design. If no → skip to Step 5.
2. Use `ui-ux-designer` + `researcher` subagents in parallel:
   - Research style, trends, fonts (predict Google Fonts name, NOT just Inter/Poppins), colors, spacing, positions
   - List the assets the design needs (logo, icons, images) and where each comes from
3. `ui-ux-designer` creates:
   - Design system at `./docs/design/design-system/` (design principles, tokens, catalog, themes)
   - Wireframes in HTML at `./docs/design/wireframes/`
4. If no logo provided: draft an SVG logo as a hand-written SVG file or ask the user for one
5. Screenshot wireframes with Playwright (`npx playwright install chromium` once, then `npx playwright screenshot <url> <file>`) → save to `./docs/design/wireframes/`

**Gate:** User approves design. Repeat if rejected.

**Image tools:** open images and screenshots with `Read` to check them; logos and icons are SVG written by hand or come from the user.

## Step 5: Planning

Activate **adf-plan** skill with the requirements; ask for the unknowns to be researched and the plan audited
- Planner creates directory using `## Naming` pattern
- `plan.md` holds what the Plan Contract asks (requirements, decisions, the phases table); the how goes in the phase files (`phase-XX-*.md`)
- Present pros/cons of plan

**Gate:** User approves plan. Do not start implementing without approval.

## Step 6: Implementation → Final Report

Load `references/shared-phases.md` for remaining phases.

Implement the approved plan by `.claude/rules/primary-workflow.md` ("Implementing a plan"): phase by phase, tests until green, `code-reviewer` on the diff, plan status updated. Report to the user after each phase.
