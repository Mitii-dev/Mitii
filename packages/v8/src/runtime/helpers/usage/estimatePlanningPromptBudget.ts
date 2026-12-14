import type { ModelRequest } from "../../../modules/model-gateway";
import type { PromptBudgetSketch } from "../store/PackTurn";

const CHARS_PER_TOKEN = 4;

type SectionName = PromptBudgetSketch["sections"][number]["section"];

function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / CHARS_PER_TOKEN));
}

function add(into: Map<SectionName, number>, section: SectionName, tokens: number): void {
  if (tokens <= 0) return;
  into.set(section, (into.get(section) ?? 0) + tokens);
}

function classifySystem(text: string, into: Map<SectionName, number>): void {
  const markers: Array<{ section: SectionName; pattern: RegExp }> = [
    { section: "rules", pattern: /(?:^|\n)(?:#+\s*)?Project rules\b/i },
    { section: "skills", pattern: /(?:^|\n)(?:#+\s*)?(?:Skills|Available skills|Skill catalog)\b/i },
    { section: "memory", pattern: /(?:^|\n)(?:#+\s*)?(?:Memory|Recalled memory)\b/i },
    { section: "plan", pattern: /(?:^|\n)(?:#+\s*)?(?:Plan guidance|Current plan)\b/i },
  ];
  const hits = markers
    .map((marker) => {
      const match = marker.pattern.exec(text);
      return match ? { section: marker.section, index: match.index } : null;
    })
    .filter((hit): hit is { section: SectionName; index: number } => hit != null)
    .sort((a, b) => a.index - b.index);

  if (hits.length === 0) {
    add(into, "system", estimateTokens(text));
    return;
  }

  add(into, "system", estimateTokens(text.slice(0, hits[0]!.index)));
  for (let i = 0; i < hits.length; i += 1) {
    const start = hits[i]!.index;
    const end = hits[i + 1]?.index ?? text.length;
    add(into, hits[i]!.section, estimateTokens(text.slice(start, end)));
  }
}

function toolTokens(tool: { name?: string; description?: string; inputSchema?: unknown }): number {
  try {
    return estimateTokens(
      JSON.stringify({
        name: tool.name ?? "",
        description: tool.description ?? "",
        inputSchema: tool.inputSchema ?? {},
      }),
    );
  } catch {
    return estimateTokens(tool.name ?? "");
  }
}

/** Estimate a prompt-budget snapshot from a planning model request. */
export function estimatePlanningPromptBudget(
  request: ModelRequest,
  contextWindowTokens: number,
): PromptBudgetSketch {
  const used = new Map<SectionName, number>();
  let mcpTokens = 0;

  for (const message of request.messages) {
    const tokens = estimateTokens(message.content ?? "");
    if (message.role === "system") {
      classifySystem(message.content ?? "", used);
      continue;
    }
    if (message.role === "tool") {
      add(used, "repository", tokens);
      continue;
    }
    add(used, "conversation", tokens);
  }

  for (const tool of request.tools ?? []) {
    const tokens = toolTokens(tool);
    if ((tool.name ?? "").startsWith("mcp__")) {
      mcpTokens += tokens;
    }
    add(used, "tools", tokens);
  }

  const sections: SectionName[] = [
    "system",
    "rules",
    "skills",
    "memory",
    "plan",
    "conversation",
    "repository",
    "tools",
    "output_reserve",
  ];
  const totalUsedTokens = [...used.values()].reduce((sum, value) => sum + value, 0);
  const windowTokens = Math.max(1, Math.floor(contextWindowTokens) || 1);
  const outputReservedTokens = Math.max(
    0,
    Math.min(request.maximumOutputTokens ?? 0, windowTokens - 1),
  );

  return {
    contextWindowTokens: windowTokens,
    outputReservedTokens,
    inputBudgetTokens: Math.max(0, windowTokens - outputReservedTokens),
    totalUsedTokens,
    totalOmittedTokens: 0,
    totalTruncatedTokens: 0,
    withinLimits: totalUsedTokens <= windowTokens,
    mcpTokens,
    sections: sections.map((section) => ({
      section,
      allocatedTokens: used.get(section) ?? 0,
      usedTokens: used.get(section) ?? 0,
      omittedTokens: 0,
      truncatedTokens: 0,
    })),
  };
}

export function estimateMcpToolTokens(
  tools: ReadonlyArray<{ name?: string; description?: string; inputSchema?: unknown }> | undefined,
): number {
  let total = 0;
  for (const tool of tools ?? []) {
    if ((tool.name ?? "").startsWith("mcp__")) total += toolTokens(tool);
  }
  return total;
}
