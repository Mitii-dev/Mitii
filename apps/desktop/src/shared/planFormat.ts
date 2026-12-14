/**
 * Format structured PlanArtifact (or plain serializePlanText) as markdown
 * for chat display.
 *
 * Browser-safe: no runtime import from @mitii/sdk / @mitii/v8 (those pull
 * Node builtins into the Vite renderer bundle). Shapes mirror the engine.
 */

export const PLANNING_SCHEMA_VERSION = 1 as const;

export interface PlanStep {
  id: string;
  intent: string;
  targetRefs: string[];
  actionSummary: string;
  expectedOutcome: string;
  verification?: string;
  riskLevel: string;
  /** Safe to re-run without double-applying when true (D24). */
  retrySafe?: boolean;
  mustRead?: string[];
  affected?: string[];
}

export interface PlanPhase {
  id: string;
  name: string;
  purpose: string;
  dependencies: string[];
  successCriteria: string[];
  /** Soft G10 marker — execute stays getPhase-serial by default. */
  parallelizable?: boolean;
  parallelGroup?: string;
  steps: PlanStep[];
}

export interface PlanArtifact {
  schemaVersion: typeof PLANNING_SCHEMA_VERSION;
  objective: string;
  findings?: string[];
  proposedStructure?: string;
  rules?: string[];
  outputShape?: string;
  outOfScope?: string[];
  flowMermaid?: string;
  assumptions: string[];
  openQuestions: string[];
  contextReviewed: unknown[];
  constraints: string[];
  dimensions: {
    scope: string;
    risk: string;
    clarity: string;
    complexity: string;
    changeImpact: string[];
  };
  phases: PlanPhase[];
  risks: Array<{
    severity: string;
    summary: string;
    mitigation?: string;
  }>;
  alternatives: Array<{ summary: string; tradeoff?: string }>;
  verification: {
    checks: string[];
    manualQa: string[];
    commands: string[];
  };
  rollback?: string;
  approvalRequired: boolean;
  processHintsApplied: string[];
  discoveryReadiness?: {
    progressPct: number;
    status: string;
    gaps: string[];
  };
}

export interface PlanStrategyDecision {
  schemaVersion: 1;
  strategy: string;
  rationale: string;
  confidence?: number;
  skipDiscover: boolean;
  useBuildEvidence: boolean;
}

