import { createBuiltinToolRegistry } from "../actions/handlers";
import { ToolRuntimeError } from "../contracts";
import type {
  ToolCapabilityDescriptor,
  ToolInvocationInput,
  ToolResult,
  ToolRuntimePorts,
} from "../contracts";
import { fingerprintToolCall, MutationTransactionRegistry } from "../internal/mutation";
import type {
  CheckpointFileSnapshot,
  MutationCheckpoint,
} from "../internal/mutation";
import { restoreFileCopyCheckpoint } from "../internal/mutation";
import { boundToolOutput } from "../internal/output/boundToolOutput";
import { SessionBudget } from "../internal/SessionBudget";

export type { CheckpointFileSnapshot, MutationCheckpoint };
import type { ToolRegistry } from "../internal/ToolRegistry";
import type { ToolExecutionResult } from "../internal/ToolRegistry";
import {
  buildFinishedResult,
  mapExecutionError,
} from "./helpers/buildToolResult";
import { parseInvocation, preflightToolCall } from "./helpers";
import {
  observeAppliedMutation,
  type AppliedMutationObserver,
} from "./helpers/observeAppliedMutation";
import type {
  CallClock,
  ToolExecuteOptions,
  ToolRuntimePipelineOptions,
} from "./types";

export type { ToolExecuteOptions, ToolRuntimePipelineOptions } from "./types";
export type {
  AppliedMutation,
  AppliedMutationFile,
  AppliedMutationObserver,
} from "./helpers/observeAppliedMutation";

const AWAITING_INPUT_HINT =
  "The command stopped at an interactive prompt (stdin is closed). Retry with a non-interactive flag (--yes, --ci, --no-input), check --help for one, or pass the answers in the stdin field.";

/**
 * Re-exported so the module root barrel can expose it without reaching
 * into `internal/` directly (architecture boundary requires public
 * facade files, not internal paths, in `index.ts`).
 */
export { fingerprintToolCall };

export interface RollbackMutationInput {
  checkpointId: string;
}

/**
 * Tool Runtime facade.
 *
 * Flow:
 *   parse input
 *   → begin session budget
 *   → preflight (registry + grant + approval + args)
 *   → execute registered handler
 *   → bound+spill model-facing output
 *   → finish result / map error
 */
export class ToolRuntimePipeline {
  private readonly ports: ToolRuntimePorts;
  private readonly registry: ToolRegistry;
  private readonly transactions: MutationTransactionRegistry;
  private mutationObserver: AppliedMutationObserver | undefined;

  constructor(
    ports: ToolRuntimePorts,
    options: ToolRuntimePipelineOptions = {},
  ) {
    if (!ports.fileSystem || !ports.process) {
      throw new ToolRuntimeError(
        "misconfigured_ports",
        "ToolRuntimePipeline requires fileSystem and process ports.",
      );
    }
    this.ports = ports;
    this.registry = options.registry ?? createBuiltinToolRegistry();
    this.transactions = new MutationTransactionRegistry(undefined, {
      fuzzyMatchDefault: options.fuzzyMatchDefault === true,
    });
  }

  /** Observe before/after contents of applied file mutations (display only). */
  public setMutationObserver(observer: AppliedMutationObserver | undefined): void {
    this.mutationObserver = observer;
  }

  public createBudget(grant: ToolInvocationInput["grant"]): SessionBudget {
    return new SessionBudget(grant);
  }

  public listCapabilities(): ToolCapabilityDescriptor[] {
    return this.registry.listCapabilities();
  }

  /** True when a host SearchPort is injected (required for web_search). */
  public hasSearchPort(): boolean {
    return this.ports.search !== undefined;
  }

  /** True when a host ToolOutputSpillPort is injected. */
  public hasOutputSpillPort(): boolean {
    return this.ports.outputSpill !== undefined;
  }

  /** True when a host DiagnosticsPort is injected. */
  public hasDiagnosticsPort(): boolean {
    return this.ports.diagnostics !== undefined;
  }

  /** Host code-navigation capability when a CodeNavigationPort is injected. */
  public codeNavigationCapability():
    | {
        status: "available" | "degraded" | "unavailable";
        provider: "language_server" | "repo_graph" | "none";
        reason: string;
      }
    | undefined {
    const capability = this.ports.codeNavigation?.capability?.();
    if (!capability) {
      return undefined;
    }
    return {
      status: capability.status,
      provider: capability.provider,
      reason: capability.reason,
    };
  }

