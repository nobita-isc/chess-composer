#!/usr/bin/env bash
# check-secrets.sh — Gate: secret detection via gitleaks.
# Exit codes: 0=pass, 1=secrets found, or the scan failed (the message says which), 3=tool missing, 4=skipped

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/lib-gate-utils.sh"

GATE="secrets"

check_tool_installed gitleaks

# Determine scan mode from QUALITY_GATES_SCOPE or git context
SCOPE="${QUALITY_GATES_SCOPE:-}"
BASE="$(resolve_base_sha)"

# Locate custom config: gitleaks.config_path in config takes priority, then auto-detect
GITLEAKS_CONFIG_PATH="$(read_config_value "gitleaks.config_path")"
# An array keeps a path with spaces or glob characters as one argument.
CONFIG_ARGS=()
if [ -n "$GITLEAKS_CONFIG_PATH" ] && [ -f "$GITLEAKS_CONFIG_PATH" ]; then
  CONFIG_ARGS=(--config "$GITLEAKS_CONFIG_PATH")
elif [ -f ".gitleaks.toml" ]; then
  CONFIG_ARGS=(--config .gitleaks.toml)
elif [ -f ".quality-gates/gitleaks.toml" ]; then
  CONFIG_ARGS=(--config .quality-gates/gitleaks.toml)
elif [ -f ".claude/skills/adf-quality-gates/templates/gitleaks.toml" ]; then
  CONFIG_ARGS=(--config .claude/skills/adf-quality-gates/templates/gitleaks.toml)
fi
# Read extra log options from config (e.g. --all for full history)
GITLEAKS_LOG_OPTS="$(read_config_value "gitleaks.log_opts")"

RAW_DIR="${QUALITY_GATES_RUN_DIR:-.quality-gates/reports/raw/${QUALITY_GATES_RUN_ID:-manual-$(date +%H%M%S)}}"
ensure_reports_dir "$RAW_DIR"
OUTFILE="$RAW_DIR/secrets-report.json"
# The folder can be reused between runs, and gitleaks writes no report when it stops early:
# without this, an old report would be read as this run's.
rm -f "$OUTFILE" 2>/dev/null || { true > "$OUTFILE"; } 2>/dev/null
STALE_REPORT=false
[ -s "$OUTFILE" ] && STALE_REPORT=true

if [ "$SCOPE" = "pre-commit" ]; then
  ARGS=(protect --staged)
elif [ -n "$BASE" ]; then
  ARGS=(detect --log-opts "${BASE}..HEAD${GITLEAKS_LOG_OPTS:+ ${GITLEAKS_LOG_OPTS}}")
else
  ARGS=(detect)
  [ -n "$GITLEAKS_LOG_OPTS" ] && ARGS+=(--log-opts "$GITLEAKS_LOG_OPTS")
fi
ARGS+=(${CONFIG_ARGS[@]+"${CONFIG_ARGS[@]}"} --report-format json --report-path "$OUTFILE" --no-banner)
# The command line saved next to the report is shell-escaped as a whole: the log options and
# paths come from the project's config, and pasting the line must run gitleaks and nothing else.
{ printf '%q ' gitleaks "${ARGS[@]}"; echo; } > "$RAW_DIR/secrets.cmd"
gitleaks "${ARGS[@]}" 2>/dev/null
STATUS=$?

if [ "$STATUS" -eq 0 ]; then
  print_status "$GATE" "ok" "gitleaks: no secrets found"
  exit 0
else
  # gitleaks exits 1 for a finding and for its own failures, so the report decides which it was.
  COUNT=""
  if [ -f "$OUTFILE" ] && [ "$STALE_REPORT" = "false" ]; then
    # A report jq can parse counts only as a list of findings; grep is for a host without jq
    # and for a report cut short.
    if ! command -v jq &>/dev/null || ! COUNT="$(jq 'if type == "array" then length else 0 end' "$OUTFILE" 2>/dev/null)"; then
      COUNT="$(grep -c '"RuleID"' "$OUTFILE" 2>/dev/null)"
    fi
  fi
  case "$COUNT" in
    ''|*[!0-9]*) COUNT=0 ;;
  esac
  if [ "$STALE_REPORT" = "true" ]; then
    print_status "$GATE" "error" "gitleaks: an earlier report at $OUTFILE could not be removed, so this run's result (exit ${STATUS}) cannot be read. Remove that file and run again"
  elif [ "$COUNT" -gt 0 ]; then
    print_status "$GATE" "error" "gitleaks: ${COUNT} secret(s) found → $OUTFILE"
  else
    print_status "$GATE" "error" "gitleaks: scan failed (exit ${STATUS}) with no finding reported; this is not a secret finding. Run the command in $RAW_DIR/secrets.cmd to see why"
  fi
  exit 1
fi