export interface TaskList {
  schemaVersion: 1;
  source: string;
  purpose?: string;
  title?: string;
  items: Array<{
    id: string;
    title: string;
    status: string;
    detail?: string;
    sourceRef?: string;
    write?: string[];
    mustRead?: string[];
    affected?: string[];
  }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

export function parsePlanArtifact(value: unknown): PlanArtifact | undefined {
  if (!isRecord(value)) return undefined;
  if (typeof value.objective !== 'string' || !value.objective.trim()) {
    return undefined;
  }
  if (!Array.isArray(value.phases) || value.phases.length === 0) {
    return undefined;
  }
  const dimensions = isRecord(value.dimensions) ? value.dimensions : {};
  const verification = isRecord(value.verification) ? value.verification : {};
  const phases: PlanPhase[] = [];
  for (const phaseRaw of value.phases) {
    if (!isRecord(phaseRaw)) continue;
    if (typeof phaseRaw.name !== 'string' || typeof phaseRaw.purpose !== 'string') {
      continue;
    }
    const steps: PlanStep[] = [];
    for (const stepRaw of Array.isArray(phaseRaw.steps) ? phaseRaw.steps : []) {
      if (!isRecord(stepRaw)) continue;
      if (
        typeof stepRaw.intent !== 'string' ||
        typeof stepRaw.actionSummary !== 'string'
      ) {
        continue;
      }
      steps.push({
        id: typeof stepRaw.id === 'string' ? stepRaw.id : `step-${steps.length + 1}`,
        intent: stepRaw.intent,
        targetRefs: asStringArray(stepRaw.targetRefs),
        actionSummary: stepRaw.actionSummary,
        expectedOutcome:
          typeof stepRaw.expectedOutcome === 'string'
            ? stepRaw.expectedOutcome
            : '',
        ...(typeof stepRaw.verification === 'string'
          ? { verification: stepRaw.verification }
          : {}),
        riskLevel:
          typeof stepRaw.riskLevel === 'string' ? stepRaw.riskLevel : 'low',
        ...(typeof stepRaw.retrySafe === 'boolean'
          ? { retrySafe: stepRaw.retrySafe }
          : {}),
        ...(Array.isArray(stepRaw.mustRead)
          ? { mustRead: asStringArray(stepRaw.mustRead) }
          : {}),
        ...(Array.isArray(stepRaw.affected)
          ? { affected: asStringArray(stepRaw.affected) }
          : {}),
      });
    }
    phases.push({
      id: typeof phaseRaw.id === 'string' ? phaseRaw.id : `phase-${phases.length + 1}`,
      name: phaseRaw.name,
      purpose: phaseRaw.purpose,
      dependencies: asStringArray(phaseRaw.dependencies),
      successCriteria: asStringArray(phaseRaw.successCriteria),
      ...(phaseRaw.parallelizable === true ? { parallelizable: true } : {}),
      ...(typeof phaseRaw.parallelGroup === 'string' &&
      phaseRaw.parallelGroup.trim()
        ? { parallelGroup: phaseRaw.parallelGroup.trim() }
        : {}),
      steps,
    });
  }
  if (phases.length === 0) return undefined;

  const findings = asStringArray(value.findings);
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: value.objective,
    ...(findings.length > 0 ? { findings } : {}),
    ...(typeof value.proposedStructure === 'string' &&
    value.proposedStructure.trim()
      ? { proposedStructure: value.proposedStructure.trim() }
      : {}),
    ...(Array.isArray(value.rules)
      ? { rules: asStringArray(value.rules) }
      : {}),
    ...(typeof value.outputShape === 'string' && value.outputShape.trim()
      ? { outputShape: value.outputShape.trim() }
      : {}),
    ...(Array.isArray(value.outOfScope)
      ? { outOfScope: asStringArray(value.outOfScope) }
      : {}),
    ...(typeof value.flowMermaid === 'string' && value.flowMermaid.trim()
      ? { flowMermaid: value.flowMermaid.trim() }
      : {}),
    assumptions: asStringArray(value.assumptions),
    openQuestions: asStringArray(value.openQuestions),
    contextReviewed: Array.isArray(value.contextReviewed)
      ? value.contextReviewed
      : [],
    constraints: asStringArray(value.constraints),
    dimensions: {
      scope: typeof dimensions.scope === 'string' ? dimensions.scope : 'unknown',
      risk: typeof dimensions.risk === 'string' ? dimensions.risk : 'unknown',
      clarity:
        typeof dimensions.clarity === 'string' ? dimensions.clarity : 'unknown',
      complexity:
        typeof dimensions.complexity === 'string'
          ? dimensions.complexity
          : 'unknown',
      changeImpact: asStringArray(dimensions.changeImpact),
    },
    phases,
    risks: Array.isArray(value.risks)
      ? value.risks.flatMap((risk) => {
          if (!isRecord(risk) || typeof risk.summary !== 'string') return [];
          return [
            {
              severity:
                typeof risk.severity === 'string' ? risk.severity : 'info',
              summary: risk.summary,
              ...(typeof risk.mitigation === 'string'
                ? { mitigation: risk.mitigation }
                : {}),
            },
          ];
        })
      : [],
    alternatives: Array.isArray(value.alternatives)
      ? value.alternatives.flatMap((alt) => {
          if (!isRecord(alt) || typeof alt.summary !== 'string') return [];
          return [
            {
              summary: alt.summary,
              ...(typeof alt.tradeoff === 'string'
                ? { tradeoff: alt.tradeoff }
                : {}),
            },
          ];
        })
      : [],
    verification: {
      checks: asStringArray(verification.checks),
      manualQa: asStringArray(verification.manualQa),
      commands: asStringArray(verification.commands),
    },
    ...(typeof value.rollback === 'string' ? { rollback: value.rollback } : {}),
    approvalRequired: value.approvalRequired === true,
    processHintsApplied: asStringArray(value.processHintsApplied),
    ...(() => {
      const readiness = parseDiscoveryReadiness(value.discoveryReadiness);
      return readiness ? { discoveryReadiness: readiness } : {};
    })(),
  };
}

