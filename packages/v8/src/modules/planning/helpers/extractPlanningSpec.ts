import type { PlanningSkillHint, PlanningTaskEvidence } from "../contracts";

/** Skeleton phase parsing stays short; the draft spec may be longer. */
export const PLANNING_SKELETON_MAX_CHARS = 2_000;
export const PLANNING_SPEC_MAX_CHARS = 8_000;

export type PlanningSpecDepth = "small" | "medium" | "large";

const PLANNING_START =
  /^(?:Planning:\s*|#{1,3}\s+(?:agent\s+discovery|planning|plan\s+template)\s*)$/im;
const PLANNING_STOP =
  /\n#{1,3}\s+(?:playbook|when\s+to\s+use|when\s+not|overview|step\s+\d)\b/i;
const DEPTH_HEADING = /^##\s+(artifact|small|medium|large|steps|research)\s*$/im;

/**
 * Extract the skill Planning block and stop before Playbook essays.
 */
export function extractPlanningBlock(
  content: string,
  maxChars: number,
): string | undefined {
  const start = content.match(PLANNING_START);
  if (start?.index === undefined) {
    return undefined;
  }
  const after = content.slice(start.index + start[0].length);
  const stop = after.search(PLANNING_STOP);
  const bounded = (stop >= 0 ? after.slice(0, stop) : after).trim();
  return bounded.length > 0 ? bounded.slice(0, maxChars) : undefined;
}

export function extractPlanningSpec(content: string): string | undefined {
  return extractPlanningBlock(content, PLANNING_SPEC_MAX_CHARS);
}

export function isStructuredPlanningSpec(spec: string): boolean {
  return DEPTH_HEADING.test(spec);
}

export function resolvePlanningSpecDepth(
  evidence: Pick<PlanningTaskEvidence, "taskSize" | "scope" | "complexity">,
): PlanningSpecDepth {
  const size = (evidence.taskSize ?? "").trim().toLowerCase();
  if (size === "small") return "small";
  if (size === "medium") return "medium";
  if (size === "large" || size === "xlarge") return "large";
  if (isWidePlanningScope(evidence.scope, evidence.complexity)) {
    return "large";
  }
  return "medium";
}

export function sliceVisiblePlanningSpec(
  spec: string,
  depth: PlanningSpecDepth,
): string {
  const sections = splitPlanningSections(spec);
  if (!sections.has("artifact")) {
    return spec;
  }
  const depthKey = depth;
  const parts = [
    sections.get("preamble"),
    labeledSection("Artifact", sections.get("artifact")),
    labeledSection(titleCaseDepth(depthKey), sections.get(depthKey)),
  ].filter((part): part is string => Boolean(part && part.trim()));
  return parts.join("\n\n").trim() || spec;
}

export function renderPlanningSkillSpecs(params: {
  skills: readonly PlanningSkillHint[];
  evidence: Pick<PlanningTaskEvidence, "taskSize" | "scope" | "complexity">;
}): string[] {
  const rendered: string[] = [];
  for (const skill of params.skills) {
    const spec = extractPlanningSpec(skill.content);
    if (!spec || !isStructuredPlanningSpec(spec)) {
      continue;
    }
    if (hasVisibleDepthSections(spec)) {
      rendered.push(
        sliceVisiblePlanningSpec(spec, resolvePlanningSpecDepth(params.evidence)),
      );
      continue;
    }
    rendered.push(spec);
  }
  return rendered;
}

function hasVisibleDepthSections(spec: string): boolean {
  return (
    /^##\s+artifact\s*$/im.test(spec) &&
    /^##\s+(small|medium|large)\s*$/im.test(spec)
  );
}

function splitPlanningSections(spec: string): Map<string, string> {
  const sections = new Map<string, string>();
  const lines = spec.split(/\r?\n/);
  let current = "preamble";
  const buckets = new Map<string, string[]>();
  buckets.set(current, []);
  for (const line of lines) {
    const heading = /^##\s+(artifact|small|medium|large|steps|research)\s*$/i.exec(
      line.trim(),
    );
    if (heading) {
      current = heading[1]!.toLowerCase();
      if (!buckets.has(current)) {
        buckets.set(current, []);
      }
      continue;
    }
    buckets.get(current)?.push(line);
  }
  for (const [key, value] of buckets) {
    const text = value.join("\n").trim();
    if (text) {
      sections.set(key, text);
    }
  }
  return sections;
}

function labeledSection(title: string, body: string | undefined): string | undefined {
  if (!body) return undefined;
  return `## ${title}\n${body}`;
}

function titleCaseDepth(depth: PlanningSpecDepth): string {
  return depth[0]!.toUpperCase() + depth.slice(1);
}

function isWidePlanningScope(scope?: string, complexity?: string): boolean {
  const normalizedScope = (scope ?? "").trim().toLowerCase();
  const normalizedComplexity = (complexity ?? "").trim().toLowerCase();
  return (
    normalizedScope.includes("multi_package") ||
    normalizedScope.includes("repo") ||
    normalizedScope.includes("workspace") ||
    normalizedComplexity === "complex" ||
    normalizedComplexity === "very_complex"
  );
}
