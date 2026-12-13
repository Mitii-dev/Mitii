# Host offer / campaign surface

Single owner for Continue / Fix verification / Build CTAs across desktop, CLI, and VS Code.

Continue is reserved for real walls, including allocation pause and blocked work. Leftover checklist rows keep the campaign looping. Ask / answer / diagnose never show a Continue bar. Desks are never seeded from freeform answers.

## Does

- `resolveRunOffer` — desk + `nextAction` → `verify_repair` | `subtle_continue` | `none` (weak / discovery → none). Leftover checklist rows do not create a Continue offer. The next phase starts without a Continue chip.
- `resolveCampaignSurface` — wraps the offer with **mode gates** so Ask never shows campaign CTAs even with a sticky host desk.

## Mode matrix

| Effective mode | Continue / Fix | Build | Carry / persist desk |
|----------------|----------------|-------|----------------------|
| ask (incl. review, database readonly) | no | no | no |
| plan | no execution Continue | yes if pending plan | no |
| agent (incl. database readwrite) | no leftover Continue chip | yes if pending + !started | yes when an open desk, pending plan, or remaining offer is present |

## Related

`helpers/campaign` owns `CampaignState` (`activePhaseId`, `completedPhaseIds`, `deskOpen`) synced onto the runtime store after plan materialize and finish desk policy.

Desk carry keeps the open brief on Continue turns and on execute follow-ups that continue that work. New asks, steers, and unrelated follow-ups drop leftover campaign focus.

## Non-responsibilities

Does not run tools, materialize desks, or own thread persistence — hosts call these helpers and render.
