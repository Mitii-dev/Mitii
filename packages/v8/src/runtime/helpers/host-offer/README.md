# Host offer / campaign surface

Single owner for Continue / Fix verification / Build CTAs across desktop, CLI, and VS Code.

Host **Continue chips are plan-route only** (Build after a visible plan). Ask / answer / diagnose / mid-execute never show a Continue bar — the user types `continue` when they want to proceed. Desks are never seeded from freeform answers.

## Does

- `resolveRunOffer` — desk + `nextAction` → `plan_continue` | `verify_repair` | `subtle_continue` | `none` (weak / discovery → none).
- `resolveCampaignSurface` — wraps the offer with **mode gates** so Ask never shows campaign CTAs even with a sticky host desk.

## Mode matrix

| Effective mode | Continue / Fix | Build | Carry / persist desk |
|----------------|----------------|-------|----------------------|
| ask (incl. review, database readonly) | no | no | no |
| plan | no execution Continue | yes if pending plan | no |
| agent (incl. database readwrite) | yes per offer | yes if pending + !started | yes when offer ≠ none |

## Related

`helpers/campaign` owns `CampaignState` (`activePhaseId`, `completedPhaseIds`, `deskOpen`) synced onto the runtime store after plan materialize and finish desk policy.

Desk carry is Continue-only (`shouldCarryCampaignDesk`): new / steer / non-Continue follow-ups drop the sticky checklist so leftover CTAs cannot hijack a new work unit.

## Non-responsibilities

Does not run tools, materialize desks, or own thread persistence — hosts call these helpers and render.