function parseDiscoveryReadiness(
  value: unknown,
): PlanArtifact['discoveryReadiness'] | undefined {
  if (!isRecord(value)) return undefined;
  if (typeof value.progressPct !== 'number' || typeof value.status !== 'string') {
    return undefined;
  }
  return {
    progressPct: Math.max(0, Math.min(100, Math.round(value.progressPct))),
    status: value.status,
    gaps: asStringArray(value.gaps).slice(0, 8),
  };
}

export function parsePlanStrategy(
  value: unknown,
): PlanStrategyDecision | undefined {
  if (!isRecord(value)) return undefined;
  if (typeof value.strategy !== 'string' || typeof value.rationale !== 'string') {
    return undefined;
  }
  return {
    schemaVersion: 1,
    strategy: value.strategy,
    rationale: value.rationale,
    ...(typeof value.confidence === 'number'
      ? { confidence: value.confidence }
      : {}),
    skipDiscover: value.skipDiscover === true,
    useBuildEvidence: value.useBuildEvidence === true,
  };
}

export function parseTaskList(value: unknown): TaskList | undefined {
  if (!isRecord(value)) return undefined;
  if (!Array.isArray(value.items)) return undefined;
  const items: TaskList['items'] = [];
  for (const item of value.items) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || typeof item.title !== 'string') continue;
    items.push({
      id: item.id,
      title: item.title,
      status: typeof item.status === 'string' ? item.status : 'pending',
      ...(typeof item.detail === 'string' ? { detail: item.detail } : {}),
      ...(typeof item.sourceRef === 'string'
        ? { sourceRef: item.sourceRef }
        : {}),
      ...(Array.isArray(item.write) ? { write: asStringArray(item.write) } : {}),
      ...(Array.isArray(item.mustRead)
        ? { mustRead: asStringArray(item.mustRead) }
        : {}),
      ...(Array.isArray(item.affected)
        ? { affected: asStringArray(item.affected) }
        : {}),
    });
  }
  return {
    schemaVersion: 1,
    source: typeof value.source === 'string' ? value.source : 'agent',
    ...(typeof value.purpose === 'string' ? { purpose: value.purpose } : {}),
    ...(typeof value.title === 'string' ? { title: value.title } : {}),
    items,
  };
}

export interface RunNextAction {
  kind: 'continue_checklist' | 'next_campaign_scope' | string;
  prompt: string;
}

export interface RunPhaseProgress {
  id: string;
  name: string;
  status: 'pending' | 'active' | 'done' | 'paused' | 'blocked';
}

const RUN_PHASE_STATUSES = new Set(['pending', 'active', 'done', 'paused', 'blocked']);

function parseRunPhaseProgress(phase: unknown): RunPhaseProgress[] {
  if (!isRecord(phase)) return [];
  const { id, name, status } = phase;
  if (typeof id !== 'string' || typeof name !== 'string') return [];
  if (typeof status !== 'string' || !RUN_PHASE_STATUSES.has(status)) return [];
  return [{ id, name, status: status as RunPhaseProgress['status'] }];
}

export interface RunProgressSketch {
  planCompletedCount: number;
  planTotalCount: number;
  doneCount: number;
  pendingCount: number;
  nextTitle?: string;
  nextDetail?: string;
  openTitles?: string[];
  activePhaseId?: string;
  completedPhaseIds?: string[];
  phaseStatus?: 'running' | 'paused' | 'blocked' | 'done';
  phases?: RunPhaseProgress[];
}

