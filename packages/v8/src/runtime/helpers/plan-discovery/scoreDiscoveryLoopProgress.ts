import type { LlmPort } from "../../../modules/model-gateway";
import type { DiscoveryObservation } from "../../../modules/planning";
import type { RuntimeEventSink } from "../events/RuntimeEventChannel";
import { pushRuntimeModelStreamEvent } from "../events/PushRuntimeModelEvents";
import {
  formatDiscoveryProgressPreview,
  type DiscoveryProgressAssessment,
} from "./AssessDiscoveryProgress";
import type { DiscoveryLlmProgress } from "./DiscoveryDigPolicy";
import { countDigLoopReads } from "./PlanDiscoveryQuality";
import type { DiscoveryProgressAssessor } from "./RunDiscoveryModelLoop";

export async function scoreDiscoveryLoopProgress(params: {
  assess: DiscoveryProgressAssessor;
  llm: LlmPort;
  objective: string;
  observation: DiscoveryObservation;
  eventSink?: RuntimeEventSink;
  runId?: string;
  reasonCodes: string[];
}): Promise<{ progress?: DiscoveryLlmProgress; gaps: string[] }> {
  const assessment = await params.assess({
    llm: params.llm,
    objective: params.objective,
    filesRead: params.observation.filesRead ?? [],
    searchHits: params.observation.searchHits ?? [],
    notes: params.observation.notes,
  });
  params.reasonCodes.push(...assessment.reasonCodes);
  params.reasonCodes.push(`discovery_progress_${assessment.progressPct}`);
  if (assessment.scored === false) {
    return { gaps: [] };
  }
  emitDiscoveryLoopProgress(params.eventSink, params.runId, assessment);
  return {
    progress: {
      progressPct: assessment.progressPct,
      readyToDraft: assessment.readyToDraft,
    },
    gaps: assessment.gaps,
  };
}

export function emitDiscoveryLoopProgress(
  sink: RuntimeEventSink | undefined,
  runId: string | undefined,
  assessment: DiscoveryProgressAssessment,
): void {
  pushRuntimeModelStreamEvent(sink, {
    runId: runId ?? "discovery",
    event: {
      type: "reasoning_delta",
      reasoning: formatDiscoveryProgressPreview(assessment),
    },
  });
}

export function snapshotDiscoveryEvidence(
  observation: DiscoveryObservation,
  searches: number,
): { productiveReads: number; searches: number } {
  return {
    productiveReads: countDigLoopReads(observation.filesRead ?? []),
    searches,
  };
}

export function discoveryEvidenceGrew(
  before: { productiveReads: number; searches: number },
  after: { productiveReads: number; searches: number },
): boolean {
  return (
    after.productiveReads > before.productiveReads ||
    after.searches > before.searches
  );
}

/**
 * Stable identity of the coverage the scorer judges: files read and search
 * hits. Listing notes do not change coverage, so they are not part of it.
 */
export function discoveryEvidenceKey(observation: DiscoveryObservation): string {
  const files = (observation.filesRead ?? [])
    .map((file) => `${file.path}${file.truncated ? "~" : ""}`)
    .join("|");
  const hits = (observation.searchHits ?? []).map((hit) => hit.path).join("|");
  return `${files}#${hits}`;
}
