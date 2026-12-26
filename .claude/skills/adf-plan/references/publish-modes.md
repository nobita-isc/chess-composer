# Publish Modes: HTML page, GitHub issue, wiki

Load this when the request asks for the plan as an HTML page, for a GitHub issue for the plan, or for the plan on the wiki (`SKILL.md`, "Planning Depth": an issue or a wiki page only when the request names the plan as the thing to publish). Each runs after the audit and validation gates, on the final reviewed plan. A risk verdict of STOP publishes nothing: no `plan.html`, issue or wiki page; the reply names each one the request asked for (`risk-verdict.md`).

## HTML Output Mode

When the request asked for the plan as HTML, use the `frontend-design@claude-plugins-official` plugin
when it is installed before composing the HTML artifact; otherwise style it
directly from the project's design system, if any.

**Artifact rules:**
- Write the primary output as `plan.html` in the selected plan directory.
- The HTML file must be self-contained: inline CSS and JavaScript, no build
  step, no network-required assets.
- If generated image assets are used, embed selected images as data URIs so
  `plan.html` remains portable; keep source images under `{plan-dir}/assets/`
  for review only.
- Generate `plan.html` after audit and validation gates so the HTML reflects
  the final reviewed plan. Markdown files produced for gate
  compatibility are not the user-facing deliverable in this mode.
- If another workflow requires `plan.md` (for example the GitHub issue), keep
  `plan.md` as a concise index that points to `plan.html`; do not duplicate the
  full plan body unless a downstream implementation handoff explicitly needs it.
- Include accessible responsive UI, keyboard-friendly controls, and reduced
  motion handling.

**Content requirements:**
- Plan overview and phase roadmap.
- Main page must show a concise outline summary for every phase: title, status,
  priority, dependencies, objective, 3-6 key bullets, related files,
  success criteria highlights, and test/validation gate when known.
- Each phase outline must open a detail modal rendering the full phase markdown:
  headings, lists, checkboxes, tables, fenced code, inline code, blockquotes,
  links, horizontal rules, and frontmatter metadata. Escape raw HTML unless a
  trusted sanitizer is bundled inline.
- User flows.
- Diagrams and charts rendered directly in HTML/CSS/SVG/Canvas.
- Interactive affordances such as tabs, filters, expandable risks, or chart
  toggles when useful.
- Citations as visible URLs for external sources, GitHub issues, docs, and
  any web references used.
- Decisions section, with the `Review later: yes` entries marked.

**Generated illustration requirements:**
- If `imagegen`, built-in `image_gen`, or `create_image` is available, generate
  1-3 raster illustrations for the HTML.
- Prompt style: technical sketch, watercolor wash, hand-drawn engineering
  notebook, ink linework, warm paper, muted red/gold accents, no text, no logo,
  no watermark.
- If image generation is unavailable or fails, continue with typographic
  diagrams / CSS-only structure and state the limitation in the final response.

**Design direction:**
- Use the editorial magazine style contract from the user's supplied guideline
  when present; otherwise use this built-in contract.
- Use warm paper `#faf7f2`, paper panels `#f0ebe1`, ink `#0a0a0a`, muted
  `#6b6258`, accent red `#b8232c`, hairline dividers, serif display, mono
  labels, and restrained sans body.
- Use print-editorial structure: cover section, running mono slide tags/folios,
  generous whitespace, asymmetric grids, rule lines, pull quotes, stat bands,
  and fixed nav dots when useful.
- Avoid gradients, drop shadows, rounded cards, pure white backgrounds, generic
  SaaS styling, decorative bokeh/orbs, emoji icons, and hidden instructions.
- Use accent only for italic serif emphasis, eyebrows, active states, left
  rules, and small data highlights. Include subtle CSS paper grain.
- Keep typography readable on mobile and desktop; no horizontal scrolling.

## GitHub Issue Mode

When the request asked for an issue for the plan, create or update a GitHub issue after validation and
audit gates finish and before implementation handoff.

