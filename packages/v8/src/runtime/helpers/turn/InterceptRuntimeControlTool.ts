import type { ToolInvocationRecord } from "../tool-journal";
import { recordPhaseOutcome } from "../campaign/RecordPhaseOutcome";
import { isPhaseOutcomeToolName } from "../../tools/PhaseOutcomeTool";
import { isReviseTaskSizeToolName } from "../../tools/ReviseTaskSizeTool";
import { acceptReviseTaskSize } from "../reliability/AcceptReviseTaskSize";
import type { TaskSizeState } from "../reliability/RunReliability";
import type { RuntimeToolCall } from "../../ports/RuntimeModelPort";

export function interceptRuntimeControlTool(input: {
  call: RuntimeToolCall;
  store: {
    getSlice: <T>(key: string) => T | undefined;
    setSlice: (key: string, value: unknown) => void;
  };
  journal: ToolInvocationRecord[];
  writeCapable: boolean;
  workspaceRoot?: string;
}):
  | { handled: false }
  | {
      handled: true;
      ok: boolean;
      reasonCode: string;
      content: string;
      reasonCodes: string[];
    } {
  if (isPhaseOutcomeToolName(input.call.toolId)) {
    const outcome = recordPhaseOutcome({
      store: input.store,
      args: input.call.args,
    });
    return {
      handled: true,
      ok: outcome.ok,
      reasonCode: outcome.reasonCode,
      content: outcome.content,
      reasonCodes: outcome.reasonCodes,
    };
  }
  if (!isReviseTaskSizeToolName(input.call.toolId)) {
    return { handled: false };
  }
  const knownPaths = collectKnownPaths(input.store);
  const accepted = acceptReviseTaskSize({
    claim: (input.call.args ?? {}) as Record<string, unknown>,
    taskSize: input.store.getSlice<TaskSizeState>("taskSize"),
    knownPaths,
    workspaceRoot: input.workspaceRoot,
    writeCapable: input.writeCapable,
  });
  if (accepted.ok && accepted.requested) {
    input.store.setSlice("promotionRequest", {
      band: accepted.requested.band,
      source: "agent",
      reason: accepted.requested.reason,
    });
  }
  return {
    handled: true,
    ok: accepted.ok,
    reasonCode: accepted.reasonCode,
    content: accepted.content,
    reasonCodes: [accepted.reasonCode],
  };
}

function collectKnownPaths(store: {
  getSlice: <T>(key: string) => T | undefined;
}): string[] {
  const brief = store.getSlice<{ filesRead?: Array<{ path: string }> }>(
    "discoveryBrief",
  );
  return [
    ...(brief?.filesRead?.map((file) => file.path) ?? []),
    ...(store.getSlice<string[]>("changedFiles") ?? []),
    ...(store.getSlice<string[]>("mutatedPaths") ?? []),
  ];
}
