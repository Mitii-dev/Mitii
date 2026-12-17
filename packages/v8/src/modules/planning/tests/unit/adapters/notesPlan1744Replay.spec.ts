import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import {
  PlanningPipeline,
  PLANNING_SCHEMA_VERSION,
} from "../../../index";
import { fakeLlm, baseInput } from "../../planningHarness";

const LOG_PATH =
  process.env.MITII_REPLAY_LOG_1744 ??
  "/Users/codewithshinde/Applications/My-mitii-desktop/projects/mitii-bench--2b5cbfb0087591d7/logs/11-29-2026-17-44-thread_mx2hk2r5_qbfov-model-io.jsonl";

describe.skipIf(!existsSync(LOG_PATH))("17-44 suspended session replay", () => {
  it("pipeline keeps plan from snap3→snap4 draft sequence", async () => {
    const lines = readFileSync(LOG_PATH, "utf8")
      .trim()
      .split("\n");
    const snap3 = JSON.parse(lines[2]!).content as string;
    const snap4 = JSON.parse(lines[3]!).content as string;
    const llm = fakeLlm([
      { content: snap3, finishReason: "stop" },
      { content: snap4, finishReason: "stop" },
    ]);
    const pipeline = new PlanningPipeline({ llm });
    const result = await pipeline.plan(
      baseInput({
        mode: "plan",
        route: "plan",
        planningDepth: "visible",
        query:
          "Plan a multi-phase implementation for this React app (do not code yet):\n\nPhase 1 — UI shell in src/App.jsx:\n- Notes app with textarea (data-testid=\"note-input\")\n- Save button (data-testid=\"save-note-btn\")\n- Notes list (data-testid=\"notes-list\")\n\nPhase 2 — Behavior localStorage mitii-notes\n\nPhase 3 — Vitest tests\n\nProduce a clear phased plan with concrete steps I can Build.",
        evidence: {
          primaryIntent: "feature",
          secondaryIntents: ["test"],
          interactionIntent: "plan",
          scope: "multi_file",
          complexity: "moderate",
          risk: "low",
          clarity: "clear",
          targets: [{ kind: "file", value: "src/App.jsx", explicit: true }],
          constraints: [],
          requestedOutcomes: ["Plan a multi-phase notes implementation"],
          recommendsPlanning: true,
          recommendsVerification: true,
          changeImpact: ["code"],
          taskSize: "medium",
        },
        discoveryBrief: {
          schemaVersion: PLANNING_SCHEMA_VERSION,
          objective: "Notes multi-phase plan",
          filesRead: [
            { path: "src/App.jsx", reason: "discovery_tool_read" },
            { path: "package.json", reason: "discovery_tool_read" },
          ],
          targets: [
            {
              kind: "file",
              value: "src/App.jsx",
              reason: "focus_path",
              explicit: true,
            },
          ],
          proposedChangeSurfaces: [
            {
              path: "src/App.jsx",
              actionHint: "Edit App.jsx",
              riskLevel: "low",
              evidence: "discovery",
            },
          ],
          discoveredConstraints: [],
          verificationHints: [{ kind: "test", reason: "Vitest" }],
          openQuestions: [],
          confidence: "high",
        },
        strategyOverride: {
          schemaVersion: 1,
          strategy: "discover_and_plan",
          rationale: "test",
          skipDiscover: true,
          useBuildEvidence: false,
        },
      }),
    );
    console.log({
      status: result.status,
      strategy: result.strategy?.strategy,
      codes: result.reasonCodes,
      warnings: result.warnings,
      changeRefs: result.plan?.phases
        .filter((p) => /change/i.test(p.name))
        .flatMap((p) => p.steps)
        .map((s) => s.targetRefs),
      verifyCount: result.plan?.phases
        .filter((p) => /verify/i.test(p.name))
        .flatMap((p) => p.steps).length,
    });

    expect(result.plan).toBeDefined();
    expect(result.status).not.toBe("blocked");
    expect(result.strategy?.strategy).not.toBe("clarify");
    expect(result.reasonCodes).toContain("plan_drafted_from_discovery");
  });
});
