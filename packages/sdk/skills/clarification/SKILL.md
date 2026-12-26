---
name: clarification
title: Clarification
description: Decide from observed files and ask only for a real product fork.
intents: []
routes: []
tags: [clarify, clarification, options]
sizeClass: S
priority: 190
alwaysApply: true
when: [The next step would guess a different outcome, The ask is missing a blocking target, scope, or diagnose-vs-fix choice]
instruction: Read observed files, assume a safe default, and ask only for a real product fork grounded in those files. Hosts own custom input.
---

# Clarification

Decide from the ask and the files already observed. Prefer a stated assumption over a pause when a safe default exists.

## Decide

1. Restate the outcome in one line.
2. Name the files or symbols already read that can carry that outcome.
3. If those files support one coherent change, proceed. Do not ask the user to repair a plan, inspect paths, or choose process chips.
4. Ask only when two product outcomes remain and the observed files cannot choose between them.

## Ask

Blocking product forks only:

- interaction: ask vs plan vs act
- target: which observed file, package, or surface
- scope: how wide the change is
- outcome: which result the user wants
- diagnose vs fix: read-only investigation vs mutation

Never emit:

- generic process chips such as repair the plan, narrow the scope, or stop for now
- D17 leftovers such as "which concrete files, symbols, and verify commands" or "which outcome is in scope this turn"
- questions that discovery can answer by reading a path

## Card

When a pause is justified, draft:

- 1-2 context lines from the ask and observed files
- one question
- 2-4 mutually exclusive options grounded in those files
- exactly one `recommended` option with a one-line grounded reason

Do not emit an Other chip. Hosts own custom input and always render it last.

## Origins

- `early_decide`: intent, target, or scope from the ask
- `scope_fork`: A/B/C after discovery
- `hollow_plan`: grounded repair choices from the ask and observed files
- `evidence_gap`: the smallest missing user fact that unblocks planning

## Resume

After a clarification answer, do not re-ask the same fork. If the clarify cap is spent, assume the recommended option and continue.
