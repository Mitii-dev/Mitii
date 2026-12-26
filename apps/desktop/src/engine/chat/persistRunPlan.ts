import { savePlanToWorkspace } from '@mitii/host';
import type { PlanArtifact } from '@mitii/sdk';

/** Save Plan-mode and agent internal plans under `.mitii/plans`. */
export function persistRunPlan(input: {
  mode: 'ask' | 'plan' | 'agent';
  route?: string;
  plan?: PlanArtifact;
  workspaceRoot?: string;
  threadId?: string;
  existingPlanMarkdownPath?: string;
}): string | undefined {
  if (!input.plan || !input.workspaceRoot) return undefined;
  const shouldSave =
    input.mode === 'plan' ||
    input.mode === 'agent' ||
    input.route === 'plan';
  if (!shouldSave) return undefined;
  const saved = savePlanToWorkspace({
    workspaceRoot: input.workspaceRoot,
    plan: input.plan,
    source: input.mode === 'plan' || input.route === 'plan' ? 'plan_mode' : 'agent',
    threadId: input.threadId,
    ...(typeof input.existingPlanMarkdownPath === 'string' &&
    input.existingPlanMarkdownPath.trim()
      ? {
          existingMarkdownRelativePath: input.existingPlanMarkdownPath.trim(),
        }
      : {}),
  });
  return saved.markdownRelativePath;
}
