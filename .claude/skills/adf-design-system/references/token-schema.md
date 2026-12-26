# W3C Design Token Schema & Validation

Reference for W3C Design Token Community Group (DTCG) format.

## Token Structure

Each token is a JSON object with required fields:

```json
{
  "$type": "color",
  "$value": "#1a73e8",
  "$description": "Primary brand color"
}
```

### Required Fields

| Field | Type | Description |
|-------|------|-------------|
| `$type` | string | Token type (see Supported Types); an alias may omit it (see Aliases) |
| `$value` | varies | Value matching the type spec |

Optional: `$description` (string, human-readable purpose) and `$extensions` (object, custom metadata such as theme info).

## Supported Types

| Type | `$value` Format | Example |
|------|-----------------|---------|
| `color` | Hex string (#RRGGBB or #RRGGBBAA) | `"#1a73e8"` |
| `dimension` | Number + px/rem/em string, or `{"value": n, "unit": "px"\|"rem"}` | `"16px"`, `"1rem"`, `{"value": 16, "unit": "px"}` |
| `fontFamily` | Array of font name strings | `["Inter", "sans-serif"]` |
| `fontWeight` | Number (100-900) or keyword | `400`, `"bold"` |
| `duration` | Number + ms/s string, or `{"value": n, "unit": "ms"\|"s"}` | `"200ms"`, `{"value": 200, "unit": "ms"}` |
| `cubicBezier` | Array of 4 numbers (x: 0-1, y: unrestricted) | `[0.4, 0, 0.2, 1]` |
| `number` | Plain number | `1.5` |
| `shadow` | Object: color, offsetX/Y, blur, spread | See below |
| `border` | Object: color, width, style | See below |
| `typography` | Object: fontFamily, fontSize, fontWeight, lineHeight, letterSpacing | See below |
| `gradient` | Array of gradient stops | See below |
| `strokeStyle` | String or object with dashArray/lineCap | See below |
| `transition` | Object: duration, delay, timingFunction | See below |

**Dimension and duration (DTCG 2025.10 §8.2, §8.5):** both the string and the object form validate; `value` is a number, not a string or boolean. Write strings by default. Export: `css` and `tailwind` print objects as strings (`1.5rem`); `json-flat` keeps values as written; `native` gives px and ms numbers (rem and em times 16, s times 1000).

**Color format note:** Hex strings are widely supported and recommended for interoperability. The W3C DTCG 2025.10 spec also defines a structured color format with `colorSpace`/`components` for wide-gamut colors — use that when Display P3 or OKLCh precision is needed.

### Composite Type: `shadow`
```json
{
  "$type": "shadow",
  "$value": {
    "color": "#00000026",
    "offsetX": "0px",
    "offsetY": "4px",
    "blur": "8px",
    "spread": "0px"
  }
}
```

### Composite Type: `border`
```json
{
  "$type": "border",
  "$value": {
    "color": "#e0e0e0",
    "width": "1px",
    "style": "solid"
  }
}
```

### Composite Type: `typography`
```json
{
  "$type": "typography",
  "$value": {
    "fontFamily": ["Inter", "system-ui", "sans-serif"],
    "fontSize": "16px",
    "fontWeight": 400,
    "lineHeight": "1.5",
    "letterSpacing": "0px"
  }
}
```

### Composite Type: `gradient`
```json
{
  "$type": "gradient",
  "$value": [
    { "color": "#1a73e8", "position": 0 },
    { "color": "#34a853", "position": 1 }
  ]
}
```

### Composite Type: `strokeStyle`
```json
{
  "$type": "strokeStyle",
  "$value": {
    "dashArray": ["4px", "8px"],
    "lineCap": "round"
  }
}
```
String shorthand also valid: `"solid"`, `"dashed"`, `"dotted"`.

### Composite Type: `transition`
```json
{
  "$type": "transition",
  "$value": {
    "duration": "200ms",
    "delay": "0ms",
    "timingFunction": [0.4, 0, 0.2, 1]
  }
}
```

## Token Groups

Tokens organized in nested groups. Groups inherit `$type` from parent:

```json
{
  "color": {
    "$type": "color",
    "primary": {
      "500": { "$value": "#1a73e8" },
      "600": { "$value": "#1557b0" }
    },
    "neutral": {
      "50":  { "$value": "#fafafa" },
      "900": { "$value": "#171717" }
    }
  }
}
```

When a group sets `$type`, child tokens inherit it (no need to repeat).

## Aliases

A `$value` that is exactly `"{color.neutral.900}"` points to another token (DTCG 2025.10 §7.1.1).

- The target is a whole token, never a group; `$root` tokens and references into a composite's property (`{shadow.card.color}`) are not supported.
- Chains are followed (§7.2.2); a cycle is an error for every token in it (§7.2.3).
- A token without its own `$type` takes its target's type, before any group `$type` (§5.2.2).
- Strings inside composite values (shadow colour, gradient stop) may be aliases.
- The validator checks all of this; the exporter resolves aliases in every format.
- **Write literal values in `tokens.json`** (no aliases): the mockup skill's Tailwind converter copies base values verbatim and reads no theme files. Aliases are fine in `themes/*.json`.

## Themes

Files: `tokens.json` (base, shared) and `themes/<name>.json` (overrides, e.g. `light.json`, `dark.json`) under `<docs>/design/design-system/`.

- Theme values override base; missing keys fall back to base.
- Each theme file has `$extensions.theme.name` at its root (`description` is optional).
- Palette tokens (`color.primary.500`) stay in base only. Semantic tokens (`color.semantic.*`) have stubs with default values in base, and each theme overrides them.
- A theme file holds only overrides, and only keys that exist in `tokens.json`.

```json
{
  "$extensions": { "theme": { "name": "dark", "description": "Dark theme" } },
  "color": {
    "semantic": {
      "background": { "$value": "{color.neutral.900}" },
      "foreground": { "$value": "#fafafa" }
    }
  }
}
```

## Naming Conventions

- Use **kebab-case** for token names: `font-size`, `line-height`
- Use **dot notation** for referencing: `color.primary.500`
- Group hierarchy: `category.variant.scale` (e.g., `spacing.section.lg`)
- Max nesting depth: 4 levels

## Validation Rules

### Schema Checks
1. Every token must have a `$type`: its own, the target's for an alias, or one inherited from the parent group
2. Every token must have `$value` matching its type format
3. `$type` must be one of the supported types listed above
4. Color hex values must be valid 6 or 8 digit hex (#RRGGBB or #RRGGBBAA)
5. Dimension values are a number + unit string (px, rem, em) or `{"value", "unit": "px"|"rem"}`; duration values a number + ms/s string or `{"value", "unit": "ms"|"s"}`
6. fontWeight must be 100-900 (multiples of 100) or a valid keyword
7. fontFamily `$value` must be an array of strings, not comma-separated
8. cubicBezier x-values (indices 0, 2) must be in [0, 1]; y-values unrestricted

### Security Sanitization
Reject any `$value` containing:
- `url(` — prevents external resource loading
- `expression(` — prevents CSS expression injection
- `@import` — prevents stylesheet injection
- `<script` — prevents XSS
- `javascript:` — prevents JS protocol injection
- `eval(` — prevents code execution
- `var(--` — prevents CSS variable injection in token values
- `data:` — prevents data URI content injection

### Consistency Checks
1. No duplicate token names within the same group
2. Aliases must resolve. Errors: `points to no token`, `points to a group, not a token`, `is circular (a -> b -> a)`, and `resolves to $type "x" but the token's $type is "y"` (only when the token has its own `$type`). Theme aliases resolve against base merged with that theme
3. Theme files must have `$extensions.theme.name`, must not introduce keys absent from `tokens.json`, and should only contain overrides
4. Semantic tokens present in one theme should exist in all themes (warning)

### Error Reporting Format
```
[SEVERITY] path.to.token: description
  [ERROR] color.primary.500: $value "#xyz" is not valid hex
  [WARN]  color.primary.deep.dark.x: exceeds recommended 4-level nesting depth
  [INFO]  themes/dark.json: 3 tokens override base
```
