# Parallel Workflow (`--parallel`)

**Thinking level:** Ultrathink parallel
**User gates:** Design approval, then the plan gate of `.claude/rules/primary-workflow.md`. Implementation uses multi-agent parallel execution after the user approves the plan.

## Step 1: Research

Spawn max 2 `researcher` agents in parallel:
- Explore requirements, validation, challenges, solutions
- Keep reports ≤150 lines

No user gate — proceed automatically.

## Step 2: Tech Stack

Use `planner` + multiple `researcher` agents in parallel for best-fit stack.
Write to `./docs` directory (≤150 lines).

No user gate — proceed automatically.

## Step 3: Wireframe & Design

1. Use `ui-ux-designer` + `researcher` agents in parallel:
   - Research style, trends, fonts, colors, spacing, positions
   - Predict Google Fonts name (NOT just Inter/Poppins)
   - List the assets the design needs (logo, icons, images) and where each comes from
2. `ui-ux-designer` creates:
   - Design system at `./docs/design/design-system/` (design principles, tokens, catalog, themes)
   - Wireframes in HTML at `./docs/design/wireframes/`
3. If no logo: draft an SVG logo as a hand-written SVG file or ask the user for one
4. Screenshot with Playwright (`npx playwright install chromium` once, then `npx playwright screenshot <url> <file>`) → save to `./docs/design/wireframes/`

**Gate:** Ask user to approve design. Repeat if rejected.

**Image tools:** open images and screenshots with `Read` to check them; logos and icons are SVG written by hand or come from the user.

## Step 4: Parallel Planning

Activate **adf-plan** skill with the requirements; ask for phases that can be built in parallel
- Creates phases with **exclusive file ownership** per phase (no overlap)
- **Dependency matrix**: which phases run concurrently vs sequentially
- `plan.md` includes dependency graph, execution strategy, file ownership matrix
- Task hydration with `addBlockedBy` for sequential deps, no blockers for parallel groups

After planning, apply the plan gate before any source edit (the user approves the plan; when nobody can answer, `code-reviewer` reviews it). Skip the approval stop only if the user explicitly asked for autonomous bootstrap.

## Step 5: Parallel Implementation → Final Report

Load `references/shared-phases.md` for remaining phases.

Implement the plan by `.claude/rules/primary-workflow.md` ("Implementing a plan"):
- Read `plan.md` for dependency graph and execution strategy
- Launch multiple `fullstack-developer` agents in PARALLEL for concurrent phases
  - Pass: phase file path, environment info
- Use `ui-ux-designer` for frontend (check assets and screenshots with `Read`)
- Respect file ownership boundaries
- Run type checking after implementation
- Keep the review gates: `--parallel` controls execution shape, not approval bypass

Testing, review, docs, onboarding and the final report follow `shared-phases.md`.
