# Research & Analysis Phase

**When to skip:** If provided with researcher reports, skip this phase.

## Core Activities

### Parallel Researcher Agents
- Spawn multiple `researcher` agents in parallel to investigate different approaches
- Wait for all researcher agents to report back before proceeding
- Each researcher investigates a specific aspect or approach

### Sequential Thinking
- Reason step by step; revise conclusions as research evidence arrives
- Structured thinking process for complex analysis
- Enables multi-step reasoning with revision capability

### Documentation Research
- Read the vendor's docs for the pinned version; WebFetch on its `llms.txt` (`.claude/rules/stack-docs.md`)
- Research plugins, packages, and frameworks

### GitHub Analysis
- Use `gh` command to read and analyze:
  - GitHub Actions logs
  - Pull requests
  - Issues and discussions
- Extract relevant technical context from GitHub resources

### Remote Repository Analysis
When given a GitHub repository URL, clone it shallowly into a temporary directory and read it with Read, Grep and Glob (or the Explore agent):
```bash
gh repo clone <owner/repo> <tmp-dir> -- --depth 1
```

### Debugger Delegation
- Delegate to `debugger` agent for root cause analysis
- Use when investigating complex issues or bugs
- Debugger agent specializes in diagnostic tasks

## Best Practices

- Research breadth before depth
- Document findings for synthesis phase
- Identify multiple approaches for comparison
- Consider edge cases during research
- Note security implications early
