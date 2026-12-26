#!/usr/bin/env node
/**
 * Plan Subagent Hook - Next Step Reminder
 *
 * Registered as PostToolUse on `Agent`: when the Plan or ADF planner subagent returns, adds
 * context naming the plan gate of .claude/rules/primary-workflow.md that comes before any
 * implementation: ask the user when someone can answer, a plan review when nobody can.
 * Also gives the full absolute plan path so new sessions (after /clear) can find it in worktrees.
 * The file and toggle keep their old name, because projects switch the hook off by that name.
 * (Plain stdout from a SubagentStop hook never reaches the parent session, so that event cannot
 * carry this reminder.)
 *
 * Exit Codes:
 *   0 - Success (non-blocking)
 */

// Crash wrapper
try {
  const fs = require('fs');
  const path = require('path');
  const { isHookEnabled, readSessionState } = require('./lib/adf-config-utils.cjs');

  // Early exit if hook disabled in config
  if (!isHookEnabled('cook-after-plan-reminder')) {
    process.exit(0);
  }

  async function main() {
  try {
    const stdin = fs.readFileSync(0, 'utf-8').trim();
    if (!stdin) process.exit(0);

    const payload = JSON.parse(stdin);
    const agentType = String(payload.tool_input?.subagent_type || '');
    if (!['Agent', 'Task'].includes(payload.tool_name) || !/^(?:planner|Plan)$/.test(agentType)) process.exit(0);
    // A background planner returns at launch (status async_launched), before any plan exists
    if (payload.tool_response?.status !== 'completed') process.exit(0);

    // Get active plan path from session state (the hook payload carries the session id)
    let planPath = null;
    const state = readSessionState(payload.session_id);
    if (state?.activePlan) {
      planPath = state.activePlan;
      // Ensure it's absolute
      if (!path.isAbsolute(planPath) && state.sessionOrigin) {
        planPath = path.resolve(state.sessionOrigin, planPath);
      }
    }

    const lines = [
      planPath ? `Planning complete: ${path.join(planPath, 'plan.md')}` : 'Planning complete.',
      'Before the first source edit, apply the plan gate in .claude/rules/primary-workflow.md (section 2).',
      'Someone can answer: ask the user which next step they want (implement, validate, audit, revise, or end) and stop; implement only after they approve.',
      'Nobody can answer (auto mode, a headless run): have code-reviewer review the plan, fix its critical and high findings, review again until none is left, record it under the plan\'s ## Decisions, then implement.',
      'An explicit user instruction wins: "plan only" stops here; an autonomous run the user asked for skips the approval stop but keeps the plan review.',
      'A plan whose risk verdict is STOP skips this gate: no plan review, no audit, no implementation, in auto mode too. Report the finding and its options and stop.'
    ];

    console.log(JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: lines.join('\n') }
    }));
    process.exit(0);
  } catch (error) {
    // Silent fail - non-blocking
    process.exit(0);
  }
  }

  main();
} catch (e) {
  // Minimal crash logging (zero deps — only Node builtins)
  try {
    const fs = require('fs');
    const p = require('path');
    const logDir = p.join(__dirname, '.logs');
    if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(p.join(logDir, 'hook-log.jsonl'),
      JSON.stringify({ ts: new Date().toISOString(), hook: p.basename(__filename, '.cjs'), status: 'crash', error: e.message }) + '\n');
  } catch (_) {}
  process.exit(0); // fail-open
}
