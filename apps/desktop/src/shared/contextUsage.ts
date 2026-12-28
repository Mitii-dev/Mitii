/**
 * Context-window breakdown for Desktop token meter: section detail from
 * `prompt_ready`, fill from the last `model_turn` the provider measured.
 */

export interface ContextUsageSlice {
  id: string;
  label: string;
  tokens: number;
  active: boolean;
}

export interface ContextUsageNode {
  id: string;
  label: string;
  usedTokens: number;
  allocatedTokens?: number;
  omittedTokens?: number;
  truncatedTokens?: number;
  kind: 'output' | 'tools' | 'usable' | 'section' | 'source' | 'free';
  active: boolean;
  children?: ContextUsageNode[];
}

export interface ContextUsageBreakdown {
  slices: ContextUsageSlice[];
  tree?: ContextUsageNode[];
  totalTokens: number;
  contextWindow: number;
  fillRatio: number;
  estimated: boolean;
  source?: 'host_estimate' | 'prompt_budget' | 'provider_reported';
  /** Cached prompt tokens of the last request; absent when the provider did not report them. */
  cachedTokens?: number;
  updatedAt?: string;
}

/** A breakdown as the token meter stores it (`estimated` may be absent). */
export type ContextUsageBreakdownLike = Omit<ContextUsageBreakdown, 'estimated'> & {
  estimated?: boolean;
};

/** What the provider reported for the last model request. */
export interface ReportedRequestUsage {
  inputTokens: number;
  cacheHitTokens?: number;
}

const SECTION_LABELS: Record<string, string> = {
  repository: 'Repository',
  conversation: 'Conversation',
  plan: 'Plan',
  skills: 'Skills',
  system: 'System prompt',
  rules: 'Rules',
  memory: 'Memory',
  tools: 'Tool definitions',
  mcp: 'MCP',
  output: 'Output reserve',
  output_reserve: 'Output reserve',
};

