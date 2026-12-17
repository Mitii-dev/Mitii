import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { coerceDiscoveredPlanDraft } from "../../../adapters/llm/coerceDiscoveredPlanDraft";
import { discoveredPlanDraftSchema } from "../../../contracts";
import { parseLastJsonObject } from "../../../adapters/llm/modelJson";

describe.skipIf(!existsSync("/tmp/snap1803.json"))("18-03 single-object draft", () => {
  it("splits prose actionSummary Change/Verify rows into multiple steps", () => {
    const raw = JSON.parse(readFileSync("/tmp/snap1803.json", "utf8"));
    const draft = coerceDiscoveredPlanDraft(raw);
    expect(draft).toBeDefined();
    expect(draft!.steps.length).toBeGreaterThanOrEqual(2);
    expect(draft!.steps[0]!.targetRefs).toContain("src/App.jsx");
    expect(
      draft!.steps.some((step) => /verify/i.test(step.phaseHint)),
    ).toBe(true);
  });

  it("tryParse via schema then coerce", () => {
    const text = readFileSync("/tmp/snap1803.json", "utf8");
    const raw = parseLastJsonObject(text);
    let draft;
    try {
      draft = discoveredPlanDraftSchema.parse(raw);
    } catch {
      draft = coerceDiscoveredPlanDraft(raw);
    }
    expect(draft).toBeDefined();
  });
});
