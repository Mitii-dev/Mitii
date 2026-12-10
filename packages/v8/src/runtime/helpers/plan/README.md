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
| `continue_internal` | Continue enrich/mutate |
| `skip` | No plan ran |

`complete_plan_ready` is an **exit-policy label**, not `status: completed`
without a CTA.

## Memory and handoff

Plan mode recalls `plan_evidence` facts and repository-context notes before drafting. After the plan is stored, grounded facts are written through the memory commit port. Execute packs carry findings, rules, mustRead, and symbols for the active phase.

## Non-responsibilities

- Drafting `PlanArtifact` (owned by `modules/planning`)
- Host disk save of `.mitii/plans` (owned by `packages/host`)
- Engine live dig/draft (removed W6 — runtime 7–8 only)
