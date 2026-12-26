#!/usr/bin/env node
/**
 * Regression tests for advisory workflow autonomy boundaries.
 * Run: node --test .claude/hooks/__tests__/advisory-boundary-policy.test.cjs
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const {
  getSessionTempPath,
  writeSessionState
} = require('../lib/adf-config-utils.cjs');

const REPO_ROOT = path.join(__dirname, '..', '..', '..');
// The file keeps its old name: projects switch the hook off by that name
const PLAN_REMINDER_HOOK = path.join(__dirname, '..', 'cook-after-plan-reminder.cjs');
const PLAN_REFERENCES = [
  '.claude/skills/adf-plan/SKILL.md',
  '.claude/skills/adf-plan/references/workflow-modes.md',
  '.claude/skills/adf-plan/references/validate-workflow.md',
  '.claude/skills/adf-plan/references/audit-workflow.md',
  '.claude/skills/adf-plan/references/task-management.md',
  '.claude/skills/adf-plan/references/verification-roles.md'
];

// The retired skill as a name or command; a path such as a worktree named retire-adf-cook is not one
const RETIRED_COOK = /(?<![\w/-])\/?adf-cook\b/i;

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(REPO_ROOT, relativePath), 'utf8');
}

describe('advisory boundary policy', () => {
  it('plan completion hook names the plan gate: the user\'s choice when someone can answer, a plan review when nobody can', () => {
    const result = spawnSync(process.execPath, [PLAN_REMINDER_HOOK], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      input: JSON.stringify({
        hook_event_name: 'PostToolUse',
        tool_name: 'Agent',
        tool_input: { subagent_type: 'planner' },
        tool_response: { status: 'completed' }
      }),
      env: {
        ...process.env,
        CLAUDE_ENV_FILE: ''
      }
    });

    assert.strictEqual(result.status, 0, result.stderr);
    const out = JSON.parse(result.stdout).hookSpecificOutput;
    assert.strictEqual(out.hookEventName, 'PostToolUse');
    assert.match(out.additionalContext, /Planning complete/i);
    assert.match(out.additionalContext, /implement/i);
    assert.match(out.additionalContext, /validate/i);
    assert.match(out.additionalContext, /audit/i);
    assert.match(out.additionalContext, /primary-workflow\.md/);
    assert.match(out.additionalContext, /Someone can answer:[^\n]*stop/i);
    assert.match(out.additionalContext, /Nobody can answer[^\n]*code-reviewer review the plan/i);
    assert.match(out.additionalContext, /explicit user instruction wins[^\n]*keeps the plan review/i);
    assert.match(out.additionalContext, /risk verdict is STOP skips this gate: no plan review, no audit, no implementation, in auto mode too\. Report the finding and its options and stop\./);
    assert.doesNotMatch(out.additionalContext, /MUST invoke/i);
    assert.doesNotMatch(out.additionalContext, RETIRED_COOK);
  });

  it('plan completion hook stays silent for other subagents, other tools and a planner that was only launched', () => {
    for (const input of [
      { hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_input: { subagent_type: 'tester' }, tool_response: { status: 'completed' } },
      { hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_input: { subagent_type: 'planner' }, tool_response: { status: 'async_launched' } },
      { hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_input: { subagent_type: 'planner' } },
      { hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'ls' } },
      { hook_event_name: 'SubagentStop', agent_type: 'planner' }
    ]) {
      const result = spawnSync(process.execPath, [PLAN_REMINDER_HOOK], {
        cwd: REPO_ROOT, encoding: 'utf8', input: JSON.stringify(input), env: { ...process.env, CLAUDE_ENV_FILE: '' }
      });
      assert.strictEqual(result.status, 0, result.stderr);
      assert.strictEqual(result.stdout, '', JSON.stringify(input));
    }
  });

  it('plan completion hook includes absolute plan path without auto mode', () => {
    const sessionId = `advisory-boundary-${Date.now()}`;
    const planDir = path.join(REPO_ROOT, 'plans', '260428-1614-hook-autonomy-boundaries');

    try {
      assert.strictEqual(writeSessionState(sessionId, { activePlan: planDir }), true);

      const result = spawnSync(process.execPath, [PLAN_REMINDER_HOOK], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        input: JSON.stringify({
          hook_event_name: 'PostToolUse',
          session_id: sessionId,
          tool_name: 'Agent',
          tool_input: { subagent_type: 'Plan' },
          tool_response: { status: 'completed' }
        }),
        env: {
          ...process.env,
          CLAUDE_ENV_FILE: ''
        }
      });

      assert.strictEqual(result.status, 0, result.stderr);
      const context = JSON.parse(result.stdout).hookSpecificOutput.additionalContext;
      assert.match(context, new RegExp(`${planDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/plan\\.md`));
      assert.doesNotMatch(context, RETIRED_COOK);
    } finally {
      fs.rmSync(getSessionTempPath(sessionId), { force: true });
    }
  });

  it('plan advisory references do not default to autonomous implementation', () => {
    for (const relativePath of PLAN_REFERENCES) {
      const content = readRepoFile(relativePath);
      assert.doesNotMatch(
        content,
        /adf-cook/i,
        `${relativePath} must not hand off to the retired adf-cook skill`
      );
      assert.doesNotMatch(
        content,
        /safe to skip review gates/i,
        `${relativePath} must not equate validation success with implementation approval`
      );
      assert.doesNotMatch(
        content,
        /Output Cook Command/i,
        `${relativePath} must not describe plan output as an implementation handoff`
      );
    }
  });

  it('bootstrap fast/default modes do not imply autonomous implementation', () => {
    const bootstrapSkill = readRepoFile('.claude/skills/adf-bootstrap/SKILL.md');
    const fastWorkflow = readRepoFile('.claude/skills/adf-bootstrap/references/workflow-fast.md');
    const parallelWorkflow = readRepoFile('.claude/skills/adf-bootstrap/references/workflow-parallel.md');
    const sharedPhases = readRepoFile('.claude/skills/adf-bootstrap/references/shared-phases.md');

    assert.doesNotMatch(bootstrapSkill, /default\s+`--auto`/i);
    assert.doesNotMatch(bootstrapSkill, /\| `--fast`[^\n]*`--auto`/i);
    assert.match(bootstrapSkill, /default\s+`--full`/i);
    assert.match(bootstrapSkill, /explicit autonomous implementation/i);

    assert.doesNotMatch(bootstrapSkill, /adf-cook/i);
    assert.match(bootstrapSkill, /`--full`, `--fast` → the rule's plan gate/);

    assert.doesNotMatch(fastWorkflow, /adf-cook/i);
    assert.doesNotMatch(fastWorkflow, /Fully autonomous from start to finish/i);
    assert.doesNotMatch(fastWorkflow, /Skips all review gates/i);
    assert.match(fastWorkflow, /keeps review gates/i);
    assert.match(fastWorkflow, /plan gate/i);

    assert.doesNotMatch(parallelWorkflow, /No user gate\s+—\s+proceed to implementation/i);
    assert.doesNotMatch(parallelWorkflow, /adf-cook/i);
    assert.match(parallelWorkflow, /Keep the review gates/i);
    assert.match(parallelWorkflow, /after the user approves the plan/i);

    assert.doesNotMatch(sharedPhases, /auto-commit.*without asking/i);
    assert.match(sharedPhases, /speed mode does not imply git automation/i);
  });

  it('task management docs describe implementation as user-approved continuation', () => {
    const taskManagement = readRepoFile('.claude/skills/adf-plan/references/task-management.md');

    assert.doesNotMatch(taskManagement, /Cook Handoff Protocol/i);
    assert.doesNotMatch(taskManagement, /planning\s+→\s+cook immediately/i);
    assert.match(taskManagement, /User-Approved Implementation Continuation/i);
    assert.match(taskManagement, /asks the user which next step/i);
  });

  it('validate and audit workflows require a whole-plan consistency sweep before implementation', () => {
    const planSkill = readRepoFile('.claude/skills/adf-plan/SKILL.md');
    const validateWorkflow = readRepoFile('.claude/skills/adf-plan/references/validate-workflow.md');
    const auditWorkflow = readRepoFile('.claude/skills/adf-plan/references/audit-workflow.md');
    const verificationRoles = readRepoFile('.claude/skills/adf-plan/references/verification-roles.md');

    assert.match(planSkill, /Whole-Plan Consistency Gate/);
    assert.match(planSkill, /Load: `references\/verification-roles\.md`/);
    assert.match(planSkill, /re-read `plan\.md` and every `phase-\*\.md` file/i);
    assert.match(planSkill, /Do not recommend implementation until the whole-plan consistency sweep reports zero unresolved contradictions/i);

    for (const [label, content] of [
      ['validate workflow', validateWorkflow],
      ['audit workflow', auditWorkflow]
    ]) {
      assert.match(
        content,
        /Whole-Plan Consistency Sweep/,
        `${label} must run the final whole-plan consistency sweep`
      );
      assert.match(
        content,
        /re-read `plan\.md` and every `phase-\*\.md` file/i,
        `${label} must reread the full plan after edits`
      );
      assert.match(
        content,
        /unresolved contradictions/i,
        `${label} must block implementation when contradictions remain`
      );
      assert.match(
        content,
        /Never recommend implementation until the whole-plan consistency sweep has no unresolved contradictions/i,
        `${label} must gate implementation on consistency`
      );
    }

    assert.match(verificationRoles, /Whole-Plan Consistency Sweep/);
    assert.match(verificationRoles, /Prevent iterative validate\/audit edits/i);
    assert.match(verificationRoles, /Search all plan files for old terms/i);
    assert.match(verificationRoles, /Unresolved contradictions: N/);
  });

  it('a STOP risk verdict stops the work: no phases, no audit started for it, nothing built', () => {
    const planSkill = readRepoFile('.claude/skills/adf-plan/SKILL.md');
    const riskVerdict = readRepoFile('.claude/skills/adf-plan/references/risk-verdict.md');
    const workflowModes = readRepoFile('.claude/skills/adf-plan/references/workflow-modes.md');
    const primaryWorkflow = readRepoFile('.claude/rules/primary-workflow.md');
    const bootstrapSkill = readRepoFile('.claude/skills/adf-bootstrap/SKILL.md');

    // The verdict itself says what STOP means, in the reference and in the skill that loads it.
    for (const [label, content] of [['risk verdict reference', riskVerdict], ['plan skill', planSkill]]) {
      assert.match(content, /STOP[^\n]*no phases, no audit and no implementation/i, `${label} must say what STOP stops`);
      assert.match(content, /never pick one of the options/i, `${label} must keep an unattended run from choosing an option`);
    }

    // Nothing starts an audit because of a STOP verdict: the audit step, its reference and the handoff table.
    const auditStep = planSkill.split('\n').find((line) => /^6\. \*\*Audit Review\*\*/.test(line)) || '';
    assert.ok(auditStep, 'audit step not found');
    assert.doesNotMatch(auditStep, /STOP/);
    const auditRunsWhen = workflowModes.split('\n').find((line) => /^\*\*Runs when:\*\* by the rule in `SKILL\.md`, workflow step 6/.test(line)) || '';
    assert.ok(auditRunsWhen, 'audit "Runs when" line not found');
    assert.doesNotMatch(auditRunsWhen, /STOP/);
    const stressTestRow = planSkill.split('\n').find((line) => /^\| "Stress-test the plan first/.test(line)) || '';
    assert.ok(stressTestRow, 'handoff stress-test row not found');
    assert.doesNotMatch(stressTestRow, /STOP/);
    assert.doesNotMatch(planSkill, /run the audit only on a STOP verdict/i);
    assert.doesNotMatch(planSkill, /CAUTION or STOP/);
    assert.match(workflowModes, /risk verdict of STOP starts no audit/i);
    assert.match(riskVerdict, /audit of the verdict runs only when the user asks for it in words after the stop/i);
    assert.match(readRepoFile('.claude/skills/adf-plan/references/audit-workflow.md'), /STOP verdict writes none; it is audited only when the user asks/i);

    // Nothing after the plan is written runs on STOP, and the extras a request asked for are named, not produced.
    assert.match(planSkill, /STOP ends the planning there[^\n]*nothing after Write Plan runs: no audit, validation, `plan\.html`, tasks, issue, wiki page or implementation prompt/);
    assert.match(planSkill, /STOP ends the planning there[^\n]*name in the reply each extra the request asked for that was not produced/);
    assert.match(planSkill, /STOP ends the planning there[^\n]*skip the handoff, still run `--check`, and `set-active-plan` unless the plan dir holds a `brief\.md`/);
    assert.match(planSkill, /STOP ends the planning there[^\n]*a thorough depth or an audit the request asked for does not run either/);
    assert.match(riskVerdict, /The reply ends with the finding and the options\. The user chooses\./);
    assert.match(primaryWorkflow, /Choosing one of the options is the user's call\./);
    assert.match(planSkill, /authoritative workflow\*\*, except that a STOP risk verdict ends it at Write Plan/);
    assert.match(planSkill, /unless the risk verdict is STOP: then nothing is built/);
    assert.match(readRepoFile('.claude/skills/adf-plan/references/publish-modes.md'), /risk verdict of STOP publishes nothing/i);
    assert.match(workflowModes, /risk verdict of STOP starts no audit[^\n]*none of the step lists below[^\n]*implementation prompt/i);

    // The verdict cannot be skipped by calling the work decided, and ordinary auth or money work is not a STOP.
    assert.doesNotMatch(riskVerdict, /already-decided work/);
    assert.match(riskVerdict, /Skip it only for Small work[^\n]*A request that names its approach still gets the verdict/);
    assert.match(riskVerdict, /After the user chose an option of a STOP, the reworked plan gets a new verdict; the earlier finding is raised again only when it still holds/);
    assert.match(riskVerdict, /a design that needs rework the plan cannot do inside the request/);
    assert.match(riskVerdict, /Touching auth or money is not a finding[^\n]*the verdict is CAUTION/);
    assert.match(riskVerdict, /`plan\.md` keeps the requirements, the verdict and the options under it[^\n]*`status: pending` until the user chooses and `cancelled` when the change is dropped/);

    // An audit or a validation the user asked for after the stop does not undo it when nobody can answer.
    const auditWorkflow = readRepoFile('.claude/skills/adf-plan/references/audit-workflow.md');
    const validateWorkflow = readRepoFile('.claude/skills/adf-plan/references/validate-workflow.md');
    for (const [label, content] of [['audit workflow', auditWorkflow], ['validate workflow', validateWorkflow]]) {
      assert.match(content, /risk verdict is STOP[^\n]*never change the verdict, pick one of its options, write phases or call the plan eligible for implementation/, `${label} must not undo a STOP when nobody can answer`);
      assert.match(content, /STOP[^\n]*not eligible for implementation/, `${label} must not offer a STOP plan for implementation`);
    }
    assert.match(auditWorkflow, /writes only `## Audit Review` in `plan\.md`/);
    const modeSkill = readRepoFile('.claude/skills/adf-mode/SKILL.md');
    assert.equal((modeSkill.match(/options of a STOP risk verdict: pick none/g) || []).length, 2, 'adf-mode must except STOP in the auto row and in rule 1');

    // Whoever would build from the plan is told not to.
    assert.match(readRepoFile('.claude/skills/adf-bootstrap/references/workflow-auto.md'), /risk verdict is STOP[^\n]*stops before this step/i);
    assert.match(readRepoFile('.claude/agents/project-manager.md'), /plan with no phases is never `completed`/);
    assert.match(readRepoFile('docs/guides/headless-and-non-interactive-runs.md'), /It stops and reports only when[^\n]*or a plan's risk verdict is STOP/);
    assert.match(primaryWorkflow, /risk verdict is STOP is not reviewed at the plan gate and not implemented/i);
    for (const file of ['CLAUDE.md', 'AGENTS.md']) assert.match(readRepoFile(file), /or a plan's risk verdict is STOP/, `${file} must list STOP among the cases that stop an unattended run`);
    assert.match(bootstrapSkill, /risk verdict is STOP[^\n]*stops/i);
  });

  it('audit workflows require descriptive report artifact names', () => {
    const auditWorkflow = readRepoFile('.claude/skills/adf-plan/references/audit-workflow.md');
    const auditPersonas = readRepoFile('.claude/skills/adf-plan/references/audit-personas.md');

    assert.match(auditWorkflow, /`reports\/` directory/i);
    assert.match(auditWorkflow, /from-code-reviewer-to-planner-audit-security-adversary-plan-review-report\.md/);
    assert.match(auditWorkflow, /Never use generic names such as `audit-review\.md`/);
    assert.match(auditWorkflow, /retry immediately with a descriptive filename/i);

    assert.match(auditPersonas, /provided reports path/i);
    assert.match(auditPersonas, /from-code-reviewer-to-planner-audit-\{lens-name\}-plan-review-report\.md/);
    assert.match(auditPersonas, /Do not invent generic report filenames such as audit-review\.md/);
  });

  it('advisory agent prompts do not tell reviewers to mutate plan files', () => {
    const codeReviewerPrompt = readRepoFile('.claude/agents/code-reviewer.md');

    assert.doesNotMatch(codeReviewerPrompt, /update plan file/i);
    assert.doesNotMatch(codeReviewerPrompt, /Mark tasks complete/i);
    assert.match(codeReviewerPrompt, /report plan status recommendations/i);
    assert.match(codeReviewerPrompt, /Do not edit plan files/i);
  });

  it('global rule injection scopes failed skill script repair to authorized implementation', () => {
    const { buildRulesSection } = require('../lib/context-builder.cjs');
    const rules = buildRulesSection({}).join('\n');

    assert.doesNotMatch(rules, /always fix them and run again/i);
    assert.match(rules, /explicitly authorizes fixing/i);
    assert.match(rules, /report the failure/i);
  });

  it('global context keeps advisory subagents and report-only tasks bounded', () => {
    const {
      buildRulesSection,
      buildSessionSection
    } = require('../lib/context-builder.cjs');
    const context = [
      ...buildSessionSection({}),
      ...buildRulesSection({})
    ].join('\n');

    assert.match(context, /subagents only when the current user request authorizes/i);
    assert.match(context, /Advisory subagents report findings/i);
    assert.match(context, /advisory\/report-only tasks should report/i);
  });
});
