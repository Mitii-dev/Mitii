import type { DiscoveryBrief, PlanArtifact } from "../contracts";

export type PlanMemoryFact = {
  title: string;
  content: string;
  files: string[];
  tags: string[];
  type?: "pattern" | "preference" | "architecture" | "bug" | "workflow" | "fact";
  claimKey?: string;
};

/**
 * Compact typed plan facts. Plan Markdown stays the source of truth.
 * Discovery inventories and per-step write dumps stay out of durable memory.
 */
export function buildPlanMemoryFacts(
  plan: PlanArtifact,
  brief: DiscoveryBrief | undefined,
): PlanMemoryFact[] {
  const facts: PlanMemoryFact[] = [];
  const files = [
    ...new Set([
      ...(brief?.filesRead ?? []).map((file) => file.path),
      ...plan.phases.flatMap((phase) =>
        phase.steps.flatMap((step) => step.targetRefs),
      ),
    ]),
  ]
    .map((path) => path.replace(/\\/g, "/").replace(/^\.\//, ""))
    .slice(0, 16);
  const push = (
    title: string,
    content: string,
    type: PlanMemoryFact["type"],
    claimKey: string,
    tags: string[],
    factFiles: string[] = [],
  ) => {
    const text = content.trim().slice(0, 500);
    if (!text || facts.length >= 12) return;
    facts.push({
      title: title.slice(0, 80),
      content: `plan: ${text}`,
      files: factFiles,
      tags: [
        "plan_fact",
        "planning",
        ...tags,
        ...(type === "architecture" && factFiles.length > 0
          ? ["repository_note"]
          : []),
      ],
      type,
      claimKey,
    });
  };

  const layoutFiles = files.slice(0, 6);
  push(
    "plan objective",
    layoutFiles.length > 0
      ? `${plan.objective}. Files: ${layoutFiles.join(", ")}`
      : plan.objective,
    "architecture",
    "plan:objective",
    ["objective"],
    layoutFiles,
  );
  if (plan.proposedStructure?.trim()) {
    push(
      "plan layout",
      plan.proposedStructure,
      "architecture",
      "layout:plan",
      ["layout"],
      layoutFiles,
    );
  }
  for (const rule of (plan.rules ?? []).slice(0, 4)) {
    push("plan rule", rule, "preference", `rule:${rule.slice(0, 40)}`, ["rule"]);
  }
  for (const constraint of plan.constraints.slice(0, 4)) {
    push(
      "plan constraint",
      constraint,
      "preference",
      `rule:${constraint.slice(0, 40)}`,
      ["constraint"],
    );
  }
  for (const command of plan.verification.commands.slice(0, 3)) {
    push(
      "plan command",
      command,
      "workflow",
      `plan:command:${command.slice(0, 40)}`,
      ["verify"],
    );
  }
  return facts;
}
