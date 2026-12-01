# Changelog
All notable changes to this project are recorded here, newest first. Format: Keep a Changelog. Each entry: what, why, how, guardrails affected, how to revert.

## [Unreleased]

### Added
- Project skeleton and documents (stage 0, FIRST TASKS). What: AGENTS.md, CLAUDE.md, README.md, CHANGELOG.md, docs/ (PROJECT_CONTEXT, GUARDRAILS, DEPLOYMENT, RUNBOOK, ARCHITECTURE, COST, decisions/0001 to 0007), .env.example, .gitignore, package.json with lockfile, tsconfig, CI workflow, evals/ and prompts/ folders, samples/BasilBrass_Input_Template.xlsx (copy of the owner's template). Why: the prompt requires these before any feature code so any future session or Claude account can pick the repo up cold. How: written by hand for this project; dependencies installed with npm (SheetJS from the vendor tarball). Guardrails affected: none yet (audit table created, all rows start as "missing" or "planned"). Revert: delete the folder; nothing else was touched.

### Changed

### Deprecated

### Removed

### Fixed

### Security
- .gitignore excludes .env, key files and token files; .env.example holds names only. Why: no secrets in the repo (guardrail). Revert: not applicable.
