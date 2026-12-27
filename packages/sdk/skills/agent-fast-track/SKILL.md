---
name: agent-fast-track
title: Agent Fast Track
description: Make a small, well-defined change without a plan draft, then prove it with the repository's own check.
intents: [feature, bugfix, test, config, docs, style]
routes: [execute]
tags: [fast, execute, named-file]
stages: [tool_loop]
sizeClass: S
priority: 160
alwaysApply: false
enabled: true
when: [The ask is a small execute with explicit file paths, Planning depth is none]
instruction: No plan is drafted. Read the named files and what they directly use, make the smallest complete change, run the repository's declared check once, and report exactly what changed and what the check showed.
---

# Fast track

This path does not draft a plan. The ask is small enough to do directly, so the instructions here replace one.

## Understand

- Restate the change to yourself in one sentence: which files, what behavior, what "done" looks like.
- Read the named files in one batched read. Also read the files they directly import or are called from when the change touches a shared function, type, or config key.
- Find the repository's declared check for this area: a test, typecheck, lint, or build script the repo already defines. Use the package manager the lockfile shows.

## Change

- Edit the files the ask named. Touch another file only when the change cannot be complete without it (for example a caller of a renamed function, or a type the change extends). Say why in the summary.
- Match the surrounding code: naming, error handling, and style.
- Make the smallest complete change. No unrelated cleanup, no new packages, no invented files.
- Keep patches small. If a patch fails, re-read the file and retry with a smaller patch.

## Verify

- Run the declared check once the edits are in. If it fails because of your change, fix it and run it again.
- If it fails on files you did not touch, say so. Do not edit unrelated code to make it pass.
- If no check exists or it cannot run here, say that plainly. Never report a check as passed when it did not run.

## Report

- List the files changed and one line per file on what changed.
- Name the check you ran and its result.
- Name anything you could not finish.