/** Pull plan fields from an AgentRunResult-shaped object. */
export function extractPlanFromRunResult(result: unknown): {
  plan?: PlanArtifact;
  planStrategy?: PlanStrategyDecision;
  taskList?: TaskList;
  completedPlanStepIds?: string[];
  nextAction?: RunNextAction;
  progress?: RunProgressSketch;
} {
  if (!isRecord(result)) return {};
  const fromTop = parsePlanArtifact(result.plan);
  const suspension = isRecord(result.suspension) ? result.suspension : null;
  const fromSuspension = suspension
    ? parsePlanArtifact(suspension.plan)
    : undefined;
  const plan = fromTop ?? fromSuspension;
  const planStrategy = parsePlanStrategy(result.planStrategy);
  const taskList = parseTaskList(result.taskList);
  const completedPlanStepIds = Array.isArray(result.completedPlanStepIds)
    ? result.completedPlanStepIds.filter(
        (id): id is string => typeof id === 'string' && id.trim().length > 0,
      )
    : undefined;
  const nextActionRaw = isRecord(result.nextAction) ? result.nextAction : null;
  const nextAction =
    nextActionRaw &&
    typeof nextActionRaw.kind === 'string' &&
    typeof nextActionRaw.prompt === 'string' &&
    nextActionRaw.prompt.trim()
      ? {
          kind: nextActionRaw.kind,
          prompt: nextActionRaw.prompt.trim(),
        }
      : undefined;
  const progressRaw = isRecord(result.progress) ? result.progress : null;
  const phaseStatus: RunProgressSketch['phaseStatus'] =
    progressRaw?.phaseStatus === 'running' ||
    progressRaw?.phaseStatus === 'paused' ||
    progressRaw?.phaseStatus === 'blocked' ||
    progressRaw?.phaseStatus === 'done'
      ? progressRaw.phaseStatus
      : undefined;
  const progress =
    progressRaw &&
    typeof progressRaw.planCompletedCount === 'number' &&
    typeof progressRaw.planTotalCount === 'number' &&
    typeof progressRaw.doneCount === 'number' &&
    typeof progressRaw.pendingCount === 'number'
      ? {
          planCompletedCount: progressRaw.planCompletedCount,
          planTotalCount: progressRaw.planTotalCount,
          doneCount: progressRaw.doneCount,
          pendingCount: progressRaw.pendingCount,
          ...(typeof progressRaw.nextTitle === 'string'
            ? { nextTitle: progressRaw.nextTitle }
            : {}),
          ...(typeof progressRaw.nextDetail === 'string'
            ? { nextDetail: progressRaw.nextDetail }
            : {}),
          ...(Array.isArray(progressRaw.openTitles)
            ? {
                openTitles: progressRaw.openTitles.filter(
                  (t): t is string => typeof t === 'string',
                ),
              }
            : {}),
          ...(typeof progressRaw.activePhaseId === 'string'
            ? { activePhaseId: progressRaw.activePhaseId }
            : {}),
          ...(Array.isArray(progressRaw.completedPhaseIds)
            ? {
                completedPhaseIds: progressRaw.completedPhaseIds.filter(
                  (id): id is string => typeof id === 'string' && id.trim().length > 0,
                ),
              }
            : {}),
          ...(phaseStatus ? { phaseStatus } : {}),
          ...(Array.isArray(progressRaw.phases)
            ? {
                phases: progressRaw.phases.flatMap(parseRunPhaseProgress),
              }
            : {}),
        }
      : undefined;
  return {
    ...(plan ? { plan } : {}),
    ...(planStrategy ? { planStrategy } : {}),
    ...(taskList ? { taskList } : {}),
    ...(completedPlanStepIds?.length ? { completedPlanStepIds } : {}),
    ...(nextAction ? { nextAction } : {}),
    ...(progress ? { progress } : {}),
  };
}

