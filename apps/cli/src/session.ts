import {
  AGENT_ENGINE_SCHEMA_VERSION,
  type AgentRunResult,
  type MitiiClient,
  type MitiiResumeInput,
  type MitiiStartInput,
  type MitiiRun,
  type RunEvent,
} from '@mitii/sdk';
import { writeSync } from 'node:fs';
import * as readline from 'node:readline';

import {
  observeRunToolEvent,
  openSessionLog,
  type MemoryCaptureContext,
  type SessionLogWriter,
  type SessionRunIdentity,
} from '@mitii/host';

import { formatTaskList } from './runReport.js';
import {
  formatClarificationPrompt,
  resolveClarificationCliAnswer,
} from './clarificationPrompt.js';

/** Keep --json payloads parseable; nested tool dumps can otherwise balloon. */
export const CLI_JSON_MAX_STRING_CHARS = 8_000;
/** Cap event count so --json stays under typical OS pipe buffers (~64KiB). */
export const CLI_JSON_MAX_EVENTS = 120;

/**
 * Compact JSON for CLI --json output. Long strings are truncated so consumers
 * (benchmark adapter, scripts) always receive valid, bounded JSON.
 */
export function serializeCliJson(value: unknown): string {
  const compacted = compactCliJsonPayload(value);
  return JSON.stringify(compacted, (_key, current) => {
    if (
      typeof current === 'string' &&
      current.length > CLI_JSON_MAX_STRING_CHARS
    ) {
      return `${current.slice(0, CLI_JSON_MAX_STRING_CHARS)}…[truncated ${current.length} chars]`;
    }
    return current;
  });
}

function compactCliJsonPayload(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return value;
  }
  const record = value as Record<string, unknown>;
  const events = record.events;
  if (!Array.isArray(events) || events.length <= CLI_JSON_MAX_EVENTS) {
    return value;
  }
  return {
    ...record,
    events: events.slice(-CLI_JSON_MAX_EVENTS),
    eventsOmitted: events.length - CLI_JSON_MAX_EVENTS,
  };
}

export interface SessionIo {
  writeStdout: (chunk: string) => void;
  writeStderr: (chunk: string) => void;
  /**
   * Prompt the user on a TTY. Tests may inject a stub.
   * Return empty string to treat as cancel/deny.
   */
  prompt: (question: string) => Promise<string>;
  /**
   * Register a SIGINT (or equivalent) handler; return unsubscribe.
   * Default wires `process.on('SIGINT')`.
   */
  onInterrupt?: (handler: () => void) => () => void;
}

export interface DriveRunSessionLogOptions {
  workspaceRoot: string;
  /** Prefer resolveMitiiCliPaths(cwd).logsDir so MITII_LOGS_PATH is honored. */
  logsDir?: string;
  /** Stable across interactive turns; defaults to start.sessionId / runId. */
  sessionId?: string;
  contextWindowTokens?: number;
  maximumOutputTokens?: number;
  /** Model and engine build written on `run_start`. */
  identity?: SessionRunIdentity;
}

export interface DriveRunOptions {
  client: MitiiClient;
  start: MitiiStartInput;
  json?: boolean;
  /**
   * Emit each RunEvent as one NDJSON line, then a final result line.
   * Skips human preview (and the bulk `--json` end dump).
   */
  streamJson?: boolean;
  /** Non-interactive clarification answer. */
  autoClarify?: string;
  /** Non-interactive approval decision. */
  autoApproval?: 'approved' | 'denied';
  /**
   * Non-interactive continue_required decision. When unset, `--approve`
   * (`autoApproval: approved`) also auto-continues stall walls.
   */
  autoContinue?: 'continue' | 'stop';
  io: SessionIo;
  /** Optional host capture after mutating / failed tools. */
  memoryCapture?: MemoryCaptureContext;
  /**
   * Desktop/VS Code–parity live JSONL under `.mitii/logs/`.
   * Omit or pass undefined to skip file logging (tests / machine-only pipes).
   */
  sessionLog?: DriveRunSessionLogOptions;
}

export interface DriveRunOutcome {
  exitCode: number;
  result: AgentRunResult;
  events: RunEvent[];
  /** Path of the live session JSONL when sessionLog was enabled. */
  sessionLogPath?: string;
}

