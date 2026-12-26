import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../../modules/planning";
import { getPhase, serializePlanExecutionPack } from "../../../helpers/campaign";
import {
  phaseWorkingFiles,
  phaseWorkingMethodLines,
} from "../../../helpers/plan/PhaseWorkingMethod";

function plan(steps: PlanArtifact["phases"][number]["steps"]): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Add run profiles",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "package",
      risk: "low",
      clarity: "clear",
      complexity: "moderate",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-1",
        name: "Profiles",
        purpose: "Add profile config",
        steps,
        dependencies: [],
        successCriteria: [],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: [] },
    approvalRequired: true,
    processHintsApplied: [],
  };
}

function packFor(steps: PlanArtifact["phases"][number]["steps"]) {
  const pack = getPhase({ plan: plan(steps), n: "phase-1" });
  if (!pack) throw new Error("pack missing");
  return pack;
}

const step = (
  id: string,
  extra: Partial<PlanArtifact["phases"][number]["steps"][number]>,
) => ({
  id,
  intent: `Step ${id}`,
  actionSummary: "Edit config",
  targetRefs: [],
  expectedOutcome: "Done",
  riskLevel: "low" as const,
  ...extra,
});

describe("phase working method", () => {
  it("collects write and read files across steps once, skipping globs", () => {
    const pack = packFor([
      step("a", {
        targetRefs: ["config/profiles.ts", "package.json"],
        write: ["config/profiles.ts", "package.json"],
        mustRead: ["wdio.conf.ts"],
      }),
      step("b", {
        targetRefs: ["test/specs/**/*.ts"],
        write: ["package.json", "README.md"],
        mustRead: ["test/specs/**/*.ts"],
      }),
    ]);
    expect(phaseWorkingFiles(pack)).toEqual([
      "config/profiles.ts",
      "package.json",
      "wdio.conf.ts",
      "README.md",
    ]);
  });

  it("asks for one batched read of the phase files and one check after edits", () => {
    const pack = packFor([
      step("a", { targetRefs: ["config/profiles.ts"], mustRead: ["wdio.conf.ts"] }),
    ]);
    const text = phaseWorkingMethodLines(pack).join("\n");
    expect(text).toContain(
      "config/profiles.ts, wdio.conf.ts in one read_many_files call",
    );
    expect(text).toContain("open the plan file only if something here is missing");
    expect(text).toContain("run its check once");
  });

  it("falls back to general batching when the phase names no files", () => {
    const text = phaseWorkingMethodLines(packFor([step("a", {})])).join("\n");
    expect(text).not.toContain("read_many_files");
    expect(text).toContain("independent reads and searches in one turn");
  });

  it("is part of the serialized execute pack", () => {
    const pack = packFor([step("a", { targetRefs: ["config/profiles.ts"] })]);
    expect(serializePlanExecutionPack(pack)).toContain("Working method:");
  });
});
