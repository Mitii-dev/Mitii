/**
 * Mermaid-in-plan — deterministic phase flowchart for MD SSOT.
 * Labels stay quote-free so host Mermaid renderers stay happy.
 */

export type PlanPhaseMermaidInput = {
  phases: readonly {
    id: string;
    name: string;
    dependencies?: readonly string[];
    /** Soft G10 marker — annotated on the flowchart label only. */
    parallelizable?: boolean;
    steps?: readonly { intent: string }[];
  }[];
  /** Preferred diagram body (no fences) from the draft model. */
  flowMermaid?: string;
};

/** Sanitize node label: no quotes / brackets; short. */
export function sanitizeMermaidPhaseLabel(raw: string): string {
  const cleaned = raw
    .replace(/["`\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 48);
  return cleaned.length > 0 ? cleaned : "Phase";
}

/**
 * Build a fenced mermaid flowchart for the plan.
 * Prefers draft `flowMermaid`, then step-derived migration phases, then
 * phase deps. Omits the useless two-node Change→Verify diagram.
 */
export function mermaidIsBranched(body: string): boolean {
  if (/\{/.test(body) || /\|\|/.test(body)) return true;
  const outgoing = new Map<string, number>();
  for (const match of body.matchAll(/([A-Za-z][\w]*)\s*--/g)) {
    const id = match[1]!;
    outgoing.set(id, (outgoing.get(id) ?? 0) + 1);
  }
  return [...outgoing.values()].some((count) => count > 1);
}

export function buildPlanPhaseMermaid(
  plan: PlanPhaseMermaidInput,
): string | undefined {
  const authored = plan.flowMermaid?.trim();
  if (authored) {
    const body = stripMermaidFences(authored);
    return mermaidIsBranched(body) ? fenceMermaid(body) : undefined;
  }

  const fromSteps = buildMermaidFromChangeSteps(plan);
  if (fromSteps) return undefined;

  const phases = plan.phases.slice(0, 12);
  if (phases.length === 0) return undefined;
  if (isTrivialChangeVerifyPair(phases)) {
    // Two-node Change→Verify adds no information — omit rather than emit.
    return undefined;
  }

  const nodeIds: string[] = [];
  const lines: string[] = ["flowchart TD"];
  for (const [index, phase] of phases.entries()) {
    const nodeId = `P${index + 1}`;
    nodeIds.push(nodeId);
    const label =
      phase.parallelizable === true
        ? `${sanitizeMermaidPhaseLabel(phase.name)} ||`
        : sanitizeMermaidPhaseLabel(phase.name);
    lines.push(`  ${nodeId}[${label}]`);
  }

  const idByPhaseId = new Map(
    phases.map((phase, index) => [phase.id, nodeIds[index]!] as const),
  );
  let edged = false;
  for (const [index, phase] of phases.entries()) {
    const to = nodeIds[index]!;
    const deps = (phase.dependencies ?? []).filter(
      (dep) => typeof dep === "string" && dep.trim().length > 0,
    );
    if (deps.length > 0) {
      for (const dep of deps) {
        const from = idByPhaseId.get(dep);
        if (from && from !== to) {
          lines.push(`  ${from} --> ${to}`);
          edged = true;
        }
      }
    }
  }
  if (!edged && nodeIds.length >= 2) {
    for (let i = 0; i < nodeIds.length - 1; i += 1) {
      lines.push(`  ${nodeIds[i]} --> ${nodeIds[i + 1]}`);
    }
  }

  const body = lines.join("\n");
  return mermaidIsBranched(body) ? fenceMermaid(body) : undefined;
}

function buildMermaidFromChangeSteps(
  plan: PlanPhaseMermaidInput,
): string | undefined {
  const change = plan.phases.find((phase) =>
    /^change$/i.test(phase.name.trim()),
  );
  const verify = plan.phases.find((phase) =>
    /^verify$/i.test(phase.name.trim()),
  );
  if (!change?.steps || change.steps.length < 2) return undefined;

  const labels: string[] = [];
  const seen = new Set<string>();
  for (const step of change.steps) {
    const label = migrationPhaseLabel(step.intent);
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    labels.push(label);
    if (labels.length >= 8) break;
  }
  if (labels.length < 2) return undefined;

  const lines: string[] = ["flowchart TD"];
  const ids: string[] = [];
  for (const [index, label] of labels.entries()) {
    const id = `M${index + 1}`;
    ids.push(id);
    lines.push(`  ${id}[${sanitizeMermaidPhaseLabel(label)}]`);
  }
  if (verify) {
    const id = `M${ids.length + 1}`;
    ids.push(id);
    lines.push(`  ${id}[${sanitizeMermaidPhaseLabel("Verify")}]`);
  }
  for (let i = 0; i < ids.length - 1; i += 1) {
    lines.push(`  ${ids[i]} --> ${ids[i + 1]}`);
  }
  return fenceMermaid(lines.join("\n"));
}

function migrationPhaseLabel(intent: string): string {
  const trimmed = intent.trim();
  const phase = trimmed.match(/^phase\s*(\d+)\s*[—:\-]\s*(.+)$/i);
  if (phase) {
    return `Phase ${phase[1]}: ${phase[2]!.trim()}`.slice(0, 48);
  }
  const numbered = trimmed.match(/^(\d+)[.)]\s*(.+)$/);
  if (numbered) {
    return numbered[2]!.trim().slice(0, 48);
  }
  return trimmed.slice(0, 48);
}

function isTrivialChangeVerifyPair(
  phases: PlanPhaseMermaidInput["phases"],
): boolean {
  if (phases.length !== 2) return false;
  const names = phases.map((phase) => phase.name.trim().toLowerCase()).sort();
  return names[0] === "change" && names[1] === "verify";
}

function stripMermaidFences(body: string): string {
  return body
    .replace(/^```(?:mermaid)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function fenceMermaid(body: string): string {
  const rawLines = body.split("\n").map((line) => line.trimEnd());
  while (rawLines.length > 0 && rawLines[0]!.length === 0) rawLines.shift();
  while (
    rawLines.length > 0 &&
    rawLines[rawLines.length - 1]!.length === 0
  ) {
    rawLines.pop();
  }
  const content = rawLines.join("\n").trim();
  if (!content) return ["```mermaid", "flowchart TD", "  A[Plan]", "```"].join("\n");
  const withHeader = /^flowchart\b/i.test(content)
    ? content
    : `flowchart TD\n${content}`;
  return ["```mermaid", withHeader, "```"].join("\n");
}