export function createDefaultSessionIo(): SessionIo {
  return {
    // writeSync avoids truncated --json when process.exit races a full pipe
    // buffer (commonly 64KiB on macOS/Linux).
    writeStdout: (chunk) => {
      writeSync(1, chunk);
    },
    writeStderr: (chunk) => {
      writeSync(2, chunk);
    },
    prompt: promptLine,
    onInterrupt: (handler) => {
      const wrapped = () => handler();
      process.on('SIGINT', wrapped);
      process.on('SIGTERM', wrapped);
      return () => {
        process.off('SIGINT', wrapped);
        process.off('SIGTERM', wrapped);
      };
    },
  };
}

function promptLine(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stderr,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/**
 * Build SDK resume input from a suspended run result.
 * Returns null when the suspension cannot be resumed from host UX.
 */
export function buildResumeInput(
  result: AgentRunResult,
  decision:
    | { kind: 'clarification'; answer: string }
    | { kind: 'approval'; decision: 'approved' | 'denied' }
    | { kind: 'plan'; decision: 'approved' | 'rejected' }
    | { kind: 'continue'; decision: 'continue' | 'stop'; guidance?: string },
): MitiiResumeInput | null {
  if (result.status !== 'suspended' || !result.suspension) {
    return null;
  }

  if (
    decision.kind === 'clarification' &&
    result.suspension.kind === 'clarification_required'
  ) {
    const answer = decision.answer.trim();
    if (!answer) return null;
    return {
      schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
      runId: result.runId,
      clarificationAnswer: answer,
    };
  }

  if (
    decision.kind === 'approval' &&
    result.suspension.kind === 'approval_required' &&
    result.suspension.approval
  ) {
    return {
      schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
      runId: result.runId,
      approval: {
        approvalId: result.suspension.approval.approvalId,
        decision: decision.decision,
      },
    };
  }

  if (
    decision.kind === 'plan' &&
    result.suspension.kind === 'plan_approval_required'
  ) {
    return {
      schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
      runId: result.runId,
      planDecision: { decision: decision.decision },
    };
  }

  if (
    decision.kind === 'continue' &&
    result.suspension.kind === 'continue_required'
  ) {
    return {
      schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
      runId: result.runId,
      continueDecision: {
        decision: decision.decision,
        ...(decision.guidance ? { guidance: decision.guidance } : {}),
      },
    };
  }

  return null;
}

function streamEvents(
  run: MitiiRun,
  io: SessionIo,
  options: { json: boolean; streamJson: boolean },
  events: RunEvent[],
  memoryCapture?: MemoryCaptureContext,
  userPrompt?: string,
  sessionLog?: SessionLogWriter,
): Promise<void> {
  return (async () => {
    for await (const event of run.events) {
      events.push(event);
      sessionLog?.appendEvent(event);
      if (memoryCapture) {
        await observeRunToolEvent({
          event,
          capture: memoryCapture,
          userPrompt,
        });
      }
      if (options.streamJson) {
        io.writeStdout(`${JSON.stringify({ type: 'event', event })}\n`);
        continue;
      }
      if (options.json) continue;
      if (
        event.type === 'model_delta' &&
        typeof event.preview === 'string' &&
        event.preview.length > 0
      ) {
        io.writeStdout(event.preview);
      } else if (event.type === 'tool_started') {
        io.writeStderr(`[mitii] tool ${event.toolName}…\n`);
      } else if (event.type === 'task_list_updated') {
        for (const line of formatTaskList(event.taskList, 'agent', {
          ...(event.activePhaseId ? { activePhaseId: event.activePhaseId } : {}),
          ...(event.completedPhaseIds
            ? { completedPhaseIds: event.completedPhaseIds }
            : {}),
          ...(event.phaseStatus ? { phaseStatus: event.phaseStatus } : {}),
          ...(event.phases ? { phases: event.phases } : {}),
        })) {
          io.writeStderr(`${line}\n`);
        }
      } else if (event.type === 'suspended') {
        io.writeStderr(
          `[mitii] suspended (${event.kind}): ${event.rationale}\n`,
        );
      }
    }
  })();
}

async function resolveSuspension(
  result: AgentRunResult,
  options: DriveRunOptions,
): Promise<MitiiResumeInput | 'stop' | 'cancel'> {
  const suspension = result.suspension;
  if (!suspension) return 'stop';

  if (suspension.kind === 'clarification_required') {
    const promptText = formatClarificationPrompt(suspension);
    const unattended =
      options.start.origin === 'automation' || options.start.origin === 'api';
    if (!options.autoClarify && unattended) {
      options.io.writeStderr(
        `[mitii] unattended run stopped: clarification required (${
          suspension.clarificationPrompt ?? suspension.rationale ?? 'clarification'
        })\n`,
      );
      return 'stop';
    }
    const rawAnswer =
      options.autoClarify ?? (await options.io.prompt(promptText));
    if (!rawAnswer.trim()) {
      options.io.writeStderr('[mitii] clarification cancelled\n');
      return 'cancel';
    }
    const answer = resolveClarificationCliAnswer(rawAnswer, suspension);
    const resume = buildResumeInput(result, {
      kind: 'clarification',
      answer,
    });
    return resume ?? 'stop';
  }

  if (suspension.kind === 'approval_required') {
    const detail = suspension.approval
      ? `${suspension.approval.toolName} (${suspension.approval.callId})`
      : suspension.rationale;
    const decision =
      options.autoApproval ??
      (await (async () => {
        const raw = await options.io.prompt(
          `Approve ${detail}? [y/N] `,
        );
        const normalized = raw.trim().toLowerCase();
        if (normalized === 'y' || normalized === 'yes') return 'approved';
        return 'denied';
      })());
    const resume = buildResumeInput(result, {
      kind: 'approval',
      decision,
    });
    return resume ?? 'stop';
  }

  if (suspension.kind === 'plan_approval_required') {
    const decision =
      options.autoApproval === 'approved'
        ? 'approved'
        : options.autoApproval === 'denied'
          ? 'rejected'
          : await (async () => {
              const raw = await options.io.prompt(
                `Approve plan before execute? [y/N] `,
              );
              const normalized = raw.trim().toLowerCase();
              if (normalized === 'y' || normalized === 'yes') return 'approved';
              return 'rejected';
            })();
    const resume = buildResumeInput(result, {
      kind: 'plan',
      decision,
    });
    return resume ?? 'stop';
  }

  if (suspension.kind === 'continue_required') {
    const auto =
      options.autoContinue ??
      (options.autoApproval === 'approved'
        ? 'continue'
        : options.autoApproval === 'denied'
          ? 'stop'
          : undefined);
    const decision =
      auto ??
      (await (async () => {
        const raw = await options.io.prompt(
          `Continue after stall? [Y/n] `,
        );
        const normalized = raw.trim().toLowerCase();
        if (normalized === 'n' || normalized === 'no') return 'stop' as const;
        return 'continue' as const;
      })());
    if (decision === 'stop') {
      const resume = buildResumeInput(result, {
        kind: 'continue',
        decision: 'stop',
      });
      return resume ?? 'stop';
    }
    const resume = buildResumeInput(result, {
      kind: 'continue',
      decision: 'continue',
    });
    return resume ?? 'stop';
  }

  return 'stop';
}

function exitCodeFor(
  result: AgentRunResult,
  options: {
    declinedSuspension?: boolean;
    origin?: string;
  },
): number {
  if (options.declinedSuspension) {
    return 1;
  }
  if (result.status === 'completed') {
    return 0;
  }
  if (result.status === 'suspended') {
    // Unattended origins that still need clarification are a policy/input gap.
    const unattended =
      options.origin === 'automation' || options.origin === 'api';
    if (
      unattended &&
      result.suspension?.kind === 'clarification_required'
    ) {
      return 4;
    }
    // JSON non-interactive suspend is a successful checkpoint for scripting.
    return 0;
  }
  if (result.status === 'cancelled') {
    return 130;
  }
  return 1;
}

/**
 * `--approve` means nobody will review mutations or plans, so the start must
 * say so up front. Otherwise the engine suspends for plan approval and the
 * auto-resume pays startup again. Explicit host values always win.
 */
export function withAutoApprovalPolicy<T extends {
  approvalMode?: string;
  planApproval?: string;
}>(start: T, autoApproval: 'approved' | 'denied' | undefined): T {
  if (autoApproval !== 'approved') return start;
  return {
    ...start,
    approvalMode: start.approvalMode ?? 'never',
    planApproval: start.planApproval ?? 'never',
  };
}

/**
 * Drive a start → (optional resume)* loop with streaming and cancel.
 */
export async function driveRun(
  options: DriveRunOptions,
): Promise<DriveRunOutcome> {
  const json = options.json === true;
  const streamJson = options.streamJson === true;
  const machineReadable = json || streamJson;
  const events: RunEvent[] = [];
  const startInput = withAutoApprovalPolicy(options.start, options.autoApproval);
  let run = options.client.start(startInput);
  let result: AgentRunResult | undefined;
  let declinedSuspension = false;

  const logOpts = options.sessionLog;
  const sessionLog = logOpts
    ? openSessionLog(logOpts.workspaceRoot, {
        at: new Date().toISOString(),
        prompt: options.start.prompt,
        mode: options.start.mode,
        conversationCount: options.start.conversation?.length ?? 0,
        sessionId: logOpts.sessionId ?? options.start.sessionId,
        runId: run.runId,
        logsDir: logOpts.logsDir,
        contextWindowTokens: logOpts.contextWindowTokens,
        maximumOutputTokens: logOpts.maximumOutputTokens,
        ...(logOpts.identity ? { identity: logOpts.identity } : {}),
      })
    : undefined;
  if (sessionLog?.path && !machineReadable) {
    options.io.writeStderr(`[mitii] log=${sessionLog.path}\n`);
  }

  try {
    for (;;) {
      const unsubscribe = options.io.onInterrupt
        ? options.io.onInterrupt(() => {
            options.io.writeStderr('\n[mitii] cancelling…\n');
            run.cancel('user_interrupted');
          })
        : () => undefined;

      try {
        await streamEvents(
          run,
          options.io,
          { json, streamJson },
          events,
          options.memoryCapture,
          options.start.prompt,
          sessionLog,
        );
        result = await run.result;
      } finally {
        unsubscribe();
      }

      if (result.status !== 'suspended') {
        break;
      }

      const suspensionKind = result.suspension?.kind;
      const canAutoResolve =
        (suspensionKind === 'clarification_required' &&
          Boolean(options.autoClarify)) ||
        (suspensionKind === 'approval_required' &&
          Boolean(options.autoApproval)) ||
        (suspensionKind === 'plan_approval_required' &&
          Boolean(options.autoApproval)) ||
        (suspensionKind === 'continue_required' &&
          (Boolean(options.autoContinue) ||
            options.autoApproval === 'approved' ||
            options.autoApproval === 'denied'));

      // Non-interactive JSON / stream-json: only auto-resume the suspension kind
      // that has a matching flag. `--approve` must not open an interactive
      // clarification prompt (benchmarks spawn with stdin ignored).
      if (machineReadable && !canAutoResolve) {
        break;
      }

      const next = await resolveSuspension(result, options);
      if (next === 'cancel' || next === 'stop') {
        declinedSuspension = next === 'cancel';
        break;
      }

      if (!machineReadable) {
        options.io.writeStderr('[mitii] resuming…\n');
      }
      run = options.client.resume(next);
    }
  } finally {
    if (sessionLog && result) {
      sessionLog.finish(result);
    }
  }

  if (!result) {
    throw new Error('mitii: driveRun finished without a result');
  }

  if (streamJson) {
    options.io.writeStdout(
      `${JSON.stringify({ type: 'result', result })}\n`,
    );
  } else if (json) {
    options.io.writeStdout(`${serializeCliJson({ result, events })}\n`);
  } else {
    if (result.answer && !events.some((e) => e.type === 'model_delta')) {
      options.io.writeStdout(`${result.answer}\n`);
    } else if (result.answer) {
      options.io.writeStdout('\n');
    }
    options.io.writeStderr(
      `[mitii] status=${result.status} route=${result.route ?? 'n/a'}\n`,
    );
  }

  return {
    exitCode: exitCodeFor(result, {
      declinedSuspension,
      origin: options.start.origin,
    }),
    result,
    events,
    ...(sessionLog?.path ? { sessionLogPath: sessionLog.path } : {}),
  };
}
