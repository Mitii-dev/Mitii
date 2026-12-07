# Run Summary

## Responsibility

Produce a **validated end-of-run summary** after tools and verification settle.
Hosts render this contract — they do not invent leftover prose with heuristics.

## Input

`RunSummaryInput` — user goal, route/grant, changed files, tool/verify evidence,
open checklist, optional draft answer.

## Output

`RunSummaryOutput` discriminated union:

- `kind: "summary"` — whatChanged, verified (command + counts when known),
  leftOpen, nextOffer, blockers
- `kind: "skipped"` — cancel / suspend / no model port

## Stages

1. Validate input
2. Ask the model via `RunSummaryModelPort` (structured JSON only)
3. Validate output; stable reason codes on failure

Wired from runtime finish (`AssembleFinishRunSummary` → `AssembleRuntimeStartResult`).
When a summary succeeds, leftover checklist heuristics are skipped.

## Ports

- `RunSummaryModelPort.complete` — one structured completion

## Non-responsibilities

- Routing / grants
- Re-running tests
- Owning Plan / Fix verification CTAs (consumes evidence; does not invent desks)

## Failure modes

- Model unavailable → `skipped` with `run_summary_model_unavailable`
- Invalid model JSON → `skipped` with `run_summary_parse_failed` (no heuristic rewrite)
