---
name: agent-internal-planning
title: Agent Internal Planning
description: Seal a compact execute plan from discovery evidence, then mutate.
intents: [feature, bugfix, refactor, migrate, scaffold, test, config, dependency, optimize, security, schema, mock, docs, style]
routes: [execute]
tags: [plan, internal, verify]
sizeClass: M
priority: 210
conflictGroup: planning
alwaysApply: false
stages: [plan_draft]
enabled: true
when: [Agent execute needs an internal plan, The change surface must be sealed before mutation]
instruction: Draft a compact internal plan from discovery evidence. Use the same artifact fields as a visible plan, with a short step list. Verify with declared repo commands. Do not write a review essay.
---

# Planning

Discovery already ran. Record what is known, the remaining gap, and the next change. Emit a short Change list, then Verify. Do not emit a Discover phase. Unread paths stay notes. Do not pause for a review essay. Keep the step list short. Do not thin the step instructions.

## Artifact

Use the same fields as a visible plan, kept compact:

- `objective` — one short title
- `findings` — only when the ask is research, migration, or layout; otherwise omit or keep to the facts that constrain the write
- `rules` — only invariants this change must keep
- `proposedStructure` / `outputShape` — only when the ask changes layout or a structured contract
- `outOfScope` — neighboring behavior left unchanged
- Do not invent packages, files, flags, or runners
- `retrySafe: true` when re-run is safe
- Risks only when a concrete failure would change the write set

Every Change step is executable without guessing:

- observed path or a path the ask named
- current behavior from excerpts
- exact edit
- behavior to preserve
- `write` — paths this step must mutate, including files the step creates. Do not leave `write` empty when the step creates or edits a file.
- `mustRead` — read-only context
- done-when `expectedOutcome`
- When the ask names a class of existing files, list every observed member and put those mutations on `write`. Do not seal a plan that drops members discovery has not finished listing.

Every Verify step names the declared command, the observed package manager, and the expected result that proves the change. Prefer a focused command that can run here over a full browser, device, or package-wide suite. Do not declare a package-wide command that already fails on untouched files; use a focused command that covers the changed files. Bare `npm run`, `pnpm`, `yarn`, or `bun` listings are not verify commands. Every verify command must exit on its own; dev servers, watchers, previews, and report viewers are dropped. Every file Verify reads that discovery did not observe must be on an earlier Change `write` list.

## Steps

- Keep the step list short: the edits that settle the ask, then Verify
- One coherent write set unless a declared dependency needs a second phase
- Prefix `Phase N — short label` only when more than one Change phase is required
- Each step uses the Artifact step contract: path, current behavior, exact edit, preserve, `write`, `mustRead`, done-when
- `actionSummary` names the path and the edit. Do not write "update the file" without those details.
- No whole-repo redesign, unrelated cleanup, invented files, campaign, or verification matrix

## Research

When the ask is research or migration, keep findings and the observed target structure. Still skip a review essay. The executing agent needs the write set, the preserve rules, and the verify command, not a planning narrative.

# Playbook

Internal plans continue into mutation with no host pause. Keep playbook notes here. The draft injector does not send this section.
