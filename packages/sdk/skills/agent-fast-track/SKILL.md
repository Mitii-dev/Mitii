---
name: agent-fast-track
title: Agent Fast Track
description: Change the named files, then run the declared verify command.
intents: [feature, bugfix, test, config, docs, style]
routes: [execute]
tags: [fast, execute, named-file]
sizeClass: S
priority: 160
alwaysApply: false
enabled: true
when: [The ask is a small execute with explicit file paths, Planning depth is none]
instruction: Edit only the named files. Then run the repository's declared verify command. Skip a discovery essay and skip a plan draft.
---

# Fast track

This path does not draft a plan.

Change:
- Edit only the files the ask named
- Keep the patch on those paths
- Do not invent files, packages, or extra cleanup

Verify:
- Run the repository's declared verify command and the observed package manager
- Stop when that command meets its expected result