**Required issue fields:**
- Branch name from `git branch --show-current`.
- Plan summary.
- Repo-relative link to `plan.md`.
- Repo-relative link to `plan.html` when the request asked for the plan as HTML.
- Repo-relative link to the brainstorm report when one exists; otherwise state
  `Brainstorm report: None found`.
- Decisions marked `Review later: yes` when present; otherwise state `Decisions to review: None`.
- Acceptance criteria from the validated plan.

**Required label:** `ready to review`.

**Issue creation rules:**
```bash
gh label list --json name --jq '.[].name' | grep -Fx "ready to review" >/dev/null \
  || gh label create "ready to review" --color "0E8A16" --description "Plan ready for human review"
gh issue create --title "<plan title>" --body-file "<body.md>" --label "ready to review"
```

- If an issue already exists for the same plan or branch, update/comment on it
  instead of creating a duplicate.
- Record the issue in `plan.md` `sources` as `"tracker: github-issue:<owner>/<repo>#<n>"`.
- All links posted to GitHub must be repo-relative. Do not post absolute local
  filesystem paths.
- Redact secrets, env values, tokens, customer data, private logs, and local
  machine-specific details before writing issue bodies or comments.
- If `gh` cannot create labels or issues, stop and report the exact error.

## HTML page and GitHub issue together

`plan.html` is the authoritative plan. Create a short companion `plan.md` index
only to satisfy the GitHub issue's stable `plan.md` link requirement. The issue
must include both relative links.

## AgentWiki Publish Mode

When the request asked for the plan on the wiki, publish the final reviewed plan artifact to AgentWiki
after validation/audit gates and, when an HTML plan was asked for too, after
`plan.html` generation.

**Availability check:**
1. Prefer AgentWiki CLI when `command -v agentwiki` succeeds and
   `agentwiki whoami` confirms auth.
2. If CLI is unavailable, use AgentWiki MCP tools when exposed in the session
   for document create/update, file upload, share links, or static site upload.
3. If neither is available or auth fails, do not block plan creation. Report
   "AgentWiki publish skipped" with the exact missing capability.

**Markdown/document publish:**
- Publish a reviewed Markdown artifact. If the plan spans `phase-*.md` files,
  create `{plan-dir}/wiki-publish.md` as a concise combined document or index
  before uploading.
- CLI path:
  ```bash
  agentwiki doc upload "{publish-md}" \
    --title "{plan title}" \
    --description "{short summary}" \
    --category "plans" \
    --tags "plan,{repo-slug},{branch}" \
    --json
  agentwiki doc publish "{document-id}" \
    --description "{short summary}" \
    --json
  ```
- If public publish is not desired or unavailable, use
  `agentwiki doc share "{document-id}" --json` and report the share URL.

**HTML/static-site publish:**
- For an HTML plan, upload the self-contained `plan.html`:
  ```bash
  agentwiki sites upload "{plan-dir}/plan.html" \
    --description "{plan title} - plan HTML artifact" \
    --auto-summary
  ```
- Capture the returned site URL and include it in the final response. If
  an issue for the plan was asked for too, comment on or update the issue with the wiki URL.

**MCP fallback:**
- Use AgentWiki MCP document tools for Markdown content when available
  (`document_create`/`document_update`, upload, share-link equivalents).
- Use MCP static-site upload only if the active toolset exposes that exact
  capability. Do not fake a hosted URL from a raw file upload.

**Security rules:**
- Redact secrets, env values, tokens, customer data, private logs, and
  local-machine-only paths before publishing.
- Prefer repo-relative paths and public-safe summaries.
- Publish only final reviewed artifacts; do not publish intermediate research
  notes unless the user explicitly asks.

## Final Response

- When the request asked for the plan as HTML, respond with the `plan.html` path, the companion `plan.md`
  index path when one exists, and a short note that HTML is authoritative.
- When the request asked for an issue for the plan, respond with the GitHub issue URL and confirm the
  `ready to review` label was applied.
- When the request asked for the plan on the wiki, respond with the AgentWiki document/share/site URL when
  published, or state the exact reason publishing was skipped.
