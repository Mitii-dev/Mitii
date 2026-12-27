/**
 * What a replan must fix after the engine refused a draft, keyed by the
 * rejection code (first matching prefix wins). Generic: no tool or repo names.
 */
export const PLAN_REJECTION_HINTS: ReadonlyArray<{ codePrefix: string; hint: string }> = [
  {
    codePrefix: "plan_hollow_open_questions",
    hint: "Answer open questions from the request and the evidence instead of listing them; keep only questions nothing here can answer.",
  },
  {
    codePrefix: "plan_hollow_generic_skeleton",
    hint: "Replace generic Investigate/Implement/Test phases with the specific work this request needs.",
  },
  {
    codePrefix: "plan_hollow_no_steps",
    hint: "Return at least one Change step and one Verify step.",
  },
  {
    codePrefix: "plan_quality_weak_verification",
    hint: "Give a Verify step an executable command that proves the change.",
  },
  {
    codePrefix: "plan_quality_vague_actions",
    hint: "State each action concretely: what is added, edited, or run.",
  },
];

export const PLAN_REJECTION_CONCRETE_HINT =
  "Every Change step must name the files it writes (write / targetRefs) or the exact command it runs, for example a package-manager install with the requested versions.";
