import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import type {
  LlmPort,
  ModelCapabilities,
  ModelEvent,
  ModelRequest,
} from '@mitii/v8';
import {
  NodeProcessAdapter,
  NodeWorkspaceFileSystemAdapter,
  ToolRuntimePipeline,
} from '@mitii/sdk';

import { createMitiiClient } from '@mitii/sdk';

const CAPABILITIES: ModelCapabilities = {
  modelId: 'test/restore',
  supportsStreaming: true,
  supportsTools: true,
  supportsParallelToolCalls: false,
  supportsVision: false,
  supportsStructuredOutput: true,
  supportsReasoning: false,
  supportsPromptCaching: false,
  supportsEmbeddings: false,
  contextWindowTokens: 32_768,
  maximumOutputTokens: 2_000,
};

class UnderstandingLlmPort implements LlmPort {
  readonly id = 'sdk-restore-understanding';
  readonly capabilities = CAPABILITIES;

  async *complete(_request: ModelRequest): AsyncIterable<ModelEvent> {
    yield {
      type: 'content_delta',
      content: JSON.stringify({
        interactionIntent: 'action',
        primaryTaskIntent: 'modify',
        secondaryTaskIntents: [],
        confidence: 0.96,
        alternatives: [],
        needsClarification: false,
        reason: 'Localized file edit.',
      }),
    };
    yield { type: 'completed', finishReason: 'stop' };
  }
}

class PatchThenAnswerLlmPort implements LlmPort {
  readonly id = 'sdk-restore-run';
  readonly capabilities = CAPABILITIES;
  private calls = 0;
  readonly seen: string[] = [];

  async *complete(request: ModelRequest): AsyncIterable<ModelEvent> {
    this.calls += 1;
    this.seen.push(
      `tools=${(request.tools ?? []).map((tool) => tool.name).join('|')} msgs=${request.messages.length}`,
    );
    const offersPatch = (request.tools ?? []).some((tool) => tool.name === 'apply_patch');
    if (offersPatch && !this.seen.slice(0, -1).some((entry) => entry.includes('apply_patch'))) {
      yield {
        type: 'tool_call_delta',
        toolCalls: [
          {
            index: 0,
            id: 'call_patch_1',
            name: 'apply_patch',
            arguments: JSON.stringify({
              patches: [
                {
                  path: 'src/a.ts',
                  oldText: 'const x = 1;\n',
                  newText: 'const x = 2;\n',
                },
              ],
            }),
          },
        ],
      };
      yield { type: 'completed', finishReason: 'tool_calls' };
      return;
    }
    yield { type: 'content_delta', content: 'Updated src/a.ts.' };
    yield { type: 'completed', finishReason: 'stop' };
  }
}

describe('SDK restore points', () => {
  it('records a restore point after a runtime mutation and restores through the client', async () => {
    const root = await mkdtemp(join(tmpdir(), 'mitii-restore-'));
    try {
      await mkdir(join(root, 'src'), { recursive: true });
      await writeFile(join(root, 'src/a.ts'), 'const x = 1;\n', 'utf8');

      const runLlm = new PatchThenAnswerLlmPort();
      const client = createMitiiClient({
        understandingLlm: new UnderstandingLlmPort(),
        runLlm,
        tools: new ToolRuntimePipeline({
          fileSystem: new NodeWorkspaceFileSystemAdapter(),
          process: new NodeProcessAdapter(),
        }),
        workspaceRoot: root,
        workspaceId: 'ws_restore',
        defaultMode: 'agent',
      });

      const run = client.start({
        prompt: 'Change const x = 1 to const x = 2 in src/a.ts',
        mode: 'agent',
        approvalMode: 'never',
        planApproval: 'never',
        workspaceRoot: root,
      });
      const result = await run.result;
      const patched = await readFile(join(root, 'src/a.ts'), 'utf8');

      const points = await client.listRestorePoints(result.runId);
      expect(
        points.length,
        `expected restore points; status=${result.status} route=${result.route} file=${JSON.stringify(patched)} answer=${JSON.stringify(result.answer)} reasons=${result.reasonCodes.join(',')} calls=${runLlm.seen.join(' || ')}`,
      ).toBeGreaterThan(0);

      await writeFile(join(root, 'src/a.ts'), 'const x = 9;\n', 'utf8');
      const restored = await client.restore({
        schemaVersion: 1,
        runId: result.runId,
        restorePointId: points[0]!.restorePointId,
        workspaceRoot: root,
      });
      expect(restored.restorePointId).toBe(points[0]!.restorePointId);
      expect(await readFile(join(root, 'src/a.ts'), 'utf8')).toBe('const x = 1;\n');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
