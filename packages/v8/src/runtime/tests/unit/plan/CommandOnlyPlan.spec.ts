import { describe, expect, it } from "vitest";

import { resolveDiscoveryPassBudget } from "../../../../modules/window-budget";
import { runEventSchema } from "../../../contracts/host/output/RunEvent";
import { adaptHostStartToRuntime } from "../../../helpers/adapt/AdaptHostStartToRuntime";
import {
  buildPlanRejection,
  enforcePlanQuality,
  rejectHollowPlan,
} from "../../../helpers/plan";
import {
  extractObjectivePeekPaths,
  runDiscoveryPass,
} from "../../../helpers/plan-discovery";

const ASK = [
  "# Install specific dependency versions",
  "",
  "1. Upgrade `dayjs` to version `1.11.10`.",
  "2. Downgrade `ms` to version `2.1.2`.",
  "3. Add `nanoid` version `3.3.7` as a runtime dependency.",
  "Pin all three to the exact version in `package.json`.",
  "Follow `CONTRIBUTING.md`. `npm test` must still pass.",
].join("\n");

const INSTALL = "Run `npm install --save-exact dayjs@1.11.10 ms@2.1.2 nanoid@3.3.7`";

describe("command-only plans are concrete", () => {
  it("accepts an install step targeting package.json even with open questions", () => {
    const verdict = rejectHollowPlan({
      title: "Pin dependencies",
      openQuestions: ["What does CONTRIBUTING.md require for dependency changes?"],
      phases: [
        { name: "Change", steps: [{ intent: INSTALL, actionSummary: INSTALL, targetRefs: ["package.json"] }] },
        { name: "Verify", steps: [{ intent: "Run tests", actionSummary: "Run `npm test`" }] },
      ],
    });
    expect(verdict).toEqual({ ok: true });
  });

  it("accepts an install step with no file target at all", () => {
    const phases = [
      { name: "Change", steps: [{ intent: "Pin the three dependencies", actionSummary: INSTALL }] },
    ];
    expect(
      rejectHollowPlan({ title: "Pin", openQuestions: ["Which registry?"], phases }),
    ).toEqual({ ok: true });
    const quality = enforcePlanQuality({
      objective: "Pin",
      phases,
      requireConcreteTargets: true,
    });
    expect(quality.reasonCodes).toContain("plan_quality_targets_ok");
  });

  it("accepts a step whose only concrete path is in write", () => {
    expect(
      rejectHollowPlan({
        title: "Pin",
        openQuestions: ["Anything else?"],
        phases: [
          { name: "Change", steps: [{ intent: "Pin versions", actionSummary: "Pin versions", write: ["package-lock.json"] }] },
        ],
      }),
    ).toEqual({ ok: true });
  });

  it("still rejects a step that names neither a target nor a command", () => {
    expect(
      rejectHollowPlan({
        title: "Pin",
        openQuestions: ["Which versions?"],
        phases: [{ name: "Change", steps: [{ intent: "Update dependencies as needed" }] }],
      }),
    ).toEqual({ ok: false, reasonCode: "plan_hollow_open_questions" });
  });
});

describe("plan rejection diagnostics", () => {
  it("builds a rejection that fits stage_completed for plan_ready", () => {
    const rejection = buildPlanRejection({
      hollowCheck: { ok: false, reasonCode: "plan_quality_failed" },
      quality: {
        ok: false,
        reasonCodes: ["plan_quality_hollow_passed", "plan_quality_no_concrete_targets"],
      },
      phases: [{ steps: [{ intent: "Update deps", targetRefs: ["the relevant files"] }] }],
    });
    expect(rejection).toEqual({
      reasonCode: "plan_quality_failed",
      qualityCodes: ["plan_quality_no_concrete_targets"],
      concreteTargets: 0,
    });
    const event = runEventSchema.safeParse({
      type: "stage_completed",
      runId: "r1",
      stage: "plan_ready",
      at: "2026-12-27T06:21:00.000Z",
      planRejection: rejection,
    });
    expect(event.success).toBe(true);
  });

  it("is undefined when the plan passed", () => {
    expect(buildPlanRejection({ hollowCheck: { ok: true } })).toBeUndefined();
  });

  it("rejects unknown fields on the event", () => {
    const event = runEventSchema.safeParse({
      type: "stage_completed",
      runId: "r1",
      stage: "plan_ready",
      at: "2026-12-27T06:21:00.000Z",
      planRejection: { reasonCode: "x", qualityCodes: [], concreteTargets: 0, plan: "{}" },
    });
    expect(event.success).toBe(false);
  });
});

