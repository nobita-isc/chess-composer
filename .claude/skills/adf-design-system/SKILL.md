---
name: adf-design-system
description: "Manages design systems: W3C design tokens (DTCG), component catalog, and themes (create, update, sync, validate, export)."
when_to_use: "Invoke to create, sync, validate, or export tokens, catalog, or themes."
user-invocable: true
argument-hint: "create|update|sync|validate|export|discover"
category: frontend
keywords: [design-system, tokens, components, themes, ui]
metadata:
  author: adf
  version: "1.0.0"
---

# Design System Management

Create and maintain W3C Design Tokens (DTCG), a component catalog and themes.

## Default (No Arguments)

With no argument, take the operation (the actions under Routing) from the request. When it is not clear: in strict mode ask with `AskUserQuestion` (header "Design System"), offering the 2 to 4 operations that fit; when nobody can answer (auto mode, a headless run), run nothing and list the operations.

## Routing

Parse `$ARGUMENTS` first word:

| Action | Read | Do |
|--------|------|----|
| `create` | `references/token-schema.md`, `references/component-catalog.md` | Follow Create below |
| `update` | `references/token-schema.md` | Edit the files, then run validate |
| `sync` | `references/token-schema.md` | If the Figma MCP `get_variable_defs` tool is available, map the variables to DTCG types and merge them into `tokens.json`; otherwise say so and continue with `create` or `update`. Never block on Figma |
| `validate` | `references/token-schema.md` | Run the validate script, report the result |
| `export` | `references/token-schema.md` | Run the export script |
| `discover` | `references/component-catalog.md`, `references/token-schema.md` | Scan the code, suggest tokens and write the catalog |
| empty | | See Default (No Arguments) |

## Files

Under `<docs>/design/design-system/` (the docs path from the session; default `docs/`):

- `design-principles.md`: visual principles, do's and don'ts (prose)
- `tokens.json`: base tokens, the source of truth
- `themes/<name>.json`: theme overrides (e.g. `light.json`, `dark.json`)
- `component-catalog.md`: component inventory

The scripts and the mockup skill read `tokens.json`; the scripts read `themes/`.

## Create

1. Get project type, audience, brand colors and typography with `AskUserQuestion`; when nobody can answer (auto mode, a headless run), take them from the request, the PRD and the existing styles, and list the assumptions in the reply.
2. Check text and UI colors against WCAG 2.1 AA (4.5:1 body text, 3:1 large text and UI parts).
3. Write `design-principles.md`, `tokens.json` and `themes/light.json`, `themes/dark.json` per `references/token-schema.md`.
4. Run `discover` for the catalog.
5. Run validate and fix every error.

## Scripts

Python stdlib only.

```bash
.claude/skills/.venv/bin/python3 .claude/skills/adf-design-system/scripts/validate-tokens.py [tokens-dir]
.claude/skills/.venv/bin/python3 .claude/skills/adf-design-system/scripts/export-tokens.py [tokens-dir] --format css|tailwind|json-flat|native [--theme light|dark] [--output file]
```

- `tokens-dir` defaults to `<docs>/design/design-system/`. Validate exits 0 when valid and 1 on errors.
- Export resolves aliases and exits 1 on a broken one; `native` writes px and ms numbers for mobile apps.
