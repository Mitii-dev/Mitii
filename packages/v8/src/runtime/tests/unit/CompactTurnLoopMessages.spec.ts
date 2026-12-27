import { describe, expect, it } from "vitest";

import {
  WINDOW_BUDGET_SCHEMA_VERSION,
  deriveWindowPolicy,
} from "../../../modules/window-budget";
import { compactTurnLoopMessages } from "../../helpers/compaction/CompactTurnLoopMessages";
import { dispatchStartMetaCommand } from "../../helpers/session-control/DispatchStartMetaCommand";
import { InMemoryRuntimeSessionStore } from "../../helpers/checkpoint/InMemoryRuntimeSessionStore";
import { dialogueContinuityStoreKey } from "../../helpers/continuity/DialogueContinuityKey";
import type { RuntimeModelMessage } from "../../ports/RuntimeModelPort";
import { composeRuntime } from "../../adapters/compose/ComposeRuntime";

function manyTurns(count: number): RuntimeModelMessage[] {
  const messages: RuntimeModelMessage[] = [
    { role: "system", content: "You are Mitii." },
  ];
  for (let i = 0; i < count; i += 1) {
    messages.push({
      role: "user",
      content: `User turn ${i} with enough text to matter for token estimates. `.repeat(
        20,
      ),
    });
    messages.push({
      role: "assistant",
      content: `Assistant reply ${i} with tool-ish detail. `.repeat(20),
      toolCalls: [
        {
          callId: `call_${i}`,
          toolId: "read_file",
          args: { path: `src/file_${i}.ts`, note: "x".repeat(800) },
        },
      ],
    });
    messages.push({
      role: "tool",
      toolCallId: `call_${i}`,
      content: `file contents ${i} `.repeat(200),
    });
  }
  return messages;
}

describe("compactTurnLoopMessages", () => {
  it("reinjects the selected memory slice when the loop compacts", () => {
    const windowPolicy = deriveWindowPolicy({
      schemaVersion: WINDOW_BUDGET_SCHEMA_VERSION,
      contextWindowTokens: 8_000,
      mode: "agent",
    });
    const result = compactTurnLoopMessages({
      messages: manyTurns(12),
      windowPolicy,
      memoryFacts: [
        { id: "map", content: "[procedural] logs live in .mitii/logs" },
      ],
    });
    expect(result.compacted).toBe(true);
    expect(
      result.messages.some((message) =>
        message.content.includes("logs live in .mitii/logs"),
      ),
    ).toBe(true);
  });
});

describe("compactTurnLoopMessages provenance", () => {
  it("reports pressure and the stages that changed history", () => {
    const windowPolicy = deriveWindowPolicy({
      schemaVersion: WINDOW_BUDGET_SCHEMA_VERSION,
      contextWindowTokens: 8_000,
      mode: "agent",
    });
    const result = compactTurnLoopMessages({ messages: manyTurns(12), windowPolicy });
    expect(result.compacted).toBe(true);
    expect(["auto", "hard"]).toContain(result.pressure);
    expect(result.stagesApplied.length).toBeGreaterThan(0);
  });

  it("reports no stages when there is no compaction policy", () => {
    const result = compactTurnLoopMessages({ messages: manyTurns(2) });
    expect(result).toMatchObject({ compacted: false, stagesApplied: [] });
    expect(result.pressure).toBeUndefined();
  });
});

describe("dispatchStartMetaCommand", () => {
  it("reuses the session memory slice when /compact runs", async () => {
    const store = new InMemoryRuntimeSessionStore();
    store.save({
      runId: dialogueContinuityStoreKey("sess-1"),
      message: "build the plan",
      mode: "agent",
      updatedAtMs: Date.now(),
      selectedMemoryFacts: [
        { id: "map", content: "[procedural] logs live in .mitii/logs" },
      ],
    });
    const conversation = manyTurns(12).map((message) => ({
      role: message.role,
      content: message.content,
    }));
    const result = await dispatchStartMetaCommand({
      start: {
        message: "/compact",
        sessionId: "sess-1",
        conversation,
      },
      runId: "compact-1",
      deps: { sessionStore: store },
    });
    expect(result?.reasonCodes).toContain("session_control_compacted");
    expect(
      result?.sessionControl?.compactedConversation?.some((message) =>
        message.content.includes("logs live in .mitii/logs"),
      ),
    ).toBe(true);
  });

  it("short-circuits /compact before the agent path", async () => {
    const runtime = composeRuntime();
    const handle = await runtime.start({
      start: {
        message: "/compact",
        runId: "compact-2",
        conversation: manyTurns(8).map((message) => ({
          role: message.role,
          content: message.content,
        })),
      },
      mode: "agent",
      runId: "compact-2",
    });
    expect(handle.reasonCodes).toContain("session_control_compacted");
    expect(handle.sessionControl?.command).toBe("compact");
  });
});
