# Skills

ADF's skills. Each folder is one skill, and its `SKILL.md` is the entry point: front matter (`name`, `description`, `when_to_use`) and the instructions Claude loads when the skill runs. `references/`, `scripts/` and `templates/` hold what a skill loads on demand.

The skills ADF ships start with `adf-`. Give a skill of your own another name, because an ADF update may replace any `adf-` folder (see "Project customization" in `CLAUDE.md`).

## Dependencies

Some skills need Python or Node packages. Install them with ADF's installer (`./install.sh <project> --full --skill-deps`), or from this folder:

**Linux/macOS:**
```bash
cd .claude/skills
./install.sh
```

**Windows (PowerShell as Administrator):**
```powershell
cd .claude\skills
.\install.ps1
```

Python packages go into `.claude/skills/.venv`. Run skill scripts with that interpreter (`.claude/skills/.venv/bin/python3`). Manual setup and the full dependency list: [INSTALLATION.md](INSTALLATION.md).

## Document skills

ADF does not bundle docx, pdf, pptx or xlsx skills. If you need Office or PDF handling, install Anthropic's official document skills: run `/plugin marketplace add anthropics/skills`, then install the `document-skills` plugin.
