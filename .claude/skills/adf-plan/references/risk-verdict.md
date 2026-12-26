# Risk Verdict

A short, saved GO / CAUTION / STOP call on a proposed change before the phases are written. Use it when the change touches auth, money, personal data, a migration, a public API or contract, or infrastructure, or when the user asks whether a change is safe to make. Skip it only for Small work (`primary-workflow.md`) when the user did not ask whether the change is safe. A request that names its approach still gets the verdict. After the user chose an option of a STOP, the reworked plan gets a new verdict; the earlier finding is raised again only when it still holds.

## Lenses

Read the code the change touches first (grep the affected symbols); a claim about the code needs a `file:line`. Look at the proposal from each lens on its own, then compare:

| Lens | Asks |
|---|---|
| Architecture | Does it fit the current design? What new coupling or migration does it add? |
| Security | What can be abused? Where is data exposed? Are auth boundaries kept? |
| Performance | Latency, query count (N+1), memory, payload or bundle size |
| User impact | Error and empty states, accessibility, behaviour existing users rely on |
| Skeptic | Which assumption could be wrong? What is the simplest alternative, including doing nothing? |

## Verdict

- **GO**: no Critical or High risk left open.
- **CAUTION**: risks exist, and each has a concrete mitigation that becomes a phase step or acceptance check.
- **STOP**: one finding breaks the approach: an auth bypass or data exposure with no mitigation, a design that needs rework the plan cannot do inside the request, a cost with no workaround, or a false assumption the whole proposal rests on. Then there are no phases, no audit and no implementation: `plan.md` keeps the requirements, the verdict and the options under it (rework the approach, narrow the scope, or drop the change), with `status: pending` until the user chooses and `cancelled` when the change is dropped; the plan check reports `no-phases`, or exit 3 "awaiting plan" next to a `brief.md`, both expected here. The reply ends with the finding and the options. The user chooses. When nobody can answer (auto mode, a headless run), never pick one of the options and go on: the stop is the result. An audit of the verdict runs only when the user asks for it in words after the stop, never as a step of planning or for a calling skill.

Touching auth or money is not a finding: a finding names what breaks, with evidence. When a mitigation fits inside the request the verdict is CAUTION.

## Output

Write the verdict into `plan.md` as a `## Risk Verdict` section, or into a report under the reports path when the user wants the verdict without a plan:

```markdown
## Risk Verdict: GO | CAUTION | STOP

| Risk | Lens | Severity | Evidence | Mitigation (phase) |
|---|---|---|---|---|
| Session not revoked on password change | Security | High | src/auth/session.ts:42 | Revoke all sessions on change (phase 2) |

**Lenses disagree on:** <topic: the two views and which one the plan follows, or "None">
```

Each CAUTION mitigation must appear in the named phase's steps or `acceptance`. Record a trade-off the verdict settles under `## Decisions`.
