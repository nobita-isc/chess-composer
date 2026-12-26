# Step 0: Scope Challenge

Run BEFORE research or design. Forces intent clarification before investing time.

**Inspired by:** gstack `/plan-eng-review` Step 0 + `/plan-ceo-review` scope modes.

## Skip Conditions

Skip Step 0 when:
- The request asks for speed: "quick", "nhanh" or a similar urgency signal (the user already wants minimal)
- Task is clearly trivial (single file fix, typo, config change)
- Task description is under 20 words and unambiguous

## The 3 Questions

Before planning, answer these concisely:

### 1. What already exists?
- Scan codebase for code that partially/fully solves sub-problems
- Check existing utilities, services, patterns that can be reused
- Flag if plan would rebuild something that exists

### 2. What is the minimum change set?
- Identify work that could be deferred without blocking core goal
- Flag scope creep: nice-to-haves disguised as requirements
- Be ruthless about what's truly necessary vs aspirational

### 3. Complexity check
- If plan would touch **>8 files**: challenge whether same goal achievable with fewer
- If plan would introduce **>2 new classes/services**: smell — justify each
- If plan would have **>3 phases**: consider if phases can be merged

## Scope Modes

After answering the 3 questions, present via `AskUserQuestion`:

**Header:** "Scope Challenge"
**Question:** "Based on analysis, how should we scope this plan?"

| Option | Label | Description |
|--------|-------|-------------|
| A | **HOLD SCOPE (Recommended)** | Scope is right — focus on bulletproof execution, edge cases, test coverage |
| B | **SCOPE REDUCTION** | Strip to essentials — defer everything non-blocking, minimal phases |
| C | **SCOPE EXPANSION** | Dream big — explore the 10-star version, research deeply, add delight features |

Nobody can answer (auto mode, a headless run): hold scope, and say so in the summary below.

## After Selection

### EXPANSION selected
- Consider research or two approaches (see "Planning Depth" in SKILL.md)
- Research phase should explore alternatives and adjacent features
- Plan should include "stretch" items clearly labeled
- More phases are acceptable

### HOLD selected
- Proceed with the depth you chose
- Respect scope exactly — no silent reduction or expansion
- Focus on failure modes, edge cases, test coverage
- Standard number of phases

### REDUCTION selected
- Suggest skipping research unless the request asked for research
- Propose minimal version that achieves core goal
- Defer everything non-critical to "NOT in scope" section
- Fewer phases, simpler architecture

## Critical Rule

**Once user selects a mode, RESPECT IT.**

Do not:
- Silently reduce scope when user chose HOLD or EXPANSION
- Silently expand scope when user chose REDUCTION
- Re-argue for different scope in later review sections

Raise scope concerns ONCE in Step 0. After that, commit to chosen scope and optimize within it.

## Output Format

After scope challenge, output brief summary before proceeding:

```
Scope Challenge:
- Existing code: [what was found that's reusable]
- Minimum changes: [what's essential vs deferrable]
- Complexity: [expected files, new abstractions]
- Selected mode: [EXPANSION/HOLD/REDUCTION]
```

Then settle the depth and go on to the research phase.
