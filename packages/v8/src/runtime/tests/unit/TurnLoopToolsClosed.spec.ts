import { describe, expect, it } from "vitest";

import type { TaskList } from "../../../modules/task-list";
import { composeRuntime } from "../../adapters/compose/ComposeRuntime";
import { executeViaCallback } from "../../adapters/tools/ExecuteViaCallback";
import {
  dropToolCallsWhenClosed,
  TURN_LOOP_TOOLS_CLOSED_REASON,
} from "../../helpers/turn/DropToolCallsWhenClosed";
import { offerTurnLoopTools } from "../../helpers/turn/OfferTurnLoopTools";

function list(...statuses: Array<TaskList["items"][number]["status"]>): TaskList {
  return {
    schemaVersion: 1,
    source: "plan",
    purpose: "execution",
    items: statuses.map((status, index) => ({
      id: `p${index + 1}`,
      title: `Phase ${index + 1}`,
      status,
      settleOn: "writes",
      write: [`src/f${index + 1}.ts`],
    })),
  } as TaskList;
}

const ASSESS = JSON.stringify({
  schemaVersion: 1,
  primaryTaskIntent: "feature",
  interactionIntent: "act",
  difficulty: "simple",
  taskBand: "small",
  risk: "low",
  scope: "single_location",
  planningHint: "none",
  clarityConfidence: "high",
  askUserSuggested: false,
  reasonCodes: ["scripted_assess"],
});

describe("offerTurnLoopTools after the campaign settles", () => {
  const packedTools = ["read_file", "apply_patch", "run_command"];

  it("offers no tools when every row is done", () => {
    expect(offerTurnLoopTools({ packedTools, writeCapable: true, taskList: list("done", "done") })).toEqual([]);
  });

  it("treats environment-limited rows as settled", () => {
    const taskList = list("done", "blocked");
    taskList.items[1] = { ...taskList.items[1]!, blockedBy: "environment" };
    expect(offerTurnLoopTools({ packedTools, writeCapable: true, taskList })).toEqual([]);
  });

  it("keeps tools while a row is active, pending or blocked on the user", () => {
    for (const taskList of [list("done", "active"), list("done", "pending"), list("done", "blocked")]) {
      expect(offerTurnLoopTools({ packedTools, writeCapable: true, taskList })).toEqual(
        expect.arrayContaining(packedTools),
      );
    }
    expect(offerTurnLoopTools({ packedTools, writeCapable: true, taskList: list("done", "active") })).toContain(
      "record_phase_outcome",
    );
  });

  it("keeps tools when there is no task list or it is empty", () => {
    expect(offerTurnLoopTools({ packedTools, writeCapable: true })).toEqual(packedTools);
    expect(offerTurnLoopTools({ packedTools, writeCapable: true, taskList: list() })).toEqual(packedTools);
  });
});

describe("dropToolCallsWhenClosed", () => {
  it("drops calls with the reason code once every row is settled", () => {
    const reasonCodes: string[] = [];
    const calls = [{ toolId: "run_command" }];
    expect(dropToolCallsWhenClosed({ taskList: list("done"), toolCalls: calls, reasonCodes })).toEqual([]);
    expect(reasonCodes).toEqual([TURN_LOOP_TOOLS_CLOSED_REASON]);
  });

  it("keeps calls while work is open, and adds nothing when there are no calls", () => {
    const reasonCodes: string[] = [];
    const calls = [{ toolId: "run_command" }];
    expect(dropToolCallsWhenClosed({ taskList: list("active"), toolCalls: calls, reasonCodes })).toBe(calls);
    expect(dropToolCallsWhenClosed({ taskList: list("done"), toolCalls: [], reasonCodes })).toEqual([]);
    expect(reasonCodes).toEqual([]);
  });
});

describe("turn loop ends once the campaign settles", () => {
  it("regression: a model that keeps re-running npm test after its only row settles stops within 2 model calls", async () => {
    let settled = false;
    let callsAfterSettle = 0;
    const toolsAfterSettle: string[][] = [];
    const executed: string[] = [];
    const runtime = composeRuntime({
      model: {
        async complete(request) {
          if (request.tools.length === 0 && request.messages.length <= 2) {
            return { text: ASSESS, toolCalls: [], reasonCodes: ["scripted_assess"] };
          }
          if (!settled) {
            settled = true;
            return {
              text: "",
              toolCalls: [
                {
                  callId: "p1",
                  toolId: "apply_patch",
                  args: { patches: [{ path: "src/cli.js", oldText: "a", newText: "b" }] },
                },
              ],
              reasonCodes: ["scripted_edit"],
            };
          }
          callsAfterSettle += 1;
          toolsAfterSettle.push([...request.tools]);
          return {
            text: "",
            toolCalls: [
              { callId: `t${callsAfterSettle}`, toolId: "run_command", args: { argv: ["npm", "test"] } },
            ],
            reasonCodes: ["scripted_repeat_npm_test"],
          };
        },
      },
      tools: executeViaCallback(async (call) => {
        executed.push(call.toolId);
        return { ok: true, output: {} };
      }),
    });

    const result = await runtime.start({
      start: {
        message: "fix the crash in src/cli.js",
        turnKind: "continue",
        approvalMode: "never",
        taskList: {
          schemaVersion: 1,
          source: "plan",
          purpose: "execution",
          items: [
            { id: "p1", title: "Fix cli", status: "active", settleOn: "writes", write: ["src/cli.js"] },
          ],
        },
      },
      mode: "agent",
      runId: "ports-tools-closed",
    });

    expect(settled).toBe(true);
    expect(callsAfterSettle).toBeLessThanOrEqual(2);
    expect(toolsAfterSettle.every((tools) => tools.length === 0)).toBe(true);
    expect(executed).not.toContain("run_command");
    expect(result.reasonCodes).toContain(TURN_LOOP_TOOLS_CLOSED_REASON);
  });
});
