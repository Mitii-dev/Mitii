/** Map decision route/grantProfile → summary maximumWorkspaceEffect. */

export function resolveFinishGrantEffect(decision: {
  grantProfile?: string;
  route?: string;
}): "read" | "write" | "none" | undefined {
  if (decision.grantProfile === "agent_execute") return "write";
  if (
    decision.grantProfile === "research" ||
    decision.grantProfile === "readonly"
  ) {
    return "read";
  }
  if (decision.route === "execute") return "write";
  if (
    decision.route === "diagnose" ||
    decision.route === "repository_answer" ||
    decision.route === "answer"
  ) {
    return "read";
  }
  return undefined;
}
