#!/usr/bin/env bash
# Production on Railway from the command line. The services are described in .railway/railway.ts.
# Order of the first setup: docs/conventions/deployment/production.md
set -euo pipefail
cd "$(dirname "$0")/.."

SERVICES=(api web) # in this order: a page never asks for an address that the server does not know yet
TUNNEL_PORT=${TUNNEL_PORT:-55433}
PROJECT=chess-composer
PROJECT_ID=980faaad-86a7-43fa-ae9d-0e2a2ba56ebb # names change, this does not
ENVIRONMENT=production
CODE=(packages docker .railway Dockerfile .dockerignore package.json package-lock.json)

usage() {
  cat <<'HELP'
npm run railway -- <command>

  plan             show what would change on Railway; changes nothing
  apply            make these changes; Railway asks first
  copy-data        copy the local database to Railway through a private tunnel
                   (interrupted: copy-data --allow-non-empty; compare only: copy-data --verify-only)
  admin-password   set the password of the account "admin" (another one: admin-password <name>);
                   the first time it makes the account
  deploy           test, then deploy the current main branch; only one service: deploy web, or deploy api

Once, before the first command: railway login, then railway link
HELP
}

fail() { echo "STOP: $*" >&2; exit 1; }

need_project() {
  command -v railway >/dev/null || fail "Install the Railway command line first: https://docs.railway.com/cli"
  local status
  status=$(railway status 2>/dev/null) || fail "Run 'railway login' and 'railway link' in this folder first."
  grep -Eq "^Project ID: +$PROJECT_ID\$" <<<"$status" && grep -Eq "^Environment: +$ENVIRONMENT\$" <<<"$status" ||
    fail "This folder is linked to something else than $PROJECT / $ENVIRONMENT. Run 'railway link'."
}

# A setting of the local app, read as the app reads it: from the shell, else from .env.
setting() { node --env-file-if-exists=.env -p "process.env.$1 || ''" 2>/dev/null; }

port_open() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

# Ends a program of ours with its children: the CLI leaves its ssh process running when it is only killed itself.
stop() {
  [ -n "$1" ] || return 0
  pkill -P "$1" 2>/dev/null || true
  kill "$1" 2>/dev/null || true
}

copy_data() {
  local app_port database source answer
  app_port=$(setting PORT)
  database=$(setting DATABASE_DRIVER)
  [ -n "$database" ] || [ -z "$(setting DATABASE_URL)" ] || database=postgres
  [ "$database" != postgres ] || fail "The local app uses Postgres (.env). This command copies the SQLite file only."
  port_open "${app_port:-3001}" && fail "The local app still runs on port ${app_port:-3001}. Stop it, so that nothing changes during the copy."
  port_open "$TUNNEL_PORT" && fail "Port $TUNNEL_PORT is in use. Choose another one: TUNNEL_PORT=55434 npm run railway -- copy-data"
  source=$(setting SQLITE_PATH)
  read -rp "Copy ${source:-packages/server/data/puzzles.db} to Railway, $PROJECT / $ENVIRONMENT? [y/N] " answer || true
  [ "$answer" = y ] || fail "Nothing was copied."

  tunnel=; copy=
  trap 'stop "$copy"; stop "$tunnel"' EXIT
  trap 'exit 130' INT TERM HUP
  # Its output holds the database password.
  railway connect postgres --tunnel-only --port "$TUNNEL_PORT" >/dev/null 2>&1 </dev/null &
  tunnel=$!
  echo "Opening a private tunnel to the database..."
  for _ in $(seq 1 60); do
    port_open "$TUNNEL_PORT" && break
    kill -0 "$tunnel" 2>/dev/null || break
    sleep 1
  done
  port_open "$TUNNEL_PORT" || fail "The tunnel did not open. It needs an SSH key that Railway knows: railway ssh keys add. Also check that postgres runs: railway service status --all"

  SQLITE_PATH=$source UPLOADS_DIR=$(setting UPLOADS_DIR) \
    railway run --service postgres --no-local -- node scripts/copy-data-through-tunnel.mjs "$TUNNEL_PORT" "$@" &
  copy=$!
  wait "$copy"
}

admin_password() {
  local first second username=${1:-admin}
  [[ $username =~ ^[A-Za-z0-9._@-]+$ ]] || fail "This name cannot be used here: $username"
  IFS= read -rsp "New password for $username (12 characters or more, with a capital, a small letter and a number): " first; echo
  [ "${#first}" -ge 12 ] || fail "Too short. Nothing was changed."
  IFS= read -rsp "Again: " second; echo
  [ "$first" = "$second" ] || fail "The two are different. Nothing was changed."
  # Through ssh to the running server, never into a variable: those can be read by everybody in the project.
  printf %s "$first" | railway ssh --service api -- node packages/server/src/cli/set-admin-password.js "$username" ||
    fail "Not confirmed. The reason is above; if there is none, check that api runs: railway service status --all"
}

need_current_main() {
  git fetch -q origin main
  [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || fail "This is not the current main branch: git switch main && git pull --ff-only"
  [ -z "$(git status --porcelain -- "${CODE[@]}")" ] || fail "There are changes that are not committed: git status"
}

deploy() {
  local code=0 answer service
  if [ $# -gt 0 ]; then
    [ $# = 1 ] && [[ " ${SERVICES[*]} " == *" $1 "* ]] || fail "Deploy what? Services: ${SERVICES[*]}"
    SERVICES=("$1")
  fi
  need_current_main
  docker info >/dev/null 2>&1 || fail "The tests need Docker, and it does not run."

  railway config plan --detailed-exit-code || code=$?
  [ "$code" = 0 ] || [ "$code" = 2 ] || fail "Railway could not compare the setup."
  if [ "$code" = 2 ]; then
    read -rp "Railway differs from .railway/railway.ts. Deploy without these changes? [y/N] " answer || true
    [ "$answer" = y ] || fail "Nothing was deployed. To make the changes: npm run railway -- apply"
  fi

  # The image has the npm of Node 24. Another npm can write a lock file that this one refuses.
  npx --yes npm@11 ci --dry-run --ignore-scripts --no-audit --no-fund >/dev/null ||
    fail "package-lock.json does not fit the npm of the image. Write it again: npx npm@11 install --package-lock-only"
  npm test
  npm run test:e2e
  npm run test:e2e:images
  need_current_main # the tests take a while
  # --ci waits for the result of the deploy; without it the command goes on with the app's log.
  for service in "${SERVICES[@]}"; do
    railway up --ci --service "$service" --message "$(git log -1 --format='%h %s')"
  done
  echo "Deployed. Checks after a deploy: docs/conventions/deployment/production.md#verify"
}

command=${1:-help}
[ $# -gt 0 ] && shift
case "$command" in
  plan) need_project; railway config plan "$@" ;;
  apply) need_project; railway config apply "$@" ;;
  copy-data) need_project; copy_data "$@" ;;
  admin-password) need_project; admin_password "$@" ;;
  deploy) need_project; deploy "$@" ;;
  help|--help|-h) usage ;;
  *) usage; exit 1 ;;
esac
