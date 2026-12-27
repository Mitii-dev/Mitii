import { describe, expect, it } from "vitest";

import type { TaskList } from "../../../modules/task-list";
import { finishTaskCampaign } from "../../helpers/campaign/FinishTaskCampaign";
import {
  PHASE_BLOCKER_SLICE,
  type PhaseBlockerRecord,
} from "../../helpers/campaign/RecordPhaseOutcome";
import {
  trackVerifyApproval,
  VERIFY_APPROVAL_BUDGET_LIMIT,
  VERIFY_APPROVAL_BUDGET_REASON,
} from "../../helpers/campaign/VerifyApprovalBudget";
import { StoreManager } from "../../helpers/store";
import type { RuntimeModelMessage } from "../../ports/RuntimeModelPort";
import { suspendForCommandApproval } from "../../helpers/turn/SuspendForCommandApproval";
import type { TurnLoopHubGate } from "../../helpers/turn/MapGateVerdictToTurnGate";

const SUITE = "npm run test:profile -- smoke desktop";

function desk(activeSettle: "verify" | "writes" = "verify"): TaskList {
  return {
    schemaVersion: 1,
    source: "plan",
    purpose: "execution",
    items: [
      { id: "edit", title: "Add profiles", status: "done", settleOn: "writes", phaseId: "build" },
      {
        id: "smoke",
        title: "Run smoke",
        status: "active",
        settleOn: activeSettle,
        ...(activeSettle === "verify" ? { verify: SUITE } : { write: ["src/a.ts"] }),
        phaseId: "verify",
      },
      { id: "regression", title: "Run regression", status: "pending", settleOn: "verify", verify: "npm run test:profile -- regression desktop", phaseId: "verify" },
    ],
  };
}

function storeWith(list: TaskList) {
  const store = StoreManager.create("verify-approval-budget");
  store.setSlice("taskList", list);
  return store;
}

describe("trackVerifyApproval", () => {
  it("ignores approvals that are not outside the workspace", () => {
    const store = storeWith(desk());
    expect(trackVerifyApproval({ store, risk: "destructive" })).toMatchObject({ counted: false });
    expect(trackVerifyApproval({ store, risk: "critical" })).toMatchObject({ counted: false });
    expect(trackVerifyApproval({ store, risk: undefined })).toMatchObject({ counted: false });
  });

  it("ignores approvals while the active row is not a Verify row", () => {
    const store = storeWith(desk("writes"));
    expect(trackVerifyApproval({ store, risk: "outside_workspace" })).toMatchObject({ counted: false });
  });

  it("is exhausted on the third outside-workspace ask with no pass in between", () => {
    const store = storeWith(desk());
    const counts = Array.from({ length: VERIFY_APPROVAL_BUDGET_LIMIT }, () =>
      trackVerifyApproval({ store, risk: "outside_workspace" }),
    );
    expect(counts.map((v) => [v.count, v.exhausted])).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ]);
  });

  it("starts over after a new passing run on the row", () => {
    const store = storeWith(desk());
    trackVerifyApproval({ store, risk: "outside_workspace" });
    trackVerifyApproval({ store, risk: "outside_workspace" });
    store.setSlice("activeTaskEvidence", {
      commands: [{ commandLine: "npx tsc --noEmit", exitCode: 0 }],
    });
    expect(trackVerifyApproval({ store, risk: "outside_workspace" })).toMatchObject({
      count: 1,
      exhausted: false,
    });
  });

  it("starts over when a different row is active", () => {
    const store = storeWith(desk());
    trackVerifyApproval({ store, risk: "outside_workspace" });
    trackVerifyApproval({ store, risk: "outside_workspace" });
    const moved = desk();
    store.setSlice("taskList", {
      ...moved,
      items: moved.items.map((item) =>
        item.id === "smoke"
          ? { ...item, status: "done" as const }
          : item.id === "regression"
            ? { ...item, status: "active" as const }
            : item,
      ),
    });
    expect(trackVerifyApproval({ store, risk: "outside_workspace" }).count).toBe(1);
  });
});

describe("suspendForCommandApproval", () => {
  const gate: TurnLoopHubGate = {
    status: "suspended",
    kind: "mutation_approval_required",
    toolId: "run_command",
    invocationId: "call-1",
    reasonCodes: ["mutation_approval_required"],
  };

  function ask(store: ReturnType<typeof storeWith>, invocationId: string) {
    const messages: RuntimeModelMessage[] = [];
    const reasonCodes: string[] = [];
    const returned = suspendForCommandApproval({
      store,
      messages,
      toolSummaries: [],
      reasonCodes,
      sink: undefined,
      runId: "run-1",
      toolId: "run_command",
      invocationId,
      gate: { ...gate, invocationId },
      suspendReasonCodes: ["command_outside_workspace"],
      approvalToolId: "run_command",
      args: { command: "npm", args: ["run", "test:profile"] },
      commandCall: {
        risk: "outside_workspace",
        reasonCode: "command_outside_workspace",
        argv: SUITE.split(" "),
      },
    });
    return { returned, messages, reasonCodes };
  }

  it("suspends for the first two asks and records the pending approval", () => {
    const store = storeWith(desk());
    const first = ask(store, "call-1");
    expect(first.returned?.invocationId).toBe("call-1");
    expect(first.reasonCodes).toEqual(["mutation_approval_required", "command_outside_workspace"]);
    expect(store.getSlice<{ invocationId?: string }>("pendingMutationApproval")?.invocationId).toBe("call-1");
    expect(ask(store, "call-2").returned).toBeDefined();
    expect(store.getSlice(PHASE_BLOCKER_SLICE)).toBeUndefined();
  });

  it("ends the phase as environment-limited on the third ask instead of suspending", () => {
    const store = storeWith(desk());
    ask(store, "call-1");
    ask(store, "call-2");
    store.setSlice("pendingMutationApproval", undefined);
    const third = ask(store, "call-3");

    expect(third.returned).toBeUndefined();
    expect(third.reasonCodes).toEqual([VERIFY_APPROVAL_BUDGET_REASON]);
    expect(store.getSlice("pendingMutationApproval")).toBeUndefined();
    expect(JSON.parse(String(third.messages[0]?.content))).toMatchObject({
      ok: false,
      reason: VERIFY_APPROVAL_BUDGET_REASON,
    });
    const blocker = store.getSlice<PhaseBlockerRecord>(PHASE_BLOCKER_SLICE);
    expect(blocker).toMatchObject({
      taskId: "smoke",
      blocker: "environment_limited:approval_budget",
      environment: { kind: "approval_budget", command: SUITE },
    });
    const taskList = store.getSlice<TaskList>("taskList")!;
    expect(taskList.items.map((item) => [item.id, item.status, item.blockedBy])).toEqual([
      ["edit", "done", undefined],
      ["smoke", "blocked", "environment"],
      ["regression", "blocked", "environment"],
    ]);
    expect(finishTaskCampaign(taskList).complete).toBe(true);
  });
});
