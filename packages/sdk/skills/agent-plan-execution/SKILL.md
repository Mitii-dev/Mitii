---
name: agent-plan-execution
title: Agent Plan Execution
description: Carry out the attached plan phase by phase, writing every listed path and proving each phase with its declared check.
intents: []
routes: [execute]
tags: [plan-execution]
requireTagEvidence: true
stages: [tool_loop]
sizeClass: M
priority: 220
alwaysApply: false
enabled: true
when: [Execute runs with an attached plan phase pack]
instruction: The plan is decided. Work the active phase's steps in order, write every path on each step's write list, read mustRead first, run the declared check once after the edits, and record the phase outcome with what changed and what the check showed.
---

# Plan execution

A plan is attached. The execute pack shows the active phase, its steps, and what earlier phases already finished. Do not re-plan and do not reopen the plan file unless the pack is missing something.

## Read

- Read the phase's `mustRead` files and the existing files on its `write` lists in one batched read.
- Read a file again only when an edit failed or the file changed since you read it.

## Change

- Work the steps in order. A step's `write` list is the set of files it must change. Change every one of them.
- A step marked `(part k/n)` is one slice of a longer list. Finish its paths, then go on to the next part.
- When the done-when names a class of files ("every spec", "each handler"), check that every member on the list was changed before you call the step done.
- Change a path outside the phase's write lists only when the step cannot be done without it, and say why in the phase outcome.
- Keep patches small. Several small patches are better than one patch that fails.

## Verify

- Run the step's declared verify command once the phase's edits are in. If it fails, fix what it reported and run it again.
- Do not swap the declared command for a weaker probe. If the command cannot run here (for example a missing tool or device), say so plainly. Do not call it passed.

## Record

- Call `record_phase_outcome` when the phase is done. List the files changed, the check you ran, and its result.
- If some listed paths were not changed, name them and the reason. Never report a partial phase as complete.

## Finish

- After the last phase, give a short summary: what changed, which checks ran and passed, and anything left undone.
