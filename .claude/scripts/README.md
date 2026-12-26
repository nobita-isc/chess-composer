# Claude Code Scripts

Centralized utility scripts for Claude Code skills.

## Installation

Install required dependencies:

```bash
pip install -r requirements.txt
```

## validate-skill-frontmatter.py

Strict SKILL.md frontmatter check against `.claude/schemas/skill-schema.json` (required `name`, `description`, `when_to_use`; `user-invocable: true`; no unknown keys). Run directly or via `npm run lint` (needs PyYAML from `requirements.txt`):

```bash
python3 .claude/scripts/validate-skill-frontmatter.py
```
