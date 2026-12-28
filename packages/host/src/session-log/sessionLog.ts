import { appendFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { AgentRunResult, RunEvent } from '@mitii/sdk';

import {
  formatMitiiLogStamp,
  MITII_LOG_STAMP_PREFIX,
} from './mitiiLogStamp.js';
import { compactEvent, compactText } from './compactSessionEvent.js';
import {
  sessionRunIdentitySchema,
  type SessionRunIdentity,
} from './runIdentity.js';

function identityFields(
  identity: SessionRunIdentity | undefined,
): Partial<SessionRunIdentity> {
  if (!identity) return {};
  const parsed = sessionRunIdentitySchema.safeParse(identity);
  if (parsed.success) return parsed.data;
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(identity)) {
    const field = sessionRunIdentitySchema.safeParse({ [key]: value });
    if (field.success) kept[key] = value;
  }
  return kept as Partial<SessionRunIdentity>;
}

/**
 * Prefer explicit logsDir, then MITII_LOGS_PATH, else `<workspace>/.mitii/logs`.
 */
export function resolveMitiiSessionLogsDir(
  workspaceRoot: string,
  logsDir?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const explicit = logsDir?.trim();
  if (explicit) return resolve(explicit);
  const fromEnv = env.MITII_LOGS_PATH?.trim();
  if (fromEnv) return resolve(fromEnv);
  return join(resolve(workspaceRoot), '.mitii', 'logs');
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function safeLogId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96) || 'session';
}

function findExistingLogFile(dir: string, id: string): string | undefined {
  const suffix = `-${id}.jsonl`;
  try {
    const names = readdirSync(dir)
      .filter(
        (name) =>
          MITII_LOG_STAMP_PREFIX.test(name) &&
          name.endsWith(suffix) &&
          !name.endsWith('-model-io.jsonl'),
      )
      .sort();
    const existing = names[0];
    return existing ? join(dir, existing) : undefined;
  } catch {
    return undefined;
  }
}

function writeLine(file: string, entry: unknown): void {
  appendFileSync(file, `${JSON.stringify(entry)}\n`, 'utf8');
}

const SESSION_LOG_SIZE_POLICY = {
  charsPerTokenEstimate: 4,
  terminalPreviewOutputWindowRatio: 0.25,
  runEndAnswerContextWindowRatio: 1,
  /** Legacy floors when the host omits model context settings. */
  fallbackTerminalAnswerPreviewChars: 1_200,
  fallbackRunEndAnswerMaxChars: 4_000,
} as const;

export interface SessionLogTextLimits {
  terminalAnswerPreviewChars?: number;
  runEndAnswerMaxChars?: number;
}

export function resolveSessionLogTextLimits(settings: {
  contextWindowTokens?: number;
  maximumOutputTokens?: number;
}): SessionLogTextLimits {
  const contextWindowTokens = normalizePositiveNumber(
    settings.contextWindowTokens,
  );
  if (!contextWindowTokens) {
    return {
      terminalAnswerPreviewChars:
        SESSION_LOG_SIZE_POLICY.fallbackTerminalAnswerPreviewChars,
      runEndAnswerMaxChars:
        SESSION_LOG_SIZE_POLICY.fallbackRunEndAnswerMaxChars,
    };
  }

  const maximumOutputTokens =
    normalizePositiveNumber(settings.maximumOutputTokens) ??
    contextWindowTokens;
  const effectiveOutputTokens = Math.min(
    maximumOutputTokens,
    contextWindowTokens,
  );

  return {
    terminalAnswerPreviewChars: tokensToChars(
      effectiveOutputTokens,
      SESSION_LOG_SIZE_POLICY.terminalPreviewOutputWindowRatio,
    ),
    runEndAnswerMaxChars: tokensToChars(
      contextWindowTokens,
      SESSION_LOG_SIZE_POLICY.runEndAnswerContextWindowRatio,
    ),
  };
}

function normalizePositiveNumber(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return Math.floor(value);
}

function tokensToChars(tokens: number, ratio: number): number {
  return Math.max(
    1,
    Math.floor(tokens * ratio * SESSION_LOG_SIZE_POLICY.charsPerTokenEstimate),
  );
}

export interface SessionLogAppend {
  kind: 'run';
  at: string;
  prompt: string;
  mode?: string;
  /** Prior user/assistant turns forwarded into the engine for this run. */
  conversationCount?: number;
  result: AgentRunResult;
  events: RunEvent[];
}

export interface SessionLogOpenOptions {
  at: string;
  prompt: string;
  mode?: string;
  conversationCount?: number;
  sessionId?: string;
  runId: string;
  requestId?: string;
  contextWindowTokens?: number;
  maximumOutputTokens?: number;
  /** Override log directory (CLI / hosts may pass MITII_LOGS_PATH resolution). */
  logsDir?: string;
  /** Model and engine build for `run_start`; invalid values are dropped. */
  identity?: SessionRunIdentity;
}

