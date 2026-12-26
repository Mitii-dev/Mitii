# Clarification

UI-safe clarification payload + session for every `clarification_required` origin.

## Owns
- `buildClarificationPayload` (question + options + session)
- `normalizeClarificationPayload` (2–4 options, exactly one recommended, recommended first)
- Origin cards for `early_decide`, `scope_fork`, `hollow_plan`, and `evidence_gap`
- `loadClarificationSkillText` for officer / plan-clarify injection (clarify routes skip enrich). The playbook tells the model to decide from observed files and ask only for a real product fork.
- `resolveClarificationAnswer` / `amendMessageWithClarification`
- `maxClarifySuspends` cap: after two pauses, assume the recommended option and continue

## Does not own
- Decision Policy pause authority
- Host rendering of the decision card
- Approvals, continue walls, or finish CTAs
