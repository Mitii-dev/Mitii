# Plan helpers (runtime)

**Responsibility:** plan pipeline orchestration helpers used by runtime steps
7–8 and resume — exit policy, steer, desk materialize, living revise, converge.

## Plan exit (D1)

See also `runtime/helpers/gates/README.md` glossary.

| Policy kind (`resolvePlanExit`) | I/O |
|---------------------------------|-----|
| `complete_plan_ready` | Suspend `plan_approval_required` + `nextOnApprove: host_build` |
| `suspend_plan_approval` | Suspend `plan_approval_required` + `nextOnApprove: replate_execute` |
| `suspend_clarify_hollow` | Clarify suspend |
| `continue_internal` | Continue enrich/mutate only after a ready internal plan |
| `skip` | No plan ran |

`complete_plan_ready` is an **exit-policy label**, not `status: completed`
without a CTA.

Agent runs that seal to `route=plan` draft with the Plan-mode budget, wait for host Build, and keep the execution desk deferred until approval. A hollow visible or internal agent plan suspends for clarification instead of continuing into execute. After Build, the current request authorizes implementation of the approved plan, and execute materializes the active phase desk before tools run, then packs that phase through `getPhase`. Writes, deletes, and moves settle the live row; a target that needs no edit is declared through `record_phase_outcome` and validated against read evidence. A text stop gets a bounded typed reminder (counted per phase across resumes) naming the remaining targets, never a prose-matched continuation. A `blocked` outcome ends the run on that phase; Continue reopens it. A Build run keeps executing phase by phase: when a phase allocation ends, execute refreshes that allocation in-loop and continues until the campaign drains. When the active phase advances, execute re-packs from the live store (the finished phase's tool traffic is dropped; its outcome lives in the phase notebook) so the next model call starts from the next `getPhase` packet and task brief. The saved plan file stays readable through the workspace `.mitii` project-store link. Continue and an approved mutation resume with `turnKind=continue` (`resumeKeepsCampaignDesk`), keep the hydrated campaign desk, and does not replant phase 1 over unfinished later phases.

## Memory and handoff

Plan mode recalls typed plan facts and repository-context notes before drafting. After the plan is stored, compact typed facts are written through the memory commit port. Execute packs carry findings, rules, mustRead, symbols, likelyModify, affected, verification, retrySafe, previous notes, and the saved plan file path for the active phase. Each pack ends with a short working method built from the phase's own write and read lists: read those files in one batched call, do not re-open the plan file the pack already carries, and run the phase check once after the edits rather than after every patch. Build resume stores that path when the host has already written the plan file. A soft living revise refreshes the active phase brief.

## Non-responsibilities

- Drafting `PlanArtifact` (owned by `modules/planning`)
- Host disk save of `.mitii/plans` (owned by `packages/host`)
- Engine live dig/draft (removed W6 — runtime 7–8 only)