/**
 * Live append-only JSONL writer under `.mitii/logs/`.
 * Call {@link SessionLogWriter.appendEvent} during the run and
 * {@link SessionLogWriter.finish} once when the run terminates.
 */
export interface SessionLogWriter {
  readonly path: string;
  appendEvent(event: RunEvent): void;
  finish(result: AgentRunResult): void;
}

function shouldPersistEvent(event: RunEvent): boolean {
  // Skip per-token text/reasoning previews that duplicate the final answer
  // and make logs unreadable; keep tool-call deltas and structured events.
  // Live command output is a display stream; the result is logged on completion.
  if (event.type === 'tool_output') return false;
  return !(event.type === 'model_delta' && event.kind !== 'tool_call');
}

/**
 * Open a session log immediately so the file exists and grows while the run
 * is in progress (not only after terminal).
 */
export function openSessionLog(
  workspaceRoot: string | undefined,
  options: SessionLogOpenOptions,
): SessionLogWriter | undefined {
  if (!workspaceRoot) return undefined;

  const textLimits = resolveSessionLogTextLimits(options);
  const dir = resolveMitiiSessionLogsDir(workspaceRoot, options.logsDir);
  mkdirSync(dir, { recursive: true });
  const sessionId = safeLogId(options.sessionId ?? options.runId);
  const file =
    findExistingLogFile(dir, sessionId) ??
    join(dir, `${formatMitiiLogStamp()}-${sessionId}.jsonl`);

  writeLine(file, {
    kind: 'run_start',
    at: options.at,
    sessionId,
    prompt: options.prompt,
    mode: options.mode,
    conversationCount: options.conversationCount ?? 0,
    runId: options.runId,
    ...(options.requestId ? { requestId: options.requestId } : {}),
    ...identityFields(options.identity),
  });

  let finished = false;

  return {
    path: file,
    appendEvent(event: RunEvent): void {
      if (finished || !shouldPersistEvent(event)) return;
      writeLine(file, compactEvent(event, textLimits));
    },
    finish(result: AgentRunResult): void {
      if (finished) return;
      finished = true;
      const answer = compactText(
        result.answer,
        textLimits.runEndAnswerMaxChars,
      );
      writeLine(file, {
        kind: 'run_end',
        at: new Date().toISOString(),
        runId: result.runId,
        ...(result.requestId ? { requestId: result.requestId } : {}),
        status: result.status,
        route: result.route,
        usage: result.usage,
        durationMs: result.durationMs,
        planningDepth: result.planningDepth,
        plateId: result.plateId,
        planGate: result.planGate,
        taskBand: result.taskBand,
        taskSizeSource: result.taskSizeSource,
        promotionHistory: result.promotionHistory,
        outcomeClass: result.outcomeClass,
        answerChars: answer.chars,
        answerTruncated: answer.truncated,
        ...(answer.text ? { answer: answer.text } : {}),
        error: result.error,
        reasonCodes: result.reasonCodes,
      });
    },
  };
}

/**
 * Batch helper for tests / one-shot callers.
 * Prefer {@link openSessionLog} during live runs so events stream to disk.
 */
export function appendSessionLog(
  workspaceRoot: string | undefined,
  entry: SessionLogAppend,
  options: {
    sessionId?: string;
    contextWindowTokens?: number;
    maximumOutputTokens?: number;
  } = {},
): string | undefined {
  const writer = openSessionLog(workspaceRoot, {
    at: entry.at,
    prompt: entry.prompt,
    mode: entry.mode,
    conversationCount: entry.conversationCount,
    sessionId: options.sessionId,
    runId: entry.result.runId,
    requestId: entry.result.requestId,
    contextWindowTokens: options.contextWindowTokens,
    maximumOutputTokens: options.maximumOutputTokens,
  });
  if (!writer) return undefined;

  for (const event of entry.events) {
    writer.appendEvent(event);
  }
  writer.finish(entry.result);
  return writer.path;
}

/** Write a one-shot session export JSON under `.mitii/logs/`. */
export function writeSessionExport(
  workspaceRoot: string | undefined,
  fallbackDir: string,
  payload: unknown,
  logsDir?: string,
): string {
  const dir = workspaceRoot
    ? resolveMitiiSessionLogsDir(workspaceRoot, logsDir)
    : fallbackDir;
  mkdirSync(dir, { recursive: true });
  const outPath = join(dir, `session-export-${stamp()}.json`);
  writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return outPath;
}

/** Newest session log or export under `.mitii/logs/`, if any. */
export function findLatestSessionLog(
  workspaceRoot: string | undefined,
  logsDir?: string,
): string | undefined {
  if (!workspaceRoot) return undefined;
  const dir = resolveMitiiSessionLogsDir(workspaceRoot, logsDir);
  try {
    const names = readdirSync(dir)
      .filter(
        (name) =>
          (name.endsWith('.jsonl') && !name.endsWith('-model-io.jsonl')) ||
          (name.startsWith('session-export-') && name.endsWith('.json')),
      )
      .sort();
    const last = names[names.length - 1];
    return last ? join(dir, last) : undefined;
  } catch {
    return undefined;
  }
}
