# Workspace files

Two JSON files, one source per fact. Loader messages name the field, never the value.

## `adf-workspace.json` (workspace root)

Its presence makes the project a workspace.

```json
{
  "version": 1,
  "client": "tcx",
  "product": "tcx",
  "org": ["acme", "tcx-client"],
  "repo": "https://github.com/acme/tcx-workspace",
  "roleDirs": ["services", "apps", "contracts", "infra"],
  "members": [
    {
      "name": "order",
      "path": "services/order",
      "repo": "https://github.com/acme/tcx-order.git",
      "branch": "develop",
      "git": { "flow": "off", "enforcement": "ask", "mainBranch": "develop" }
    }
  ]
}
```

| Field | Rule |
|---|---|
| `version` | `1` |
| `client`, `product`, member `name` | `^[a-z0-9][a-z0-9-]{0,62}$`; names and paths are unique |
| `org` | Non-empty array of unique owner names: the trusted owners. `check` warns on a member whose repo owner is not listed |
| `repo` | The workspace's remote as `https://host/owner/name`, no credentials |
| `roleDirs` | Optional; unique names matching `^[a-z][a-z0-9-]{0,30}$`; default `services`, `apps`, `contracts`, `infra`. `docs`, `plans`, `worktrees` are reserved. |
| member `path` | Exactly `<roleDir>/<dir>`, posix, one of `roleDirs` |
| member `repo` | A remote URL, a `file://` URL or an absolute path; never credentials, never a leading `-` |
| member `branch` | Optional branch name |
| member `git` | Required: `flow` is `release-train`, `trunk` or `off`; `enforcement` is `off`, `ask` or `deny`; `mainBranch` is a branch name |

A member added with `init --add-member` has no `branch` and the default `git` (`off`, `ask`, `main`); `init` rewrites the manifest when it appends members, so hand formatting is lost. Unknown keys warn, they do not fail. `bootstrap --protocol ssh|https|auto` picks the clone protocol; `auto` follows the workspace's `origin`.

## `docs/architecture/system-map.json` (under `paths.docs`)

Components, roles, transports and contracts; valid in a monorepo and a workspace.

```json
{
  "version": 1,
  "archetype": "exchange",
  "roles": { "frontend": ["fe", "web", "frontend", "interface", "ui"] },
  "components": [
    {
      "name": "order",
      "member": "order",
      "role": "backend",
      "stack": "nestjs",
      "calls": [{ "to": "matching-engine", "via": "kafka", "topic": "orders.new" }],
      "consumes": ["tcx-proto"]
    }
  ],
  "contracts": [{ "id": "tcx-proto", "kind": "proto", "member": "tcx-proto" }]
}
```

### The `member` join

- In a workspace, components and contracts carry `member` (an existing manifest member) and an optional `subpath` inside it. The loader derives `path` and `repo` from the manifest; stored `path`, `repo` and `org` are ignored with a warning.
- In a monorepo (no manifest), components carry `path`; contracts carry `path` and an optional `repo` for a contract kept in another repo. `org` is read from the map.
- `init` in workspace mode converts a map placed by `path` before writing anything: an entry gets the member whose path equals it, else the member whose path contains it (the rest becomes `subpath`), else the one member named like the entry. `path`, `repo` and the top-level `org` go; `calls`, `consumes`, `produces` and order stay. An entry with no member stops `init` with nothing written.
- Callers are derived (the inverse of `calls`) and never stored.

### Rules

- Component names and contract ids match the name pattern above and are unique.
- `calls[].to` names a component; `via` is `grpc`, `rest`, `kafka`, `amqp`, `websocket`, `db` or `other`.
- `consumes` and `produces` name contract ids. Seeded `kind` is `proto` for a `buf.yaml` or `buf.work.yaml` in the contract dir or a `.proto` at most 5 directories down. `kind` is `proto`, `openapi`, `asyncapi`, `json-schema`, `abi`, `graphql` or `other`.
- **Strings that are later printed** (`role`, `stack`, `topic`, `subpath`, `path`, `client`, `product`, role aliases) must match `^[A-Za-z0-9][A-Za-z0-9 ._/:@-]{0,120}$` and must not contain `--`.

### Archetypes

`archetype` is optional: a name written by `init --archetype <id>` or `seed-map --archetype <id>`, which merge the archetype's role aliases into `roles` (existing aliases stay). A shipped archetype is `templates/archetypes/<id>.json` with `id` (equal to the file name), `description`, `roles` (role to name aliases), `expectedRoles` and `expectedContractKinds`. `check` prints, as information only, each expected role no component has and a note when no contract has an expected kind. An unshipped id is a warning; an id with path characters fails map validation.

| Archetype | Roles it adds | Expected roles | Expected contract kinds |
|---|---|---|---|
| `exchange` | gateway: gateway, gw; auth: auth, iam, sso; backend: order, trading; engine: matching; admin: admin, backoffice | gateway, auth, backend, engine, frontend, admin, mobile, infra | proto, json-schema |
| `nest-service-monorepo` | backend: service, worker; gateway: gateway | gateway, backend | proto, openapi |

