import { describe, expect, it } from "vitest";

import {
  buildEvidenceGapClarificationPayload,
  buildHollowPlanClarificationPayload,
  clarifyCapReached,
  loadClarificationSkillText,
  normalizeClarificationPayload,
  recordClarifySuspend,
} from "../../../helpers/clarification";
import { StoreManager } from "../../../helpers/store";

describe("normalizeClarificationPayload", () => {
  it("puts the recommended option first and stamps exactly one recommendation", () => {
    const payload = normalizeClarificationPayload({
      clarificationPrompt: "Which file?",
      clarificationOptions: [
        { id: "target:b", label: "B" },
        {
          id: "target:a",
          label: "A",
          recommended: true,
          reason: "Named in the ask.",
        },
        { id: "other", label: "Other" },
      ],
    });
    expect(payload.clarificationOptions[0]).toMatchObject({
      id: "target:a",
      recommended: true,
      reason: "Named in the ask.",
    });
    expect(
      payload.clarificationOptions.filter((option) => option.recommended),
    ).toHaveLength(1);
    expect(payload.clarificationOptions.some((option) => option.label === "Other")).toBe(
      false,
    );
  });

  it("fills fallback chips when a pause has no options", () => {
    const payload = normalizeClarificationPayload({
      clarificationPrompt: "Need a target",
      clarificationOptions: [],
    });
    expect(payload.clarificationOptions.length).toBeGreaterThanOrEqual(2);
    expect(payload.clarificationOptions[0]?.recommended).toBe(true);
  });
});

describe("origin cards", () => {
  it("maps hollow plans to repair chips", () => {
    const payload = buildHollowPlanClarificationPayload({
      findings: ["No change surface locked yet."],
    });
    expect(payload.clarificationContext?.[0]).toContain("change surface");
    expect(payload.clarificationOptions[0]?.recommended).toBe(true);
    expect(payload.clarificationPrompt).not.toMatch(/plan needed/i);
    expect(
      payload.clarificationOptions.some((option) =>
        /repair the plan|narrow the scope/i.test(option.label),
      ),
    ).toBe(false);
  });

  it("grounds a hollow card in the ask and observed files", () => {
    const payload = buildHollowPlanClarificationPayload({
      findings: [
        "What concrete files, symbols, and verify commands should each improvement cover?",
      ],
      ask: "Put profile definitions in config",
      observedFiles: [
        "test/shared/config/testConfig.ts",
        "wdio.desktop.conf.ts",
        "README.md",
      ],
    });
    expect(payload.clarificationContext?.[0]).toContain(
      "Put profile definitions in config",
    );
    expect(payload.clarificationContext?.[1]).toContain("testConfig.ts");
    expect(payload.clarificationOptions[0]).toMatchObject({
      id: "target:test/shared/config/testConfig.ts",
      recommended: true,
    });
    expect(
      payload.clarificationOptions.some((option) =>
        /repair the plan|narrow the scope/i.test(option.label),
      ),
    ).toBe(false);
  });

  it("maps evidence gaps to option chips", () => {
    const payload = buildEvidenceGapClarificationPayload({
      gaps: ["Which migration outcome is in scope this turn?"],
    });
    expect(payload.clarificationOptions[0]?.recommended).toBe(true);
    expect(payload.clarificationPrompt).not.toMatch(/^\d+\./);
  });
});

describe("clarification skill loader", () => {
  it("falls back when the catalog is missing", async () => {
    const text = await loadClarificationSkillText();
    expect(text).toContain("recommended option");
  });

  it("loads catalog body when present", async () => {
    const text = await loadClarificationSkillText({
      list: async () => [],
      loadBody: async () => ({
        content: "Decide from the ask and the files already observed",
      }),
    });
    expect(text).toBe("Decide from the ask and the files already observed");
  });
});

describe("clarify cap", () => {
  it("reaches the cap after two recorded suspends", () => {
    const store = StoreManager.create("cap-1");
    expect(clarifyCapReached(store)).toBe(false);
    recordClarifySuspend(store);
    recordClarifySuspend(store);
    expect(clarifyCapReached(store)).toBe(true);
  });
});