/**
 * When the model returns plan markdown but no structured PlanArtifact,
 * build a minimal artifact so the desktop can show the follow strip and
 * offer Build (VS Code planFromAnswer parity).
 */
export function synthesizePlanArtifactFromAnswer(
  answer: string,
): PlanArtifact | undefined {
  const trimmed = answer.trim();
  if (!trimmed) return undefined;

  const looksLikePlan =
    /^#\s+/m.test(trimmed) ||
    /^Objective:\s*/im.test(trimmed) ||
    /^##\s+Plan\b/im.test(trimmed) ||
    /^Plan:\s*$/im.test(trimmed) ||
    /^\d+\.\s+\S/m.test(trimmed);
  if (!looksLikePlan) return undefined;

  const objectiveMatch =
    trimmed.match(/^#\s+(.+)$/m) ||
    trimmed.match(/^Objective:\s*(.+)$/im);
  const objective = (objectiveMatch?.[1] ?? 'Implementation plan')
    .trim()
    .slice(0, 200);

  const stepLines = trimmed
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^[-*]\s+\S/.test(line) || /^\d+([.)]|\.\d+\.)\s+\S/.test(line))
    .slice(0, 16);

  const steps: PlanStep[] =
    stepLines.length > 0
      ? stepLines.map((line, index) => {
          const title = line
            .replace(/^[-*]\s+/, '')
            .replace(/^\d+([.)]|\.\d+\.)\s+/, '')
            .slice(0, 200);
          return {
            id: `step-${index + 1}`,
            intent: title || `Step ${index + 1}`,
            targetRefs: [],
            actionSummary: title || `Step ${index + 1}`,
            expectedOutcome: '',
            riskLevel: 'low',
          };
        })
      : [
          {
            id: 'step-1',
            intent: 'See assistant reply for plan details',
            targetRefs: [],
            actionSummary: 'Follow the plan in the chat reply.',
            expectedOutcome: '',
            riskLevel: 'low',
          },
        ];

  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective,
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: 'unknown',
      risk: 'unknown',
      clarity: 'unknown',
      complexity: 'unknown',
      changeImpact: [],
    },
    phases: [
      {
        id: 'phase-1',
        name: 'Plan',
        purpose: 'Steps derived from the plan reply.',
        dependencies: [],
        successCriteria: [],
        steps,
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: [] },
    approvalRequired: true,
    processHintsApplied: ['desktop_synthesize_from_answer'],
  };
}

export {
  formatPlanAsMarkdown,
  promotePlainPlanText,
  resolvePlanDisplayText,
} from './formatPlanMarkdown.js';

export function agentAskContinuesPlan(
  message: string,
  plan?: { objective?: string } | null,
): boolean {
  const text = message.toLowerCase();
  if (
    /\b(implement the (approved|pending) plan|continue the|keep going|finish remaining|next phase|same files)\b/.test(
      text,
    )
  ) {
    return true;
  }
  const objective = plan?.objective?.trim().toLowerCase() ?? '';
  return objective.length >= 8 && text.includes(objective);
}

export function resolvePlanHandoff(options: {
  mode: 'ask' | 'plan' | 'agent';
  pendingPlan: unknown;
  message?: string;
}): PlanArtifact | undefined {
  // Agent Build: carry as approved execute plan.
  // Plan mode: carry as priorPlan so refine merges instead of replacing.
  if (options.mode !== 'agent' && options.mode !== 'plan') return undefined;
  const plan = parsePlanArtifact(options.pendingPlan);
  if (
    options.mode === 'agent' &&
    options.message !== undefined &&
    !agentAskContinuesPlan(options.message, plan)
  ) {
    return undefined;
  }
  return plan;
}

export function resolvePlanStrategyHandoff(options: {
  mode: 'ask' | 'plan' | 'agent';
  pendingPlanStrategy: unknown;
}): PlanStrategyDecision | undefined {
  if (options.mode !== 'agent' && options.mode !== 'plan') return undefined;
  return parsePlanStrategy(options.pendingPlanStrategy);
}
