import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import { DEFAULT_PHASE_ALLOCATION } from "../campaign/PhaseAllocation";

const MAX_PORT_TURNS_DEFAULT = 4;
/** Agent execute needs room to finish each plan phase, including checks. */
export const MAX_PORT_TURNS_EXECUTE = 48;
const MAX_PORT_TURNS_RESEARCH = 10;

/** One execute run should cover every remaining plan phase allocation. */
export function resolvePlanCampaignTurns(input: {
  baseTurns: number;
  phaseCount: number;
}): number {
  const phases = Math.max(1, Math.floor(input.phaseCount));
  return Math.max(
    input.baseTurns,
    phases * DEFAULT_PHASE_ALLOCATION.maxLoopIterations,
  );
}

/** Host thoroughness (low/medium/high → quick/auto/deep) scales the turn budget. */
export function resolveMaxPortTurns(
  decision: { route?: string } | undefined,
  grant: GrantSurface,
  explorationDepth?: "auto" | "quick" | "deep",
): number {
  const route = decision?.route;
  const research =
    route === "repository_answer" ||
    route === "diagnose" ||
    grant.maximumWorkspaceEffect === "read";
  if (research) {
    return explorationDepth === "quick"
      ? 6
      : explorationDepth === "deep"
        ? MAX_PORT_TURNS_RESEARCH
        : 8;
  }
  if (route === "execute" || grant.maximumWorkspaceEffect === "write") {
    if (explorationDepth === "quick") return 16;
    if (explorationDepth === "deep") return 64;
    return MAX_PORT_TURNS_EXECUTE;
  }
  return MAX_PORT_TURNS_DEFAULT;
}