### Roles

A component name maps to a role by its last `-` segment, then the whole name; no match is `unknown`. A map with its own `roles` replaces these defaults entirely; with no alias match the seed uses the detected stack.

| Role | Aliases |
|---|---|
| frontend | fe, web, frontend, interface, ui |
| backend | be, api, backend, service, server |
| smart-contract | sc, contracts, contract |
| engine | engine, matching-engine |
| mobile | mobile, app, ios, android |
| infra | infra, devops, deploy |
| bot | bot |
| sdk | sdk, lib, libs |

| Stack (detected) | Marker | Fallback role |
|---|---|---|
| nestjs | `@nestjs/core` in `package.json` | backend |
| react-native | `react-native` | mobile |
| vue | `vue` or `nuxt` | frontend |
| maven | `pom.xml` | backend |
| foundry | `foundry.toml` | smart-contract |
| python | `pyproject.toml`, `requirements.txt` | backend |

## Generated blocks

`init` keeps two managed blocks derived from `roleDirs`; edit `roleDirs` and re-run `init`. A block with damaged markers is reported and left alone.

| File | Lines per role dir | Purpose |
|---|---|---|
| `.gitignore` | `/<roleDir>/`, plus `worktrees/` | Members are never committed into the workspace repo |
| `.ignore` | `!/<roleDir>/` | Grep skips gitignored paths; this lets it search members from the root |

## Member back-reference

`sync` writes a marker at the member root (workspace only) and a generated block into each component's `AGENTS.md` and `CLAUDE.md` (workspace and monorepo). It never commits, pushes or opens a PR.

### `.adf-workspace.json` (member root, committed)

Fields, as JSON keys:

| Field | Rule |
|---|---|
| `adf` | `1`. A file of this name without `"adf": 1` is not ADF's: `sync` keeps it and warns |
| `workspace` | The manifest `repo`, canonical; without it no marker is written |
| `host` | Host of `workspace`; `attach` accepts only a URL on this host |
| `org` | Copy of the manifest `org`: the owners `attach` trusts (URL owner and the member's `origin` owner) |
| `client`, `product` | Copied from the manifest when set |
| `component` | The member's main component: the one at the member root, else the first |

`sync` writes a missing marker and rewrites one that is ours and differs from the manifest. One marker per member.

### System context block (component `AGENTS.md` and `CLAUDE.md`)

Both files carry the same block between `<!-- adf:system-context begin -->` and `<!-- adf:system-context end -->`, except that a `CLAUDE.md` with the line `@AGENTS.md` (or `@./AGENTS.md`, in its first 200 lines, not in a fenced block) imports it and gets none; `sync` removes a block left there (an edited one needs `--force`); until then `--check` fails. Text outside the markers is never touched, line ends included. The first line inside is the stamp:

```
<!-- adf:system-context v=4 source=0123456789ab hash=0123456789abcdef -->
```

- `v`: block format version; another version is `outdated` and `sync` rewrites it without `--force`.
- `source`: first 12 characters of the workspace commit (`-dirty` with uncommitted map changes, `unknown` outside git). Informational.
- `hash`: first 16 hex digits of the SHA-256 of the bullets (`- ` lines, `\r` removed), the fixed ones included, so a hand-edited safety line reads `edited`. The heading, the generated-from sentence and the `Workspace repo:` line are not hashed.

The bullets, each value in backticks: `Product`, `Client`, `Component` (role, stack), `Called by (derived)`, `Calls`, `Consumes`, `Produces`, `System doc`; lists sorted. Four fixed bullets follow: `Safety` (no reading or printing of `.env*` files, keys or credentials; ask before destructive commands; no `--no-verify`; stop when a hook refuses a commit or push), `Git` (stage files by name; never force-push the main or a `release/*` branch), `PR base` (from `git-flow.cjs status` and `git-workflow.md`) and `Rules` (the workspace repo's or the root `AGENTS.md`).

| State | Meaning | `sync` | `--check` |
|---|---|---|---|
| `missing` | no block (the file exists) | appends it | fails for `CLAUDE.md`; for `AGENTS.md` only when `CLAUDE.md` imports it or is absent |
| `current` | stamped hash equals the fresh hash | nothing | passes |
| `stale` | block untouched, but the map changed | replaces it | fails |
| `edited` | bullets differ from the stamped hash, an unknown line was added, the stamp or markers are damaged | skips; `--force` replaces (never with damaged markers) | fails |
| `outdated` | stamp `v` is not current | replaces it | passes |

A component with neither file is reported `no CLAUDE.md (run workspace.cjs scaffold)`; `sync` never creates one but still writes the member's marker. An absent `AGENTS.md` is `agentsBlock: "n/a"`, a symlinked one `"symlink"` and skipped. A member whose `CLAUDE.md`, `AGENTS.md` or marker has uncommitted changes is skipped as a whole unless `--force`. `--check` also fails when a marker is missing or differs from the manifest.
