import type { ResumePlan } from "../types";

export function resumeClarification(input: {
  clarifyOrigin?: string;
  hasPlanDraft?: boolean;
}): ResumePlan {
  const origin = input.clarifyOrigin;
  // D17 — evidence_gap answers re-enter dig/draft via decide.
  if (origin === "evidence_gap") {
    return {
      reenter: "decide",
      reasonCodes: ["resume_clarify_evidence_gap"],
    };
  }
  if (
    (origin === "scope_fork" || origin === "hollow_plan") &&
    input.hasPlanDraft
  ) {
    return { reenter: "after_plan", reasonCodes: ["resume_clarify_after_plan"] };
  }
  return { reenter: "decide", reasonCodes: ["resume_clarify_decide"] };
}