interface PromptSection {
  section: string;
  allocatedTokens: number;
  usedTokens: number;
  omittedTokens: number;
  truncatedTokens: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function sectionUsed(
  sections: PromptSection[],
  id: string,
): PromptSection | undefined {
  return sections.find((s) => s.section === id);
}

function sumAllocated(sections: PromptSection[], ids: string[]): number {
  return ids.reduce(
    (sum, id) => sum + (sectionUsed(sections, id)?.allocatedTokens ?? 0),
    0,
  );
}

function sectionNode(params: {
  id: string;
  label: string;
  usedTokens: number;
  allocatedTokens: number;
  omittedTokens?: number;
  truncatedTokens?: number;
}): ContextUsageNode {
  return {
    id: params.id,
    label: params.label,
    usedTokens: params.usedTokens,
    allocatedTokens: params.allocatedTokens,
    omittedTokens: params.omittedTokens,
    truncatedTokens: params.truncatedTokens,
    kind: 'section',
    active: params.usedTokens > 0 || params.allocatedTokens > 0,
  };
}

/** Build a VS Code–style window tree from a `prompt_ready` RunEvent. */
export function breakdownFromPromptReady(
  event: unknown,
): ContextUsageBreakdown | null {
  const e = asRecord(event);
  if (!e || e.type !== 'prompt_ready') return null;
  const budget = asRecord(e.budget);
  if (!budget) return null;

  const contextWindow = Math.max(
    1,
    typeof budget.contextWindowTokens === 'number'
      ? budget.contextWindowTokens
      : 0,
  );
  const outputReserved =
    typeof budget.outputReservedTokens === 'number'
      ? budget.outputReservedTokens
      : 0;
  const totalUsed =
    typeof budget.totalUsedTokens === 'number' ? budget.totalUsedTokens : 0;
  const inputBudget =
    typeof budget.inputBudgetTokens === 'number'
      ? budget.inputBudgetTokens
      : Math.max(0, contextWindow - outputReserved);

  const rawSections = Array.isArray(budget.sections) ? budget.sections : [];
  const sections: PromptSection[] = [];
  for (const raw of rawSections) {
    const s = asRecord(raw);
    if (!s || typeof s.section !== 'string') continue;
    sections.push({
      section: s.section,
      allocatedTokens:
        typeof s.allocatedTokens === 'number' ? s.allocatedTokens : 0,
      usedTokens: typeof s.usedTokens === 'number' ? s.usedTokens : 0,
      omittedTokens: typeof s.omittedTokens === 'number' ? s.omittedTokens : 0,
      truncatedTokens:
        typeof s.truncatedTokens === 'number' ? s.truncatedTokens : 0,
    });
  }

  const window = asRecord(e.window);
  const toolSchemaTokens =
    typeof window?.toolSchemaTokens === 'number'
      ? window.toolSchemaTokens
      : (sectionUsed(sections, 'tools')?.allocatedTokens ?? 0);
  const usableInputTokens =
    typeof window?.usableInputTokens === 'number'
      ? window.usableInputTokens
      : inputBudget;

  const repo = sectionUsed(sections, 'repository');
  const conversation = sectionUsed(sections, 'conversation');
  const plan = sectionUsed(sections, 'plan');
  const skills = sectionUsed(sections, 'skills');
  const tools = sectionUsed(sections, 'tools');
  const systemIds = ['system', 'rules', 'memory'];

  const repositoryAllocated =
    typeof window?.repositoryTokens === 'number'
      ? window.repositoryTokens
      : (repo?.allocatedTokens ?? 0);
  const conversationAllocated =
    typeof window?.conversationTokens === 'number'
      ? window.conversationTokens
      : (conversation?.allocatedTokens ?? 0);
  const planUsed =
    typeof window?.planUsedTokens === 'number'
      ? window.planUsedTokens
      : (plan?.usedTokens ?? 0);
  const planAllocated =
    planUsed > 0
      ? typeof window?.planTokens === 'number'
        ? window.planTokens
        : (plan?.allocatedTokens ?? 0)
      : 0;
  const skillsAllocated =
    typeof window?.skillsTokens === 'number'
      ? window.skillsTokens
      : (skills?.allocatedTokens ?? 0);
  const systemAllocated =
    typeof window?.systemTokens === 'number'
      ? window.systemTokens
      : sumAllocated(sections, systemIds);

  const repository = sectionNode({
    id: 'repository',
    label: 'Repository',
    usedTokens: repo?.usedTokens ?? 0,
    allocatedTokens: repositoryAllocated,
    omittedTokens: repo?.omittedTokens,
    truncatedTokens: repo?.truncatedTokens,
  });
  const conversationNode = sectionNode({
    id: 'conversation',
    label: 'Conversation',
    usedTokens: conversation?.usedTokens ?? 0,
    allocatedTokens: conversationAllocated,
    omittedTokens: conversation?.omittedTokens,
    truncatedTokens: conversation?.truncatedTokens,
  });
  const planNode = sectionNode({
    id: 'plan',
    label: 'Plan',
    usedTokens: planUsed,
    allocatedTokens: planAllocated,
  });
  const skillsNode = sectionNode({
    id: 'skills',
    label: 'Skills',
    usedTokens: skills?.usedTokens ?? 0,
    allocatedTokens: skillsAllocated,
    omittedTokens: skills?.omittedTokens,
  });
  const rulesSec = sectionUsed(sections, 'rules');
  const memorySec = sectionUsed(sections, 'memory');
  const systemOnly = sectionUsed(sections, 'system');
  const systemNode = sectionNode({
    id: 'system',
    label: 'System prompt',
    usedTokens: systemOnly?.usedTokens ?? 0,
    allocatedTokens: systemOnly?.allocatedTokens ?? 0,
  });
  const rulesNode = sectionNode({
    id: 'rules',
    label: 'Rules',
    usedTokens: rulesSec?.usedTokens ?? 0,
    allocatedTokens: rulesSec?.allocatedTokens ?? 0,
  });
  const memoryNode = sectionNode({
    id: 'memory',
    label: 'Memory',
    usedTokens: memorySec?.usedTokens ?? 0,
    allocatedTokens: memorySec?.allocatedTokens ?? 0,
  });

  const sectionUsedTotal =
    repository.usedTokens +
    conversationNode.usedTokens +
    planNode.usedTokens +
    skillsNode.usedTokens +
    systemNode.usedTokens +
    rulesNode.usedTokens +
    memoryNode.usedTokens;
  const freeAllocated = Math.max(
    0,
    usableInputTokens -
      (repositoryAllocated +
        conversationAllocated +
        planAllocated +
        skillsAllocated +
        systemAllocated),
  );

  const usableChildren: ContextUsageNode[] = [
    systemNode,
    rulesNode,
    skillsNode,
    memoryNode,
    repository,
    conversationNode,
    planNode,
  ];
  if (freeAllocated > 0 || usableInputTokens > sectionUsedTotal) {
    usableChildren.push({
      id: 'free',
      label: 'Free / remainder',
      usedTokens: 0,
      allocatedTokens:
        freeAllocated > 0
          ? freeAllocated
          : Math.max(0, usableInputTokens - sectionUsedTotal),
      kind: 'free',
      active: false,
    });
  }

  const toolsNode: ContextUsageNode = {
    id: 'tools',
    label: 'Tool definitions',
    usedTokens: tools?.usedTokens ?? 0,
    allocatedTokens: toolSchemaTokens,
    omittedTokens: tools?.omittedTokens,
    kind: 'tools',
    active: toolSchemaTokens > 0 || (tools?.usedTokens ?? 0) > 0,
  };

  const usableNode: ContextUsageNode = {
    id: 'usable',
    label: 'Usable input',
    usedTokens: sectionUsedTotal,
    allocatedTokens: usableInputTokens,
    kind: 'usable',
    active: true,
    children: usableChildren,
  };

  const outputNode: ContextUsageNode = {
    id: 'output',
    label: 'Output reserve',
    usedTokens: 0,
    allocatedTokens: outputReserved,
    kind: 'output',
    active: outputReserved > 0,
  };

  const tree: ContextUsageNode[] = [outputNode, toolsNode, usableNode];

  const mcpTokens =
    typeof window?.mcpTokens === "number" ? window.mcpTokens : 0;
  const displayOrder = [
    "system",
    "rules",
    "skills",
    "memory",
    "mcp",
    "tools",
    "repository",
    "conversation",
    "plan",
  ];
  const slices: ContextUsageSlice[] = displayOrder.map((id) => {
    if (id === "mcp") {
      return {
        id,
        label: SECTION_LABELS.mcp ?? "MCP",
        tokens: mcpTokens,
        active: true,
      };
    }
    const section = sectionUsed(sections, id);
    const used = section?.usedTokens ?? 0;
    const tokens =
      id === "tools" ? Math.max(0, used - mcpTokens) : used;
    return {
      id,
      label: SECTION_LABELS[id] ?? id,
      tokens,
      active: true,
    };
  });

  return {
    slices,
    tree,
    totalTokens: totalUsed,
    contextWindow,
    fillRatio: Math.min(1, totalUsed / contextWindow),
    estimated: false,
    source: 'prompt_budget',
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Fill the bar from the last request the provider measured: used = its input
 * tokens over the window, cached share = its cache hits. Section slices stay as
 * the planned detail. Unusable reports (no window, no input) leave it unchanged.
 */
export function withReportedRequest(
  breakdown: ContextUsageBreakdownLike | undefined,
  request: ReportedRequestUsage,
  fallbackContextWindow: number,
): ContextUsageBreakdownLike | undefined {
  const contextWindow = breakdown?.contextWindow || fallbackContextWindow;
  const inputTokens = request.inputTokens;
  if (!(contextWindow > 0) || !(inputTokens > 0)) return breakdown;
  const hit = request.cacheHitTokens;
  const { cachedTokens: _previousCached, ...base } = breakdown ?? {
    slices: [],
  };
  return {
    ...base,
    totalTokens: inputTokens,
    contextWindow,
    fillRatio: Math.min(1, inputTokens / contextWindow),
    estimated: false,
    source: 'provider_reported',
    ...(typeof hit === 'number' && hit >= 0
      ? { cachedTokens: Math.min(hit, inputTokens) }
      : {}),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * A new prompt plan replaces the section detail, but until the next request is
 * measured the bar keeps showing the last one that was actually sent.
 */
export function carryReportedRequest(
  next: ContextUsageBreakdownLike,
  previous: ContextUsageBreakdownLike | undefined,
): ContextUsageBreakdownLike {
  if (previous?.source !== 'provider_reported') return next;
  return (
    withReportedRequest(
      next,
      {
        inputTokens: previous.totalTokens,
        ...(typeof previous.cachedTokens === 'number'
          ? { cacheHitTokens: previous.cachedTokens }
          : {}),
      },
      previous.contextWindow,
    ) ?? next
  );
}
