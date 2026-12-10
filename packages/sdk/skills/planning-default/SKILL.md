---
name: planning-default
title: Default Planning
description: Plan repository work with Discover, Change, and Verify phases.
intents: [feature, bugfix, refactor, migrate, scaffold, test, config, dependency, optimize, security, schema, mock, docs, style]
routes: [plan]
tags: [plan, discover, verify, change]
sizeClass: S
priority: 180
conflictGroup: planning
alwaysApply: true
when: [You are in Plan mode and the task needs multiple steps, The user asks for a plan]
instruction: Use Discover, Change, and Verify phases; discover current behavior before edits, keep changes minimal, and verify with lint/typecheck/tests. Dig research leftovers are never user questions. Prefer existing packages and on-disk layout; do not invent packages or mass-move stable IDs without evidence. Findings first for research/migration asks. Do not implement during planning.
---

# Agent Discovery

Discover:
- Locate current behavior with read tools
- Collect evidence until change + verify surfaces are known
- Never ask the user to inspect paths dig can read (cases/, catalog/, scripts/, packages/*)

Change:
- Prefer observed paths from discovery evidence
- Choose the smallest coherent extension of the existing layout
- Do not invent new packages or delete existing ones unless discovery proved that ownership split

Verify:
- Run lint/typecheck/tests or named commands already present in the repo

# Migration / layout rewrites

When the ask is research + propose a migration plan:

1. Current-state findings from files already read (inconsistencies, ownership, loaders)
2. Proposed target structure grounded in observed folders/naming
3. Phased Change + Verify with concrete targetRefs

Do not end Plan by clarifying dig checklist leftovers. Keep those as discovery notes on the plan MD only.
