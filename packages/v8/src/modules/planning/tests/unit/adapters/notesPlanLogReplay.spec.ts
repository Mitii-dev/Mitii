import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  PlanningPipeline,
  PLANNING_SCHEMA_VERSION,
} from "../../../index";
import { fakeLlm, baseInput } from "../../planningHarness";

describe("log replay notes plan", () => {
  it("accepts the real model draft from the suspended session log", async () => {
    const lines = readFileSync(
      "/Users/codewithshinde/Applications/My-mitii-desktop/projects/mitii-bench--2b5cbfb0087591d7/logs/11-29-2026-16-33-thread_mx2f1p6v_695ti-model-io.jsonl",
      "utf8",
    )
      .trim()
      .split("\n");
    const draftContent = JSON.parse(lines[5]!).content as string;
    const llm = fakeLlm([{ content: draftContent, finishReason: "stop" }]);
    const pipeline = new PlanningPipeline({ llm });
    const result = await pipeline.plan(
      baseInput({
        mode: "plan",
        route: "plan",
        planningDepth: "visible",
        query:
          "Plan a multi-phase implementation for this React app (do not code yet): Phase 1 UI shell in src/App.jsx with note-input save-note-btn notes-list. Phase 2 behavior localStorage mitii-notes. Phase 3 Vitest tests.",
        evidence: {
          primaryIntent: "feature",
          secondaryIntents: ["test"],
          interactionIntent: "plan",
          scope: "multi_file",
          complexity: "moderate",
          risk: "low",
          clarity: "clear",
          targets: [
            { kind: "file", value: "src/App.jsx", explicit: true },
          ],
          constraints: [],
          requestedOutcomes: [
            "Plan a multi-phase notes implementation",
          ],
          recommendsPlanning: true,
          recommendsVerification: true,
          changeImpact: ["code"],
          taskSize: "medium",
        },
        discoveryBrief: {
          schemaVersion: PLANNING_SCHEMA_VERSION,
          objective: "Notes multi-phase plan",
          filesRead: [
            { path: "src/App.jsx", reason: "situation_pack_focus" },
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
              evidence: "situation_pack_focus",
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
    expect(result.strategy?.strategy).not.toBe("clarify");
    expect(result.plan).toBeDefined();
    expect(result.reasonCodes).toContain("plan_drafted_from_discovery");
    const change = result.plan?.phases.find((p) => p.name === "Change");
    expect((change?.steps.length ?? 0) >= 2).toBe(true);
    expect(result.plan!.phases.map((phase) => phase.name)).not.toContain(
      "Discover",
    );
  });

  it("accepts the log draft with the full discovery brief from the session", async () => {
    const lines = readFileSync(
      "/Users/codewithshinde/Applications/My-mitii-desktop/projects/mitii-bench--2b5cbfb0087591d7/logs/11-29-2026-16-33-thread_mx2f1p6v_695ti-model-io.jsonl",
      "utf8",
    )
      .trim()
      .split("\n");
    const draftContent = JSON.parse(lines[5]!).content as string;
    const llm = fakeLlm([{ content: draftContent, finishReason: "stop" }]);
    const pipeline = new PlanningPipeline({ llm });
    const result = await pipeline.plan(
      baseInput({
        mode: "plan",
        route: "plan",
        planningDepth: "visible",
        query:
          "Plan a multi-phase implementation for this React app (do not code yet): Phase 1 UI shell in src/App.jsx with note-input save-note-btn notes-list. Phase 2 behavior localStorage mitii-notes. Phase 3 Vitest tests.",
        evidence: {
          primaryIntent: "feature",
          secondaryIntents: ["test"],
          interactionIntent: "plan",
          scope: "multi_file",
          complexity: "moderate",
          risk: "low",
          clarity: "clear",
          targets: [
            { kind: "file", value: "src/App.jsx", explicit: true },
          ],
          constraints: [],
          requestedOutcomes: [
            "Plan a multi-phase notes implementation",
          ],
          recommendsPlanning: true,
          recommendsVerification: true,
          changeImpact: ["code"],
          taskSize: "medium",
        },
        discoveryBrief: {
          schemaVersion: PLANNING_SCHEMA_VERSION,
          objective: "Notes multi-phase plan",
          filesRead: [
            { path: "src/App.jsx", reason: "situation_pack_focus" },
            { path: "package.json", reason: "discovery_tool_read" },
            { path: "CONTRIBUTING.md", reason: "discovery_root_peek" },
            { path: "README.md", reason: "discovery_root_peek" },
            { path: "pnpm-workspace.yaml", reason: "discovery_root_peek" },
            { path: "scripts/data/react-core-cases.mjs", reason: "discovery_root_peek" },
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
              evidence: "situation_pack_focus",
            },
            {
              path: "CONTRIBUTING.md",
              actionHint: "Review",
              riskLevel: "low",
              evidence: "discovery_root_peek",
            },
            {
              path: "README.md",
              actionHint: "Review",
              riskLevel: "low",
              evidence: "discovery_root_peek",
            },
            {
              path: "pnpm-workspace.yaml",
              actionHint: "Review",
              riskLevel: "low",
              evidence: "discovery_root_peek",
            },
            {
              path: "scripts/data/react-core-cases.mjs",
              actionHint: "Review",
              riskLevel: "low",
              evidence: "discovery_root_peek",
            },
            {
              path: "package.json",
              actionHint: "Review",
              riskLevel: "low",
              evidence: "discovery_tool_read",
            },
          ],
          discoveredConstraints: [],
          verificationHints: [{ kind: "typecheck", reason: "Typed source" }],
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
    expect(result.status).not.toBe("blocked");
    expect(result.strategy?.strategy).toBe("discover_and_plan");
    expect(result.plan).toBeDefined();
    expect(result.reasonCodes).toContain("plan_drafted_from_discovery");
    expect(result.plan!.phases.map((phase) => phase.name)).not.toContain(
      "Discover",
    );
    const changeRefs = result.plan!.phases
      .filter((phase) => /change/i.test(phase.name))
      .flatMap((phase) => phase.steps.flatMap((step) => step.targetRefs));
    expect(changeRefs).not.toContain("CONTRIBUTING.md");
    expect(changeRefs).not.toContain("README.md");
  });
});
