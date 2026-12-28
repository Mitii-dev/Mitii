/** Prompt / resume request handlers (transport glue over MitiiClient). */

import {
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import {
  mapUiModeToAgentMode,
} from '@mitii/host';
import {
  AGENT_ENGINE_SCHEMA_VERSION,
  type MitiiClient,
  type MitiiResumeInput,
} from '@mitii/sdk';
import {
  createPromptId,
  parseDesktopPromptBody,
  parseDesktopResumeBody,
} from '../../shared/protocol.js';
import {
  sendJson,
  writeNdjson,
} from '../http/httpUtils.js';
import { appendRunLog, resolveLogsDir } from '../../shared/project-logs.js';
import {
  beginLiveRun,
  cancelLiveRun,
  finishLiveRun,
  followLiveRun,
  hasLiveRun,
  isActiveLiveRun,
} from './liveRunHub.js';
import {
  buildStartInput,
  attachContextEnvironment,
  resolveApprovalPreset,
} from './startInput.js';
import {
  streamRun,
  type StreamRunHooks,
} from './streamRun.js';
import { appliedEditsFor } from './appliedEdits.js';

export async function handlePrompt(
  client: MitiiClient,
  workspaceRoot: string,
  body: unknown,
  res: ServerResponse,
  req: IncomingMessage,
  hooks: StreamRunHooks = {},
): Promise<void> {
  const parsed = parseDesktopPromptBody(body);
  if ('error' in parsed) {
    sendJson(res, 400, { op: 'error', error: parsed.error });
    return;
  }
  const id = createPromptId(parsed.id);
  if (isActiveLiveRun(id)) {
    await handleAttach({ id, after: 0 }, res, req);
    return;
  }
  beginLiveRun(id);
  const record =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  try {
    const startInput = await attachContextEnvironment(
      await buildStartInput(record, parsed, workspaceRoot),
      workspaceRoot,
    );
    // Log / NDJSON mode must match V8 start (Database+readwrite → agent), not
    // mapUiModeToAgentMode which always maps UI "database" → ask.
    const streamMode = startInput.mode ?? mapUiModeToAgentMode(parsed.mode ?? 'ask');
    const existingPlanMarkdownPath =
      typeof record.existingPlanMarkdownPath === 'string'
        ? record.existingPlanMarkdownPath.trim()
        : '';
    await streamRun(id, streamMode, () => client.start(startInput), res, {
      model: startInput.model,
      baseUrl: process.env.MITII_BASE_URL,
      workspaceRoot,
      prompt: parsed.prompt,
      sessionId: parsed.sessionId ?? id,
      conversationCount: startInput.conversation?.length ?? 0,
      appliedEdits: appliedEditsFor(client),
      ...(existingPlanMarkdownPath
        ? { existingPlanMarkdownPath }
        : {}),
      ...hooks,
    }, req);
  } catch (error) {
    finishLiveRun(id);
    throw error;
  }
}

export async function handleResume(
  client: MitiiClient,
  workspaceRoot: string,
  body: unknown,
  res: ServerResponse,
  req: IncomingMessage,
  hooks: StreamRunHooks = {},
): Promise<void> {
  const parsedBody = parseDesktopResumeBody(body);
  if (!parsedBody.ok) {
    sendJson(res, 400, { op: 'error', error: parsedBody.error });
    return;
  }
  const record = parsedBody.value;
  const id = createPromptId(record.id);
  if (isActiveLiveRun(id)) {
    await handleAttach({ id, after: 0 }, res, req);
    return;
  }
  const mode = record.mode ?? 'ask';
  const sessionId = record.sessionId ?? id;

  const resume: MitiiResumeInput = {
    schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
    runId: record.runId,
  };
  if (record.approval) resume.approval = record.approval;
  if (record.clarificationAnswer) {
    resume.clarificationAnswer = record.clarificationAnswer;
  }
  if (record.planDecision) {
    resume.planDecision = {
      decision: record.planDecision.decision,
      ...(typeof record.planDecision.clearContextOnBuild === 'boolean'
        ? { clearContextOnBuild: record.planDecision.clearContextOnBuild }
        : {}),
      ...(typeof record.planDecision.livingPlanReviseEnabled === 'boolean'
        ? { livingPlanReviseEnabled: record.planDecision.livingPlanReviseEnabled }
        : {}),
    };
  }
  if (record.grantExpansion) resume.grantExpansion = record.grantExpansion;
  if (record.continueDecision) {
    resume.continueDecision = {
      decision: record.continueDecision.decision,
      ...(record.continueDecision.guidance
        ? { guidance: record.continueDecision.guidance }
        : {}),
    };
  }
  if (typeof record.savedPlanPath === 'string' && record.savedPlanPath.trim()) {
    resume.savedPlanPath = record.savedPlanPath.trim();
  }
  if (typeof record.approvalPreset === 'string') {
    resume.approvalMode = resolveApprovalPreset(record.approvalPreset)
      .approvalMode;
  }

  const hasDecision = Boolean(
    resume.approval ||
      resume.clarificationAnswer ||
      resume.planDecision ||
      resume.grantExpansion ||
      resume.continueDecision,
  );
  if (!hasDecision) {
    sendJson(res, 400, { op: 'error', error: 'resume_decision_required' });
    return;
  }

  beginLiveRun(id);
  await streamRun(id, mode, () => client.resume(resume), res, {
    workspaceRoot,
    sessionId,
    prompt: record.prompt ?? '(resume)',
    appliedEdits: appliedEditsFor(client),
    model: process.env.MITII_MODEL,
    baseUrl: process.env.MITII_BASE_URL,
    ...hooks,
  }, req);
}

export async function handleAttach(
  body: unknown,
  res: ServerResponse,
  req: IncomingMessage,
): Promise<void> {
  const record =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const id = typeof record.id === 'string' ? record.id.trim() : '';
  const after =
    typeof record.after === 'number' && Number.isFinite(record.after)
      ? Math.max(0, Math.floor(record.after))
      : 0;
  if (!id || !hasLiveRun(id)) {
    sendJson(res, 404, { op: 'error', error: 'run_not_found' });
    return;
  }

  appendRunLog(resolveLogsDir(), `run_attach id=${id} after=${after}`);

  res.writeHead(200, {
    'content-type': 'application/x-ndjson; charset=utf-8',
    'cache-control': 'no-store',
    'transfer-encoding': 'chunked',
  });
  const onClientGone = () => {
    if (!res.writableEnded) res.end();
  };
  req.once('aborted', onClientGone);
  res.once('close', onClientGone);
  try {
    for await (const line of followLiveRun(id, after)) {
      writeNdjson(res, line);
      if (res.writableEnded || res.destroyed) break;
    }
  } finally {
    req.off('aborted', onClientGone);
    res.off('close', onClientGone);
    if (!res.writableEnded) res.end();
  }
}

export function handleCancel(body: unknown): {
  ok: boolean;
  error?: string;
} {
  const record =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const id = typeof record.id === 'string' ? record.id.trim() : '';
  if (!id) return { ok: false, error: 'id_required' };
  return { ok: cancelLiveRun(id) };
}
