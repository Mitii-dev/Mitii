import { describe, expect, it } from "vitest";

import {
  PLANNING_SCHEMA_VERSION,
  isConcretePlanStep,
  namesPackageManagerMutation,
  planningInputSchema,
} from "../../index";
import { renderPlanRejectionPrompt } from "../../helpers/renderPlanRejectionPrompt";

function input(extra: Record<string, unknown> = {}) {
  return planningInputSchema.parse({
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: "Pin dayjs, ms and nanoid to exact versions",
    mode: "agent",
    route: "execute",
    planningDepth: "internal",
    evidence: {
      primaryIntent: "dependency",
      scope: "single_location",
      complexity: "simple",
      risk: "low",
      clarity: "clear",
      taskSize: "small",
    },
    ...extra,
  });
}

describe("package-manager mutation commands", () => {
  it.each([
    "Run `npm install --save-exact dayjs@1.11.10 ms@2.1.2`",
    "npm i -E nanoid@3.3.7",
    "pnpm add -D vitest@1.6.0",
    "yarn add lodash@4.17.21",
    "pip install requests==2.31.0",
    "cargo add serde --features derive",
    "go get example.com/mod@v1.2.3",
    "go mod tidy",
    "uv pip install httpx",
    "dotnet add package Newtonsoft.Json",
  ])("names a mutation: %s", (text) => {
    expect(namesPackageManagerMutation(text)).toBe(true);
  });

  it.each([
    "Run `npm test`",
    "npm run build",
    "Install the dependencies the app needs",
    "Go get the config file and read it",
    "pip list",
    "",
  ])("does not name a mutation: %s", (text) => {
    expect(namesPackageManagerMutation(text)).toBe(false);
  });

  it("accepts a caller-supplied table", () => {
    expect(namesPackageManagerMutation("mytool fetch x", [{ program: "mytool", subcommands: ["fetch"] }])).toBe(true);
  });

  it("a step is concrete through refs, write, or a mutation command", () => {
    expect(isConcretePlanStep({ targetRefs: ["package.json"] })).toBe(true);
    expect(isConcretePlanStep({ write: ["src/a.ts"] })).toBe(true);
    expect(isConcretePlanStep({ actionSummary: "npm install -E ms@2.1.2" })).toBe(true);
    expect(isConcretePlanStep({ intent: "Update things as needed", targetRefs: ["the code"] })).toBe(false);
  });
});

describe("replan after a plan-gate rejection", () => {
  it("accepts priorRejection on the strict input and rejects unknown keys", () => {
    expect(
      input({ priorRejection: { reasonCode: "plan_hollow_open_questions" } }).priorRejection,
    ).toEqual({ reasonCode: "plan_hollow_open_questions", qualityCodes: [] });
    expect(() =>
      input({ priorRejection: { reasonCode: "x", plan: "{}" } }),
    ).toThrow();
  });

  it("leaves the prompt unchanged without a rejection", () => {
    expect(renderPlanRejectionPrompt("BASE", input())).toBe("BASE");
  });

  it("adds the reason and its fix so the retry prompt differs", () => {
    const retried = renderPlanRejectionPrompt(
      "BASE",
      input({
        priorRejection: {
          reasonCode: "plan_hollow_open_questions",
          qualityCodes: ["plan_quality_weak_verification"],
          concreteTargets: 0,
        },
      }),
    );
    expect(retried).not.toBe("BASE");
    expect(retried.startsWith("BASE\n")).toBe(true);
    expect(retried).toContain('<plan_rejection trust="engine">');
    expect(retried).toContain("plan_hollow_open_questions");
    expect(retried).toMatch(/exact command it runs/);
    expect(retried).toMatch(/Answer open questions/);
    expect(retried).toMatch(/executable command that proves the change/);
  });
});
