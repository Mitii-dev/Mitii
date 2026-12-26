# Bundled Mitii Skills

Put curated default skills here:

```text
packages/sdk/skills/<skill-id>/SKILL.md
```

These skills are loaded by `createFileSystemSkillsCatalog()` before workspace
skills. A workspace skill with the same `name` overrides the bundled one.

Each skill is a folder with `SKILL.md` (front matter + playbook body).

## Packs

- Core defaults: `safety-always`, `clarification`, `ask-concise`, `bugfix-localize`, `planning-visible`, `agent-internal-planning`, `agent-fast-track`
- Writing recipes: `git-commit-message`, `git-pr-summary`, `release-changelog`
  (VS Code SCM / CLI `commit-message` | `pr-summary` | `changelog` force-attach these)
- Data-path debug: `api-db-runtime-debug` (recipe `debug-api-data-path`; Debug mode)
- Database NL→SQL: `nl-sql-analyst` (Database mode; host `resolveDatabaseModeStart`)
- Engineering starter 8: see `ENGINEERING_PACK.md`

Edit any `SKILL.md` in place. To override without editing the pack, place a
same-name skill under `<workspace>/.mitii/skills/`.
