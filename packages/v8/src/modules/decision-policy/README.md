# Decision Policy

The referee: it reads the evidence about a request and decides what the agent is allowed to do.

## Does
- Scans the request for prompt-injection signals and clamps authority when found.
- Chooses the route and planning depth.
- Seals `mode=plan` to the visible plan plate **before** anti-nag clarify so plan runs discover → draft → after_plan gates (not a tool-less clarify handoff). Agent anti-nag uses the same depth rules: visible-class still Plan→Build; unknown or unconfident size takes the internal plan with no host pause.
- **D8:** Medium and large agent work seals a visible plan before Build. Confident small work stays on execute with `planningDepth=none`. Unknown size takes `planningDepth=internal`, never the fast path. Plate depth uses `resolvePlatePlanningDepth` (hint + taskBand + scope), not hint alone. Wide scope (`repository` / `workspace`) promotes to a visible plan only when the officer did not size the work as small + trivial/simple + `planningHint: none`; breadth is not size.
- Applies dialogue continuity bias (`priorRoute` × `endingPosture` × user stance) so follow-ups after an open proposal promote to execute without phrase lists.
- Compiles the tool grant, intersected with host safety limits.
- Sets verification requirements and approval needs.
- Records the decision with reason codes and a trace; `narrow` / `widen` adjust a grant afterward.
- **`widen` requires a registered upgrade plate id** (S2C-UPGRADE) — no casual grant expansion.

## Contract
Works on a contract: validated input in → pipeline/steps → validated output out. Reason codes explain outcomes.

**Input:** `DecisionPolicyInput` (request envelope, understanding result, optional repository state, approval / plan modes, host capabilities, `windowPolicy`).
**Output:** `ExecutionDecision` (route, planning, tool grant, verification, approvals, reason codes, trace). Invalid input throws `DecisionPolicyError`.
**Pipeline:** `DecisionPolicyPipeline` 4 stages (S2C-FLOW):
`1-normalize-and-guard` → `2-resolve-route-and-gate` → `3-compile-grant-and-fences` → `4-emit-decision-and-trace`
(legacy 7 micro-steps remain as private helpers inside those stages).
**Scopes:** dual-write `pathScopes`/`mutationPathScopes` + unified `scopes.readPaths`/`writePaths`/`protectedPaths`.
**Routes:** canonical `answer` (merged `direct_answer` + `repository_answer`); legacy aliases still parse for one release via `normalizeExecutionRoute`. Answer defaults to grant profile `research`.
**Tool families:** `rules/tool-families.ts` is the SSOT; `toModelToolSurface(grant)` owns prompt tool lists.
**Ports we offer / need:** none of its own; optional `ModuleLoggerPort`. No adapters are required.

## Dependencies
**Upstream (this module uses):** request-intake, request-understanding, repository-state, window-budget (types and policy inputs).
**Downstream (who uses this):** planning, prompt-construction, skills, verification, and the engine / tool-runtime (grant validation on every tool call).

## How to use
```ts
import { DecisionPolicyPipeline } from "@mitii/v8/modules/decision-policy";

const decision = new DecisionPolicyPipeline().decide(input);
```

## Example
Input (illustrative, abbreviated):
```json
{
  "envelope": { "mode": "agent", "message": "Fix the null crash in LoginForm" },
  "understanding": { "intent": { "status": "accepted" } },
  "windowPolicy": { "usableInputTokens": 68000 }
}
```
Output (illustrative, abbreviated):
```json
{ "route": "diagnose", "grant": { "allowedTools": ["read_file", "edit_file"] }, "verification": { "required": true }, "reasonCodes": ["…"] }
```

## Command risk

`classifyCommandRisk({ argv, workspaceRoot })` returns `routine`, `destructive`,
`outside_workspace` or `critical` with a stable `command_risk_*` reason code and
a short detail. It judges what a command can do, not which tool family it is
from: shell wrappers (`bash -c`), pipes, redirections, command substitutions and
transparent wrappers (`env`, `nohup`, `xargs`, …) are unpacked, each program is
rated from the tables in `rules/commandRisk.ts`, path-like arguments are checked
against the workspace root, and a destructive program aimed outside the
workspace is `critical`. `COMMAND_RISK_REQUIRES_APPROVAL` maps approval mode ×
risk to "pause for the user". Limits: it reads argv and scripts, not the code an
interpreter runs (`node -e`), and it cannot follow symlinks.

## Non-responsibilities
Does not run tools or plans, index the repository, build prompts, or classify intent (request-understanding does that).
