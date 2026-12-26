# Campaign helpers

Own the live plan campaign: start brief, active brief, evidence settle, next task or phase, phase allocation, and finish.

## Does
- Seeds a small-ask brief and isolates a new ask from leftover campaign paths, including leftover write, likely-modify, and read paths.
- Carries the active task brief as work text, including objective, phase index and purpose, rules, constraints, out of scope, active task id, likely-modify paths, files already read or written, last verify result, blockers, remaining phase allocation including wall time, next phase title, and the plan path when a visible plan exists.
- Refuses writes that belong only to a later phase while the active phase is still open. Ownership follows each step's `write` list; a later Verify step that only reads a path does not lock that file. An earlier-phase file stays writable so a repair can land after that phase has advanced.
- Keeps that brief on execute follow-ups that continue the open work.
- Settles the active task from evidence and advances the next task or phase.
- Gives each phase its own allocation from the current execute budget and pauses an unfinished phase when that allocation ends.
- Reports campaign finish only when required work is terminal and no row is blocked. Open required work stays partially completed.
- Keeps blocked work incomplete and names a paused phase so Continue can resume it.
- Leaves leftover checklist rows on the campaign. Continue is reserved for real walls.

## Contract
Helpers read campaign state, the task list, and phase allocation from the runtime store. They return reason codes for settle, advance, allocation pause, and finish.

## Non-responsibilities
Does not render host UI, own durable memory, or replace plan Markdown.
