import type {
  AgentEngineRestoreInput,
  AgentEngineRestoreResult,
  AgentEngineResumeInput,
  AgentEngineStartInput,
  AgentRunHandle,
  RestorePointSummary,
} from "../../contracts/host";
import type { V8EngineImplementation } from "./V8EngineConstants";
import { composeRuntime } from "./ComposeRuntime";
import type { RuntimePipeline } from "../../flow/Pipeline";
import { buildRuntimeHostDeps } from "./BuildRuntimeHostDeps";
import type { ComposeV8EngineOptions } from "./ComposeV8EngineOptions";
import {
  defaultV8EngineImplementation,
  isKnownV8EngineImplementation,
} from "./V8EnginePromotion";
import {
  wrapEngineWithRuntimeShell,
  type RuntimeShellEngineSurface,
} from "../bridge/WrapEngineWithRuntimeShell";
import { executeRestore } from "../../helpers/restore/ExecuteRestore";
import { InMemoryRunCheckpointStore } from "../checkpoint/InMemoryRunCheckpointStore";

/** Shared host surface for the runtime shell. */
export type MitiiAgentEngine = {
  start(input: AgentEngineStartInput): AgentRunHandle;
  resume(input: AgentEngineResumeInput): AgentRunHandle;
  restore(input: AgentEngineRestoreInput): Promise<AgentEngineRestoreResult>;
  listRestorePoints(runId: string): Promise<RestorePointSummary[]>;
};

export type ComposeAgentEngineOptions = ComposeV8EngineOptions & {
  /**
   * Which orchestrator to wire. When omitted, uses default (`v8`).
   * `legacy` is accepted for compatibility and always resolves to `v8`.
   */
  implementation?: V8EngineImplementation | "legacy";
  /** Absolute workspace root for runtime tool adapter (optional dual-run). */
  workspaceRoot?: string;
  /** Host workspace id for memory scope + latest repository-state lookup. */
  workspaceId?: string;
  /**
   * @deprecated Ignored — runtime shell is always the product `engine`.
   */
  preferRuntimeShell?: boolean;
};

export type ComposedAgentEngine = {
  implementation: V8EngineImplementation;
  /** Primary host surface — runtime shell (live events). */
  engine: MitiiAgentEngine;
  /**
   * Compatibility alias of `engine`. Restore, start, and resume share the
   * runtime surface.
   */
  eventBusEngine: MitiiAgentEngine;
  /** Runtime pump — always composed. */
  runtime: RuntimePipeline;
};

/**
 * Compose the runtime shell.
 * - `engine.start/resume` — runtime shell (live streaming)
 * - `engine.restore/listRestorePoints` — runtime restore owner
 * - `runtime.start/resume` — shell pump 1–11
 */
export function composeAgentEngine(
  options: ComposeAgentEngineOptions,
): ComposedAgentEngine {
  const implementation = parseV8EngineImplementation(options.implementation);
  const hostDeps = buildRuntimeHostDeps({
    skillsCatalog: options.skillsCatalog,
    memoryStore: options.memoryStore,
    memoryEmbedding: options.memoryEmbedding,
    repositoryContext: options.repositoryContext,
    repositoryState: options.repositoryState,
    verification: options.verification,
    workspaceId: options.workspaceId,
    workspaceRoot: options.workspaceRoot,
    operatingMap: options.operatingMap,
  });
  const checkpointStore =
    options.checkpointStore ?? new InMemoryRunCheckpointStore();
  const restoreTools = options.tools
    ? {
        getMutationCheckpoint: options.tools.getMutationCheckpoint?.bind(
          options.tools,
        ),
        restoreMutationSnapshot: options.tools.restoreMutationSnapshot?.bind(
          options.tools,
        ),
      }
    : undefined;
  const runtime = composeRuntime({
    runLlm: options.runLlm,
    toolRuntime: options.tools,
    workspaceRoot: options.workspaceRoot,
    toolDefinitions: options.toolDefinitions,
    restorePoints: {
      checkpointStore,
      tools: restoreTools,
      nextId: options.idGenerator
        ? (prefix) => options.idGenerator!.next(prefix)
        : undefined,
    },
    ...hostDeps,
    ...(options.skillsCatalog ? { skillsCatalog: options.skillsCatalog } : {}),
  });

  const restoreSurface: RuntimeShellEngineSurface = {
      start() {
        throw new Error("runtime shell owns start");
      },
      resume() {
        throw new Error("runtime shell owns resume");
      },
      restore: (input) =>
        executeRestore(
          { checkpointStore, tools: restoreTools },
          input,
        ),
      listRestorePoints: async (runId) =>
        checkpointStore.listRestorePoints
          ? checkpointStore.listRestorePoints(runId)
          : [],
    };
  const shell = wrapEngineWithRuntimeShell(
    restoreSurface,
    runtime,
  );

  const engine: MitiiAgentEngine = {
    start: (input) => shell.start(input),
    resume: (input) => shell.resume(input),
    restore: (input) => shell.restore(input),
    listRestorePoints: (runId) => shell.listRestorePoints(runId),
  };

  return {
    implementation,
    engine,
    eventBusEngine: engine,
    runtime,
  };
}

/** Normalize host/setting strings to a known implementation id. */
export function parseV8EngineImplementation(
  value: unknown,
): V8EngineImplementation {
  if (value === "legacy") {
    return "v8";
  }
  if (isKnownV8EngineImplementation(value)) {
    return value;
  }
  return defaultV8EngineImplementation();
}

export function isMitiiAgentEngine(
  value: unknown,
): value is MitiiAgentEngine {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as MitiiAgentEngine).start === "function" &&
    typeof (value as MitiiAgentEngine).resume === "function" &&
    typeof (value as MitiiAgentEngine).restore === "function"
  );
}

/**
 * @deprecated use composeAgentEngine().engine (runtime shell).
 */
export function composeReadOnlyAgentEngine(
  options: ComposeAgentEngineOptions,
): MitiiAgentEngine {
  return composeAgentEngine(options).engine;
}

export type ComposeReadOnlyAgentEngineOptions = ComposeAgentEngineOptions;
