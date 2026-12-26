# Shared Phases (All Modes)

These phases apply once the plan has passed its plan gate. `.claude/rules/primary-workflow.md` sets the general steps (implement the plan, test, review the diff, update the plan status); this reference adds bootstrap-specific guidance.

## Implementation

Bootstrap-specific notes:
- Use main agent to implement step by step per plan in `./plans`
- Use `ui-ux-designer` subagent for frontend per `./docs/design/design-system/`
- Assets: the user supplies them or the designer writes SVG; open images with `Read` to check them
- Run type checking and compile after each phase

## Testing

Bootstrap-specific notes:
- Write real tests — NO fake data, mocks, cheats, tricks, temporary solutions
- `tester` subagent runs tests → report to main agent
- If failures: `debugger` subagent → fix → repeat until all pass
- Do not ignore failed tests to pass build/CI

## Code Review

Bootstrap-specific notes:
- `code-reviewer` subagent reviews the diff, with the plan path
- If critical issues: fix → retest → repeat
- Report summary to user when all tests pass and code reviewed

## Documentation

After code review passes. Use `docs-manager` subagent to create/update:
- `./docs/README.md` (≤300 lines)
- `./docs/architecture/codebase-summary.md`
- `./docs/requirements/prd.md` (Product Requirements Document, with business goals)
- `./docs/conventions/code-standards.md`
- `./docs/architecture/system-architecture.md`

Use `project-manager` subagent to create:
- `./docs/requirements/roadmap.md`
- Update plan/phase status to complete

## Onboarding

Guide user to get started with the project:
- Ask 1 question at a time, wait for answer before next
- Example: tell the user which variables to set (names from `.env.example`), where to get each value and where to set it; never ask for a key or any other secret value, and never read or write `.env*` files
- If user requests config changes, repeat until approved

## Final Report

1. Summary of all changes, brief explanations
2. Guide user to get started + suggest next steps
3. Ask user if they want to commit/push:
   - If yes: `git-manager` subagent to commit (and push if requested)
   - `--fast` mode: keep the same commit approval gate; speed mode does not imply git automation

**Report rules:**
- In reports, prefer brevity over full sentences
- List unresolved questions at end, if any
