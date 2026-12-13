# runtime/tools

Grant enforcement and model tool surface. Catalog / adapters move here as
`engine/tool-runtime` evacuates.

**Owned here:**
- `toModelToolSurface(grant)` — prompt tools ⊆ grant
- `checkToolAgainstGrant` — exact deny reasons (`tool_not_allowed`, …)
- Deny reason catalog (`GRANT_DENY_REASONS`)
- `classifyToolEffect` — mutate vs read per tool; mutation ids come from decision-policy `WORKSPACE_MUTATION_TOOL_IDS` (so `move_file` / `delete_directory` leave evidence and need approval like other mutations)
- `record_phase_outcome` (`PhaseOutcomeTool`) — runtime-owned control tool offered only while a write-capable run has an active phase; intercepted by the turn loop and validated by the task-list evaluator, never forwarded to tool-runtime
- `needsMutationApproval` — approval gating; under guided approval, deleting a path this run created itself is exempt (all other deletes still pause)

**Non-responsibilities:** decision-policy plates, host UI, OS sandbox.
