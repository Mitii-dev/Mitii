/** After a dropped stream, continue the same run instead of re-approving Build. */

export function resumeBodyAfterStreamDrop(
  body: Record<string, unknown>,
  streamStarted: boolean,
): Record<string, unknown> {
  if (!streamStarted) return body;
  const runId = typeof body.runId === 'string' ? body.runId.trim() : '';
  if (!runId) return body;
  return {
    runId,
    continueDecision: { decision: 'continue' },
    ...(typeof body.sessionId === 'string' ? { sessionId: body.sessionId } : {}),
    ...(typeof body.approvalPreset === 'string'
      ? { approvalPreset: body.approvalPreset }
      : {}),
    ...(typeof body.mode === 'string' ? { mode: body.mode } : {}),
    ...(body.dbAccess !== undefined ? { dbAccess: body.dbAccess } : {}),
  };
}
