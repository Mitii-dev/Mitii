import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { EchoLlmPort } from "../../../modules/model-gateway";
import type {
  LlmPort,
  ModelCapabilities,
  ModelEvent,
  ModelRequest,
} from "../../../modules/model-gateway";
import { NodeProcessAdapter } from "../../../tool-runtime";
import { NodeWorkspaceFileSystemAdapter } from "../../../tool-runtime";
import { ToolRuntimePipeline } from "../../../tool-runtime";
import {
  composeAgentEngine,
  parseV8EngineImplementation,
} from "../../adapters/compose/ComposeAgentEngine";
import { composeV8Engine } from "../../adapters/compose/ComposeV8Engine";
import { AgentEngineError } from "../../contracts/host";
import { InMemoryRunCheckpointStore } from "../../adapters/checkpoint/InMemoryRunCheckpointStore";
import { V8_ENGINE_PROMOTION } from "../../adapters/compose/V8EnginePromotion";

const CAPABILITIES: ModelCapabilities = {
  modelId: "test/compose-golden",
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
  readonly id = "compose-golden-understanding";
  readonly capabilities = CAPABILITIES;

  constructor(private readonly response: Record<string, unknown>) {}

  async *complete(_request: ModelRequest): AsyncIterable<ModelEvent> {
    yield { type: "content_delta", content: JSON.stringify(this.response) };
    yield { type: "completed", finishReason: "stop" };
  }
}

class PatchThenAnswerLlmPort implements LlmPort {
  readonly id = "compose-golden-run";
  readonly capabilities = CAPABILITIES;
  private patched = false;

  async *complete(request: ModelRequest): AsyncIterable<ModelEvent> {
    const offersPatch = (request.tools ?? []).some(
      (tool) => tool.name === "apply_patch",
    );
    if (offersPatch && !this.patched) {
      this.patched = true;
      yield {
        type: "tool_call_delta",
        toolCalls: [
          {
            index: 0,
            id: "call_patch_1",
            name: "apply_patch",
            arguments: JSON.stringify({
              patches: [
                {
                  path: "src/a.ts",
                  oldText: "const x = 1;\n",
                  newText: "const x = 2;\n",
                },
              ],
            }),
          },
        ],
      };
      yield { type: "completed", finishReason: "tool_calls" };
      return;
    }
    yield { type: "content_delta", content: "Updated src/a.ts." };
    yield { type: "completed", finishReason: "stop" };
  }
}

describe("runtime compose goldens", () => {
  it("defaults to v8 and treats legacy as an alias", () => {
    expect(V8_ENGINE_PROMOTION.defaultImplementation).toBe("v8");
    expect(parseV8EngineImplementation("legacy")).toBe("v8");
    const llm = new EchoLlmPort();
    const composed = composeAgentEngine({
      understandingLlm: llm,
      runLlm: llm,
      implementation: "legacy",
    });
    expect(composed.implementation).toBe("v8");
    expect(composed.engine).toBe(composed.eventBusEngine);
    expect(typeof composed.engine.restore).toBe("function");
    expect(typeof composed.engine.listRestorePoints).toBe("function");
  });

  it("completes an ask route through composeAgentEngine", async () => {
    const engine = composeAgentEngine({
      understandingLlm: new UnderstandingLlmPort({
        interactionIntent: "question",
        primaryTaskIntent: "question",
        secondaryTaskIntents: [],
        confidence: 0.94,
        alternatives: [],
        needsClarification: false,
        reason: "Ask golden.",
      }),
      runLlm: new EchoLlmPort(),
    }).engine;

    const result = await engine.start({
      schemaVersion: 1,
      request: {
        sessionId: "sess_ask",
        mode: "ask",
        userMessage: "What is recursion in computer science?",
        workspace: { workspaceId: "ws_ask" },
      },
    }).result;

    expect(result.status).toBe("completed");
    expect(result.answer).toContain("Echo:");
    expect(result.usage.toolCalls).toBe(0);
  });

  it("lands apply_patch on a mutation execute and writes a restore point", async () => {
    const root = await mkdtemp(join(tmpdir(), "mitii-golden-"));
    try {
      await mkdir(join(root, "src"), { recursive: true });
      await writeFile(join(root, "src/a.ts"), "const x = 1;\n", "utf8");
      const checkpointStore = new InMemoryRunCheckpointStore();
      const engine = composeAgentEngine({
        understandingLlm: new UnderstandingLlmPort({
          interactionIntent: "action",
          primaryTaskIntent: "modify",
          secondaryTaskIntents: [],
          confidence: 0.96,
          alternatives: [],
          needsClarification: false,
          reason: "Localized file edit.",
        }),
        runLlm: new PatchThenAnswerLlmPort(),
        tools: new ToolRuntimePipeline({
          fileSystem: new NodeWorkspaceFileSystemAdapter(),
          process: new NodeProcessAdapter(),
        }),
        checkpointStore,
        workspaceRoot: root,
        workspaceId: "ws_golden",
      }).engine;

      const result = await engine.start({
        schemaVersion: 1,
        workspaceRoot: root,
        request: {
          sessionId: "sess_mut",
          mode: "agent",
          userMessage: "Change const x = 1 to const x = 2 in src/a.ts",
          workspace: { workspaceId: "ws_golden" },
          approvalMode: "never",
          planApproval: "never",
        },
      }).result;

      expect(result.status).toBe("completed");
      expect(await readFile(join(root, "src/a.ts"), "utf8")).toBe(
        "const x = 2;\n",
      );
      const points = await engine.listRestorePoints(result.runId);
      expect(points.length).toBeGreaterThan(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("rejects restore when the restore point is missing", async () => {
    const llm = new EchoLlmPort();
    const engine = composeV8Engine({
      understandingLlm: llm,
      runLlm: llm,
      checkpointStore: new InMemoryRunCheckpointStore(),
    });
    await expect(
      engine.restore({
        schemaVersion: 1,
        runId: "run_missing",
        restorePointId: "rp_missing",
        workspaceRoot: "/workspace",
      }),
    ).rejects.toBeInstanceOf(AgentEngineError);
  });

  it("composeV8Engine returns the runtime host surface", () => {
    const llm = new EchoLlmPort();
    const engine = composeV8Engine({
      understandingLlm: llm,
      runLlm: llm,
    });
    expect(typeof engine.start).toBe("function");
    expect(typeof engine.resume).toBe("function");
    expect(typeof engine.restore).toBe("function");
  });
});
