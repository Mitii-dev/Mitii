import { describe, expect, it } from "vitest";

import {
  buildSliceProgressHandoff,
  formatOpenChecklistLeftoverAnswer,
} from "../../helpers/task/BuildSliceProgressHandoff";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";

describe("buildSliceProgressHandoff", () => {
  const taskList = {
    schemaVersion: TASK_LIST_SCHEMA_VERSION,
    source: "plan" as const,
    items: [
      {
        id: "t1",
        title: "HTTP desugar",
        status: "done" as const,
        sourceRef: "s1",
      },
      {
        id: "t2",
        title: "Add React cases",
        status: "pending" as const,
        sourceRef: "s2",
        detail: "Generate optimistic-favorite",
      },
    ],
  };

  it("does not emit Continue from discovery desks", () => {
    const handoff = buildSliceProgressHandoff({
      taskList: {
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "discovery",
        purpose: "discovery",
        title: "Investigating",
        items: [
          {
            id: "find-entrypoint",
            title: "Find relevant entrypoint",
            status: "active",
          },
        ],
      },
      appendLeftover: true,
    });
    expect(handoff.nextAction).toBeUndefined();
    expect(handoff.leftoverAnswer).toBeUndefined();
  });

  it("does not emit Continue from an open desk without a plan", () => {
    const handoff = buildSliceProgressHandoff({
      taskList,
      appendLeftover: true,
      advancedThisTurnIds: ["t1"],
    });
    expect(handoff.nextAction).toBeUndefined();
    expect(handoff.leftoverAnswer).toBeUndefined();
  });

  it("builds progress for plan-backed open items without a Continue action", () => {
    const handoff = buildSliceProgressHandoff({
      plan: {
        objective: "HTTP + React",
        phases: [
          {
            name: "Slice",
            steps: [
              { id: "s1", intent: "HTTP" },
              { id: "s2", intent: "React" },
            ],
          },
        ],
      },
      taskList,
      completedPlanStepIds: ["s1"],
      appendLeftover: true,
      advancedThisTurnIds: ["t1"],
    });

    expect(handoff.progress).toMatchObject({
      planCompletedCount: 1,
      planTotalCount: 2,
      doneCount: 1,
      pendingCount: 1,
      nextTitle: "Add React cases",
      openTitles: ["Add React cases"],
    });
    expect(handoff.nextAction).toBeUndefined();
    expect(handoff.completedPlanStepIds).toEqual(["s1"]);
    expect(handoff.leftoverAnswer).toMatch(
      /Implementation of \*\*HTTP desugar\*\* is done/i,
    );
    expect(handoff.leftoverAnswer).toMatch(
      /Next we still have \*\*Add React cases\*\* to implement/i,
    );
    expect(handoff.leftoverAnswer).toMatch(
      /Remaining work continues in this phase: \*\*Add React cases\*\*/i,
    );
    expect(handoff.leftoverAnswer).not.toMatch(/say \*\*continue\*\* to finish/i);
    expect(handoff.leftoverAnswer).not.toMatch(/start the next slice/i);
  });

  it("Continue drains remaining open desk rows (not one item at a time)", () => {
    const multiOpen = {
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "plan" as const,
      purpose: "execution" as const,
      items: [
        {
          id: "t1",
          title: "HTTP desugar",
          status: "done" as const,
          sourceRef: "s1",
        },
        {
          id: "t2",
          title: "Wire suite.js",
          status: "pending" as const,
          sourceRef: "s2",
        },
        {
          id: "t3",
          title: "Add React cases",
          status: "pending" as const,
          sourceRef: "s3",
        },
      ],
    };
    const handoff = buildSliceProgressHandoff({
      plan: {
        objective: "HTTP redesign",
        phases: [
          {
            id: "phase-change",
            name: "Change",
            steps: [
              { id: "s1", intent: "HTTP" },
              { id: "s2", intent: "suite" },
              { id: "s3", intent: "React" },
            ],
          },
        ],
      },
      taskList: multiOpen,
      campaignActivePhaseName: "Change",
      appendLeftover: true,
      advancedThisTurnIds: ["t1"],
    });
    expect(handoff.nextAction).toBeUndefined();
    expect(handoff.leftoverAnswer).toMatch(
      /Remaining work continues in this phase: \*\*Wire suite.js/i,
    );
  });

  it("starts the next phase without a Continue offer after the desk drains", () => {
    const handoff = buildSliceProgressHandoff({
      plan: {
        objective: "HTTP + React",
        phases: [
          {
            id: "phase-change",
            name: "Change",
            steps: [
              { id: "s1", intent: "HTTP" },
              { id: "s2", intent: "React" },
            ],
          },
          {
            id: "phase-verify",
            name: "Verify",
            steps: [{ id: "s3", intent: "Run checks" }],
          },
        ],
      },
      taskList: {
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "plan",
        purpose: "execution",
        items: [
          {
            id: "t1",
            title: "HTTP desugar",
            status: "done",
            sourceRef: "s1",
          },
          {
            id: "t2",
            title: "Add React cases",
            status: "done",
            sourceRef: "s2",
          },
        ],
      },
      completedPlanStepIds: ["s1", "s2"],
    });
    expect(handoff.nextAction).toBeUndefined();
  });

  it("honest leftover only claims advancedThisTurnIds", () => {
    const multiDone = {
      ...taskList,
      items: [
        {
          id: "t0",
          title: "Earlier slice",
          status: "done" as const,
          sourceRef: "s0",
        },
        ...taskList.items,
      ],
    };
    const leftover = formatOpenChecklistLeftoverAnswer(multiDone, {
      advancedThisTurnIds: ["t1"],
    });
    expect(leftover).toContain("HTTP desugar");
    expect(leftover).not.toContain("Earlier slice");
  });

  it("rewrites generic fallback titles using changed files", () => {
    const leftover = formatOpenChecklistLeftoverAnswer(
      {
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "agent",
        purpose: "execution",
        items: [
          {
            id: "slice_1",
            title: "Implement the first safe slice",
            status: "done",
          },
          {
            id: "slice_2",
            title: "Complete remaining requested work",
            status: "pending",
          },
        ],
      },
      {
        advancedThisTurnIds: ["slice_1"],
        changedFiles: [
          "packages/checks/src/builtins/http-check.js",
          "packages/checks/test/http-desugar.test.js",
        ],
        verifyNote: "Passed via `node --test packages/checks/test/http-desugar.test.js`",
      },
    );
    expect(leftover).toMatch(/packages\/checks/);
    expect(leftover).toMatch(/http-check\.js/);
    expect(leftover).toMatch(/remaining work around packages\/checks/);
    expect(leftover).toMatch(/Passed via/);
    expect(leftover).not.toMatch(/Implement the first safe slice/);
    expect(leftover).not.toMatch(/Complete remaining requested work/);
  });

  it("lists campaign files beyond the first handful", () => {
    const leftover = formatOpenChecklistLeftoverAnswer(
      {
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "plan",
        purpose: "execution",
        items: [
          { id: "t1", title: "Tag specs", status: "done" },
          { id: "t2", title: "Verify", status: "pending" },
        ],
      },
      {
        advancedThisTurnIds: ["t1"],
        changedFiles: Array.from({ length: 14 }, (_, index) => `src/file-${index + 1}.ts`),
        verifyNote: "Failed via `npm test`",
      },
    );
    expect(leftover).toContain("src/file-1.ts");
    expect(leftover).toContain("src/file-12.ts");
    expect(leftover).toContain("and 2 more");
    expect(leftover).not.toContain("src/file-13.ts");
  });

  it("prefers campaign nextAction when nextPlanPhaseOffer is set", () => {
    const handoff = buildSliceProgressHandoff({
      taskList,
      nextPlanPhaseOffer: "## Next phase available\n\n- B) Scope B",
    });
    expect(handoff.nextAction?.kind).toBe("next_campaign_scope");
  });

  it("emits verify_repair nextAction even when nextPlanPhaseOffer is set", () => {
    const handoff = buildSliceProgressHandoff({
      taskList: {
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "agent",
        purpose: "execution",
        title: "Verification repair",
        items: [
          {
            id: "repair_fix",
            title: "Verification failed · a.js",
            status: "active",
          },
          {
            id: "repair_reverify",
            title: "Re-run verification",
            status: "pending",
          },
        ],
      },
      nextPlanPhaseOffer: "## Next phase available\n\n- B) Scope B",
    });
    expect(handoff.nextAction).toEqual({
      kind: "verify_repair",
      prompt: "Fix verification for a.js",
    });
  });

  it("formatOpenChecklistLeftoverAnswer is empty when nothing open", () => {
    expect(
      formatOpenChecklistLeftoverAnswer({
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "agent",
        items: [
          { id: "a", title: "Done", status: "done" },
        ],
      }),
    ).toBe("");
  });

  it("failed verify leftover does not claim the slice is done", () => {
    const leftover = formatOpenChecklistLeftoverAnswer(
      {
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "agent",
        purpose: "execution",
        title: "Verification repair",
        items: [
          {
            id: "repair_fix",
            title: "Verification failed · a.test.js",
            status: "active",
          },
          {
            id: "repair_reverify",
            title: "Re-run verification",
            status: "pending",
          },
        ],
      },
      {
        changedFiles: ["packages/checks/src/suite.js"],
        verifyNote:
          "Failed via `node --test packages/checks/test/a.test.js` (exit 1)",
      },
    );
    expect(leftover).toMatch(/verification still needs attention/i);
    expect(leftover).toMatch(/Verification failed/);
    expect(leftover).toMatch(/Re-run verification/);
    expect(leftover).toMatch(/Failed via/);
    expect(leftover).toMatch(/Fix verification/i);
    expect(leftover).not.toMatch(/start the next slice/i);
    expect(leftover).not.toMatch(/is done\./);
  });
});
