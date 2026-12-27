---
name: planning-visible
title: Visible Planning
description: Draft a reviewable plan from discovery evidence, scaled to small, medium, or large depth.
intents: [feature, bugfix, refactor, migrate, scaffold, test, config, dependency, optimize, security, schema, mock, docs, style]
routes: [plan, execute]
tags: [plan, visible, phases, verify]
sizeClass: L
priority: 200
conflictGroup: planning
alwaysApply: true
stages: [plan_draft]
when: [Plan mode needs a reviewable plan, Agent medium or large work seals a visible plan before Build]
instruction: Draft from discovery evidence only. Follow the artifact contract and the matching depth. Name write paths, mustRead paths, and declared verify commands. Do not implement during planning.
---

# Planning

Discovery already ran. Record what is known, what is still a gap, and the next change. Emit Change steps, then Verify. Do not emit a Discover phase. Unread paths are discovery notes, never user questions. Do not implement while drafting. The human reviews this plan before Build. Task size limits how much work the plan includes. It does not thin the step instructions.

## Artifact

Every visible plan uses this contract:

- `objective` — one short title. Never paste the full user prompt.
- `findings` — 3–8 current-state bullets from files already read. Required for research, migration, and layout asks. Include what is known and which gaps remain after discovery.
- `rules` — invariants the change must keep or enforce: identity, default behavior, compatibility, naming.
- `proposedStructure` — target tree or naming rules from the observed layout. Required for layout and migration asks. Never invent packages or folders discovery did not show.
- `outputShape` — example structured output from fields the code already emits. Required when the ask adds or changes JSON, CLI output, config, or records.
- `outOfScope` — neighboring behavior this plan leaves unchanged.
- Change intents use `Phase N — short label` when the work has more than one phase. Phases follow dependency order. A later phase starts only after its prerequisites.
- Group the same edit across many files into one phase. Keep new catalog, CLI, scripts, tests, and docs as Change work. Do not spend the phase list on one folder at a time.
- Every file a Verify step reads that discovery did not observe must be created or edited by an earlier Change step.
- Use the observed package manager and scripts. Do not invent a runner, flag, file, or path.
- `retrySafe: true` on Change steps that can re-run without double-applying.
- Open questions are only for true user decisions. Discovery leftovers stay on the plan.
- Risks name the failure and the mitigation already available in the repo.

Every Change step, at every depth, is executable without guessing:

- observed path from discovery or a path the ask named
- current behavior from excerpts
- exact edit, including the symbol or field when excerpts name it
- behavior to preserve
- `write` — paths this step must mutate, including files the step creates. Survey reads stay out of `write`. Do not leave `write` empty when the step creates or edits a file.
- `mustRead` — read-only context the agent needs before writing
- done-when `expectedOutcome`
- When the ask names a class of existing files, list every observed member and put those mutations on `write`. Do not seal a plan that drops members discovery has not finished listing.

Every Verify step names the repository's declared command, optional expected exit, optional expected output, and the result that proves the change. Prefer a focused command that can run in this environment. A full browser, device, or package-wide suite is not the Verify command when a narrower declared command already proves the change. Do not declare a package-wide command that already fails on untouched files; use a focused command that covers the changed files. Bare `npm run`, `pnpm`, `yarn`, or `bun` listings are not verify commands. Every verify command must exit on its own: dev servers, watchers, previews, and report viewers (`dev`, `start`, `serve`, `watch`, `preview`, `*:open`) are dropped from the plan. `expectOutput` must be a substring the command already prints or the change will print.

## Small

Short plan. One coherent write set. Fully specified steps.

- Use only observed paths or paths the ask named.
- Prefer one Change phase, then Verify. Add a second Change phase only when a declared dependency requires it.
- Keep findings to the facts that constrain the write set: current behavior, path, and verify command.
- Each Change step uses the Artifact step contract: path, current behavior, exact edit, preserve, `write`, `mustRead`, done-when.
- `actionSummary` tells the executing agent what to change and how to know it is done. Do not write "update the file" without the path and the edit.
- Do not add unrelated cleanup, new packages, invented files, a campaign, or a verification matrix.
- Verify with the declared command already present in the repo and the expected result.

## Medium

Findings first, then ordered work across a few related files. Fully specified steps.

- Open with current-state findings from the entrypoint, direct dependencies, and focused tests.
- Order Change steps as contract or entrypoint → implementation → direct dependents → focused tests.
- Prefer a vertical slice that delivers one working path over building every layer in isolation.
- Preserve existing behavior the ask or excerpts call out. Name that preservation on the relevant step.
- Prefer extending existing loaders, writers, and folders over a new package.
- Stop the write set when the change surface and verification surface are known.
- Each Change step is file-scoped and uses the Artifact step contract: intent, path, current behavior, exact edit, preserve, `write`, `mustRead`, done-when.
- Verify with focused tests and declared checks. Name the command and the expected result. Do not invent a command when the verification method is unknown.

## Large

Full planning spec. Dependency order, named phases, contract decisions, compatibility, risks, verification matrix.

- Findings: 3–8 bullets from files already read — ownership, dual paths, current command behavior, compatibility constraints.
- Rules: identity fields, default behavior, compatibility, naming, and any contract the change must keep.
- Contract decisions come from excerpts. Do not defer field names, command names, or current behavior that excerpts already show.
- For layout or migration: canonicalize the observed tree. Fix existing writers, loaders, docs, and shims. Do not invent a new package tree or mass-move stable ids unless discovery proved the move.
- `proposedStructure` is required for layout and migration. `outputShape` is required for JSON, CLI, config, or record contracts.
- Phases follow dependency order. Each phase leaves the system working and ends with a check. Checkpoint after every few phases.
- Put contract, implementation, dependents, tests, and docs on Change phases before Verify. Tagging or wiring one folder is a step inside a phase, not a reason to omit the files Verify will run.
- Prefer vertical slices that deliver one working path over building every layer in isolation.
- Each Change step: `Phase N — short label`, intent, actionSummary with paths and APIs, current behavior, exact edit, preserve, `write`, `mustRead`, expectedOutcome.
- High-risk contract work comes early. Name success criteria on each phase.
- Risks name the failure, severity, and the mitigation already available in the repo.
- Verification matrix: each declared command, what it proves, expected exit, expected output when relevant.
- Out of scope names the neighboring behavior this plan leaves unchanged.
- The plan artifact is the plan. Do not write a separate plan or todo file.

# Playbook

Visible plans are reviewed, then Build runs the sealed write set. Keep playbook notes here. The draft injector does not send this section.