  public async execute(
    input: ToolInvocationInput,
    options: ToolExecuteOptions = {},
  ): Promise<ToolResult> {
    const clock: CallClock = {
      startedAt: new Date(),
      startedMs: Date.now(),
    };

    const parsed = parseInvocation(input);
    const budget = options.budget ?? new SessionBudget(parsed.grant);

    const preflight = await preflightToolCall({
      parsed,
      options,
      budget,
      registry: this.registry,
      clock,
    });
    if (!preflight.ok) {
      return preflight.result;
    }

    const { registered, maxOutputBytes, argumentsValue } = preflight;

    try {
      const executed = await registered.execute({
        arguments: argumentsValue,
        grant: parsed.grant,
        workspaceRoot: parsed.workspaceRoot,
        ports: this.ports,
        timeoutMs: registered.definition.timeoutMs,
        maxOutputBytes,
        maxContentChars: options.maxContentChars,
        signal: options.signal,
        onOutput: options.onOutput,
        transactions: this.transactions,
        dirtyPaths: options.dirtyPaths,
        alreadyMutatedPaths: options.alreadyMutatedPaths,
        registry: this.registry,
        softBlockMutatingCommands: options.softBlockMutatingCommands,
      });

      if (this.mutationObserver) {
        await observeAppliedMutation({
          observer: this.mutationObserver,
          callId: parsed.callId,
          toolName: parsed.toolName,
          output: executed.output,
          transactions: this.transactions,
          fileSystem: this.ports.fileSystem,
        });
      }

      const bounded = await boundToolOutput({
        output: executed.output,
        maxBytes: maxOutputBytes,
        callId: parsed.callId,
        toolName: parsed.toolName,
        spill: this.ports.outputSpill,
      });

      return buildFinishedResult({
        parsed,
        clock,
        budget,
        body: toResultBody({
          ...executed,
          output: bounded.output,
          truncated: executed.truncated || bounded.truncated,
          warnings: [
            ...(executed.warnings ?? []),
            ...bounded.warnings,
          ],
        }),
      });
    } catch (error) {
      return mapExecutionError({ error, parsed, clock });
    }
  }

  /**
   * Restore a prior mutation checkpoint. Only files in the checkpoint are
   * touched — user edits outside the transaction are preserved.
   */
  public async rollbackMutation(
    input: RollbackMutationInput,
  ): Promise<ToolResult> {
    const clock: CallClock = {
      startedAt: new Date(),
      startedMs: Date.now(),
    };
    const synthetic: ToolInvocationInput = {
      schemaVersion: 1,
      callId: `rollback_${input.checkpointId}`,
      toolName: "apply_patch",
      arguments: {},
      grant: {
        maximumWorkspaceEffect: "write",
        allowedTools: ["apply_patch"],
        allowedEffects: ["workspace_write"],
        pathScopes: ["."],
        approvalMode: "never",
        limits: {
          maxToolCalls: 1,
          maxWallTimeMs: 60_000,
          maxOutputBytes: 64_000,
        },
      },
      workspaceRoot: ".",
    };

    try {
      const restored = await this.transactions.rollback({
        checkpointId: input.checkpointId,
        fileSystem: this.ports.fileSystem,
      });
      return buildFinishedResult({
        parsed: synthetic,
        clock,
        budget: new SessionBudget(synthetic.grant),
        body: {
          status: "succeeded",
          truncated: false,
          redacted: false,
          output: {
            checkpointId: input.checkpointId,
            restoredFiles: restored,
          },
          warnings: [],
        },
      });
    } catch (error) {
      return mapExecutionError({ error, parsed: synthetic, clock });
    }
  }

  public commitMutation(checkpointId: string): void {
    this.transactions.commit(checkpointId);
  }

  /** In-memory mutation snapshot (undefined after commit or unknown id). */
  public getMutationCheckpoint(
    checkpointId: string,
  ): MutationCheckpoint | undefined {
    return this.transactions.get(checkpointId);
  }

  /**
   * Apply a durable RestorePoint mutation snapshot to the workspace.
   * Does not require the in-memory registry entry.
   */
  public async restoreMutationSnapshot(
    snapshot: MutationCheckpoint,
  ): Promise<string[]> {
    await restoreFileCopyCheckpoint({
      checkpoint: snapshot,
      fileSystem: this.ports.fileSystem,
    });
    return snapshot.files.map((file) => file.relativePath);
  }
}

function toResultBody(executed: ToolExecutionResult) {
  if (executed.awaitingInput) {
    return {
      status: "timed_out" as const,
      reasonCode: "awaiting_input" as const,
      truncated: executed.truncated,
      redacted: executed.redacted,
      output: executed.output,
      warnings: [AWAITING_INPUT_HINT, ...(executed.warnings ?? [])],
      argv: executed.argv,
      path: executed.path,
    };
  }

  if (executed.timedOut) {
    return {
      status: "timed_out" as const,
      reasonCode: "timeout" as const,
      truncated: executed.truncated,
      redacted: executed.redacted,
      output: executed.output,
      warnings: executed.warnings ?? [],
      argv: executed.argv,
      path: executed.path,
    };
  }

  if (executed.cancelled) {
    return {
      status: "cancelled" as const,
      reasonCode: "cancelled" as const,
      truncated: executed.truncated,
      redacted: executed.redacted,
      output: executed.output,
      warnings: executed.warnings ?? [],
      argv: executed.argv,
      path: executed.path,
    };
  }

  return {
    status: "succeeded" as const,
    reasonCode: executed.truncated ? ("output_truncated" as const) : undefined,
    truncated: executed.truncated,
    redacted: executed.redacted,
    output: executed.output,
    warnings: [
      ...(executed.truncated
        ? ["Tool output was truncated to grant/tool limits."]
        : []),
      ...(executed.warnings ?? []),
    ],
    argv: executed.argv,
    path: executed.path,
  };
}
