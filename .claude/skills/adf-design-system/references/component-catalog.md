# Component Catalog

Lightweight component inventory for `docs/design/design-system/component-catalog.md`.

## Catalog Format

The catalog is a markdown file with a table of components:

```markdown
# Component Catalog

| Component | Description | Status | Source |
|-----------|-------------|--------|--------|
| Button | Primary action trigger with variants | stable | src/components/ui/button.tsx |
| Card | Content container with header/body/footer | stable | src/components/ui/card.tsx |
| Modal | Overlay dialog for focused interactions | beta | src/components/ui/modal.tsx |
| Tooltip | Deprecated — use Popover instead | deprecated | src/components/ui/tooltip.tsx |
| Tabs | Switchable content panels | | src/components/ui/tabs.tsx |
```

## Required Fields

| Field | Description | Example |
|-------|-------------|---------|
| Component | Display name (PascalCase) | `Button`, `DataTable` |
| Description | One-line purpose (no period) | `Primary action trigger with variants` |
| Status | Lifecycle stage | `stable`, `beta`, `deprecated`, or blank |
| Source | Relative path to source file | `src/components/ui/button.tsx` |

## Status Values

| Status | Meaning | Usage |
|--------|---------|-------|
| `stable` | Production-ready, API frozen | Safe for all use |
| `beta` | Functional but API may change | Use with caution |
| `deprecated` | Scheduled for removal | Migrate to replacement |
| (blank) | Not known from the code | Review before relying on it |

When marking `deprecated`, include replacement in description: `"Deprecated — use Popover instead"`.

## Discovery Workflow

The `discover` action scans the codebase for components:

1. Find component files with the Glob tool (not `find`) in the project's component folders.
2. Take the name from the export or file name and the description from the first doc comment.
3. Set Status by this rule, never by default:
   - `deprecated` only when the code marks it (`@deprecated`, a deprecation comment or warning) or an existing catalog row says so.
   - `beta` when the code marks it experimental or beta, or it is a placeholder or stand-in (disabled actions, TODO stubs).
   - `stable` only when the code or an existing catalog row says so.
   - Otherwise leave Status blank.
4. Record the relative source path.
5. Merge with the existing catalog: new components are appended; existing rows update the description, and the status only by the rule above; a component whose source file is gone loses its row.

## Guidelines

- Keep descriptions under 60 characters
- One component per row (no grouping rows)
- Sort alphabetically by component name
- Link source paths relative to project root
- Don't track internal/private components (prefixed with `_` or `Internal`)
- Don't document props, variants, or APIs — that's the component's own docs' job
