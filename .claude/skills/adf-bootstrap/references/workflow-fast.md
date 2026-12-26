# Fast Workflow (`--fast`)

**Thinking level:** Think hard
**User gates:** Fast pre-planning path, then the plan gate of `.claude/rules/primary-workflow.md`.

## Step 1: Combined Research & Planning

All research happens in parallel, then feeds into planning:

**Parallel research batch** (spawn these simultaneously):
- 2 `researcher` subagents (max 5 sources each): explore request, validate idea, find solutions
- 2 `researcher` subagents (max 5 sources each): find best-fit tech stack
- 2 `researcher` subagents (max 5 sources each): research design style, trends, fonts, colors, spacing, positions
  - Predict Google Fonts name (NOT just Inter/Poppins)
  - List the assets the design needs (logo, icons, images) and where each comes from

Keep all reports ≤150 lines.

## Step 2: Design

1. `ui-ux-designer` subagent analyzes research, creates:
   - Design system at `./docs/design/design-system/` (design principles, tokens, catalog, themes)
   - Wireframes in HTML at `./docs/design/wireframes/`
2. If no logo provided: draft an SVG logo as a hand-written SVG file or ask the user for one
3. Screenshot wireframes with Playwright (`npx playwright install chromium` once, then `npx playwright screenshot <url> <file>`) → save to `./docs/design/wireframes/`

**Image tools:** open images and screenshots with `Read` to check them; logos and icons are SVG written by hand or come from the user.

No design gate in fast mode — proceed directly to planning.

## Step 3: Planning

Activate **adf-plan** skill with the requirements; say speed matters and that the research is done, and give it the research report paths
- Skip research (already done above)
- Read codebase docs → create plan directly
- Plan directory using `## Naming` pattern
- `plan.md` holds what the Plan Contract asks (requirements, decisions, the phases table); the how goes in the phase files (`phase-XX-*.md`)

No extra gate before planning. Implementation keeps review gates: the rule's plan gate applies before the first source edit (the user approves the plan; when nobody can answer, `code-reviewer` reviews it), unless the user separately asked for `--auto`.

## Step 4: Implementation → Final Report

Load `references/shared-phases.md` for remaining phases.

Implement the plan by `.claude/rules/primary-workflow.md` ("Implementing a plan"):
- Skips redundant research because planning already happened
- Keeps review gates: the plan gate before code, tests until green, `code-reviewer` on the diff; drop the approval stop only when the user explicitly asked for autonomous bootstrap
- Updates the plan status as each phase finishes

**Note:** Fast mode optimizes setup speed, not approval bypass. Use `git-manager` only after implementation, tests and review are done and the user asked to commit.