describe("dependency asks: discovery and origin", () => {
  it("peeks the manifest for a dependency ask, ahead of config guesses", () => {
    expect(extractObjectivePeekPaths("Add requests 2.31 with pip", { primaryIntent: "dependency" })).toEqual([
      "pyproject.toml",
      "requirements.txt",
    ]);
    expect(
      extractObjectivePeekPaths("Bump the serde crate", {
        primaryIntent: "dependency",
        knownPaths: ["Cargo.toml", "src/main.rs"],
      }),
    ).toContain("Cargo.toml");
    expect(extractObjectivePeekPaths("Bump the serde crate")).toEqual([]);
  });

  it("discovery reads CONTRIBUTING.md and package.json for the bench ask", async () => {
    const reads: string[] = [];
    const tools = {
      execute: async (call: { toolId: string; args: { path?: string } }) => {
        if (call.toolId === "read_file" && call.args.path) reads.push(call.args.path);
        return { ok: true, output: "{}" };
      },
    };
    await runDiscoveryPass({
      objective: ASK,
      pack: {
        schemaVersion: 1,
        request: { text: ASK },
        scope: { focusPaths: [] },
        navigation: { surroundings: [] },
      } as never,
      budget: resolveDiscoveryPassBudget("small", 80_000),
      tools: tools as never,
      taskSize: "small",
      primaryIntent: "dependency",
      requireQualityFloor: false,
    });
    expect(reads.slice(0, 2).sort()).toEqual(["CONTRIBUTING.md", "package.json"]);
  });

  async function benchDiscovery(primaryIntent: string) {
    const files: Record<string, string> = {
      "package.json": JSON.stringify({ name: "app", dependencies: { dayjs: "^1.10.4", ms: "2.1.3" } }),
      "CONTRIBUTING.md": "# Contributing\n\nUse npm. Pin exact versions.\n",
    };
    const tools = {
      execute: async (call: { toolId: string; args: { path?: string } }) => {
        const content = call.args.path ? files[call.args.path] : undefined;
        return content === undefined
          ? { ok: false, reasonCode: "not_found", output: { error: "ENOENT" } }
          : { ok: true, output: { path: call.args.path, content } };
      },
    };
    return runDiscoveryPass({
      objective: ASK,
      pack: {
        schemaVersion: 1,
        request: { text: ASK },
        scope: { focusPaths: [] },
        navigation: { surroundings: ["package.json", "CONTRIBUTING.md"] },
      } as never,
      budget: resolveDiscoveryPassBudget("small", 80_000),
      tools: tools as never,
      taskSize: "small",
      primaryIntent,
      requireQualityFloor: true,
    });
  }

  it("regression: the manifest counts as a real read for a dependency ask, so the floor passes", async () => {
    const result = await benchDiscovery("dependency");
    expect(result.quality.ok).toBe(true);
    expect(result.quality.reasonCodes).toContain("discovery_quality_floor_passed");
  });

  it("keeps manifests as padding for other asks", async () => {
    const result = await benchDiscovery("feature");
    expect(result.quality.ok).toBe(false);
    expect(result.quality.reasonCodes).toContain("discovery_quality_insufficient_reads");
  });

  it("regression: reads the origin SDK hosts put on the request", () => {
    expect(
      adaptHostStartToRuntime({ message: "pin deps", request: { userMessage: "pin deps", origin: "automation" } })
        .origin,
    ).toBe("automation");
  });

  it("passes an unattended origin through to the runtime start input", () => {
    expect(adaptHostStartToRuntime({ message: "pin deps", origin: "automation" }).origin).toBe(
      "automation",
    );
    expect(adaptHostStartToRuntime({ message: "pin deps", origin: "bogus" }).origin).toBeUndefined();
    expect(adaptHostStartToRuntime({ message: "pin deps" }).origin).toBeUndefined();
  });
});
