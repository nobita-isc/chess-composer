#!/usr/bin/env bash
# sonar-connection.sh — SonarQube server calls for the setup wizard, with the token kept off every command line.
# Usage: sonar-connection.sh check                            say whether the host URL and the token are set (never a value)
#        sonar-connection.sh profiles <language>               list the server's quality profiles for a language (JSON)
#        sonar-connection.sh assign-profile <language> <name>  assign a profile to the project (changes the server)
# SONAR_HOST_URL: env var, .env, or sonar.host_url in config.yaml. SONAR_TOKEN: env var or .env only.
# Project key: SONAR_PROJECT_KEY, sonar.project_key in config.yaml, or sonar-project.properties (root, then .quality-gates/).
# Exit codes: 0=ok, 1=request failed or no temp file, 2=usage, 3=curl missing, 4=host URL or token not set

SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$SKILL_DIR/checks/lib-gate-utils.sh"

usage() {
  echo "Usage: sonar-connection.sh check | profiles <language> | assign-profile <language> <profile-name>" >&2
  exit 2
}

CMD="${1:-}"
LANGUAGE="${2:-}"
PROFILE="${3:-}"
case "$CMD" in
  check) ;;
  profiles) [ -n "$LANGUAGE" ] || usage ;;
  assign-profile) [ -n "$LANGUAGE" ] && [ -n "$PROFILE" ] || usage ;;
  *) usage ;;
esac

SONAR_HOST_URL="${SONAR_HOST_URL:-$(read_config_value "sonar.host_url")}"

MISSING=0
for name in SONAR_HOST_URL SONAR_TOKEN; do
  if [ -z "${!name:-}" ]; then
    print_status "sonar" "skip" "$name is not set"
    MISSING=1
  elif [ "$CMD" = "check" ]; then
    print_status "sonar" "ok" "$name is set"
  fi
done
[ "$MISSING" -eq 1 ] && exit 4
[ "$CMD" = "check" ] && exit 0

check_tool_installed curl

# curl reads the Authorization header from a private file: -H on the command line
# would show the token in `ps`.
no_temp_file() {
  print_status "sonar" "error" "cannot create a temp file"
  exit 1
}
BODY_FILE=""
HEADER_FILE="$(mktemp "${TMPDIR:-/tmp}/adf-sonar.XXXXXX")" || no_temp_file
trap 'rm -f "$HEADER_FILE" "$BODY_FILE"' EXIT
BODY_FILE="$(mktemp "${TMPDIR:-/tmp}/adf-sonar.XXXXXX")" || no_temp_file
chmod 600 "$HEADER_FILE"
printf 'Authorization: Bearer %s\n' "$SONAR_TOKEN" > "$HEADER_FILE"

# sonar_api <path> [curl args...] — prints the response body; exits 1 unless the server answers 2xx.
sonar_api() {
  local api_path="$1"; shift
  local code
  # -S prints curl's own error (never a request header); the limits stop a server that accepts and never answers.
  code="$(curl -q -sS --connect-timeout 10 --max-time 30 -o "$BODY_FILE" -w '%{http_code}' -H "@${HEADER_FILE}" "$@" "${SONAR_HOST_URL%/}${api_path}")"
  if [ -s "$BODY_FILE" ]; then cat "$BODY_FILE"; echo ""; fi
  case "$code" in
    2??) return 0 ;;
  esac
  print_status "sonar" "error" "HTTP ${code:-000} from ${api_path}"
  exit 1
}

if [ "$CMD" = "profiles" ]; then
  sonar_api "/api/qualityprofiles/search" -G --data-urlencode "language=${LANGUAGE}"
  exit 0
fi

PROJECT_KEY="${SONAR_PROJECT_KEY:-$(read_config_value "sonar.project_key")}"
for props in sonar-project.properties .quality-gates/sonar-project.properties; do
  if [ -z "$PROJECT_KEY" ] && [ -f "$props" ]; then
    PROJECT_KEY="$(grep -E '^sonar\.projectKey' "$props" | sed 's/^[^=]*=[ \t]*//' | tr -d ' \t')"
  fi
done
if [ -z "$PROJECT_KEY" ]; then
  print_status "sonar" "error" "project key not found — set sonar.project_key in config.yaml or SONAR_PROJECT_KEY"
  exit 1
fi

sonar_api "/api/qualityprofiles/add_project" \
  --data-urlencode "qualityProfile=${PROFILE}" \
  --data-urlencode "project=${PROJECT_KEY}" \
  --data-urlencode "language=${LANGUAGE}"
print_status "sonar" "ok" "profile '${PROFILE}' assigned to ${PROJECT_KEY} (${LANGUAGE})"
