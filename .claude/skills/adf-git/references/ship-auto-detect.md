# Auto-Detection Logic

Detect the test runner and review scope from project files. Targets and versions come from the git workflow.

## Test Runner Detection

Check in order (first match wins):

| Check | Test Command |
|-------|-------------|
| `package.json` → `scripts.test` exists and is not npm's placeholder (`no test specified`) | `npm test` |
| `Makefile` → has `test:` target | `make test` |
| `pytest.ini` OR `pyproject.toml` has `[tool.pytest]` | `pytest` |
| `Cargo.toml` exists | `cargo test` |
| `go.mod` exists | `go test ./...` |
| `Gemfile` + `Rakefile` with test task | `bundle exec rake test` |
| `build.gradle` or `build.gradle.kts` | `./gradlew test` |
| `pom.xml` | `mvn test` |
| `mix.exs` | `mix test` |
| `deno.json` | `deno test` |

**Detection script:**
```bash
# The test script of this folder's own package.json, read without npm: inside a workspace member npm answers for the
# workspace, and a host may have node without npm. Empty for no script, a broken file or no package.json.
npm_test=""
if [ -f package.json ]; then
  if command -v node >/dev/null 2>&1; then
    npm_test="$(node -e 'try { const s = (JSON.parse(require("fs").readFileSync("package.json", "utf8").replace(/^\uFEFF/, "")).scripts || {}).test; if (typeof s === "string") process.stdout.write(s); } catch (e) {}' 2>/dev/null || true)"
  else
    npm_test="$(grep -o '"test"[[:space:]]*:[[:space:]]*"[^"]*' package.json 2>/dev/null | head -n 1 || true)"
    grep -q 'no test specified' package.json 2>/dev/null && npm_test=""
  fi
fi
if [ -n "$npm_test" ] && ! printf '%s' "$npm_test" | grep -q 'no test specified'; then
  echo "npm test"
elif [ -f Makefile ] && grep -q '^test:' Makefile 2>/dev/null; then
  echo "make test"
elif [ -f pytest.ini ] || ([ -f pyproject.toml ] && grep -q '\[tool.pytest' pyproject.toml 2>/dev/null); then
  echo "pytest"
elif [ -f Cargo.toml ]; then
  echo "cargo test"
elif [ -f go.mod ]; then
  echo "go test ./..."
elif [ -f Gemfile ] && [ -f Rakefile ] && { grep -qE 'Rake::TestTask|Minitest::TestTask|^[[:space:]]*task[[:space:](]+[:"'\'']?test:?([^_:[:alnum:]]|$)' Rakefile 2>/dev/null || { [ -d test ] && grep -q 'Rails\.application\.load_tasks' Rakefile 2>/dev/null; }; }; then
  echo "bundle exec rake test"
elif [ -f build.gradle ] || [ -f build.gradle.kts ]; then
  echo "./gradlew test"
elif [ -f pom.xml ]; then
  echo "mvn test"
elif [ -f mix.exs ]; then
  echo "mix test"
elif [ -f deno.json ]; then
  echo "deno test"
else
  echo "NONE"
fi
```

**If NONE:** in strict mode use `AskUserQuestion` — "No test runner detected. Options: A) Provide test command (Recommended), B) Skip tests". When nobody can answer (auto mode, a headless run), take the test command from the project's CI workflow or docs; with none, continue without tests and write "Tests: none run (no test runner detected)" in the PR body and the final reply.

## Version Files

`/adf-git ship` does not choose versions. The version files are `git.versionFiles` in `.claude/config/adf-config.json`, written by `git-flow.cjs cut-release` and `bump-version`. When a project has no `package.json` and no `versionFiles`, `git-flow.cjs` names the manifest it found (`pyproject.toml`, `Cargo.toml`, `build.gradle`, `pom.xml`, `pubspec.yaml`, `*.csproj`) and the config to paste.

## Main Branch Detection

```bash
git symbolic-ref refs/remotes/origin/HEAD 2>/dev/null | sed 's@^refs/remotes/origin/@@'
```

Fallback: check if `main` or `master` exists:
```bash
git rev-parse --verify origin/main 2>/dev/null && echo "main" || echo "master"
```
