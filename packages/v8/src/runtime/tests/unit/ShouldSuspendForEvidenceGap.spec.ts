import { describe, expect, it } from "vitest";

import {
  buildEvidenceGapClarificationPrompt,
  isDigResearchTodoGap,
  shouldSuspendForEvidenceGap,
} from "../../helpers/gates/predicates/ShouldSuspendForEvidenceGap";

describe("shouldSuspendForEvidenceGap (D17)", () => {
  it("suspends plan-mode capped dig with user-facing gaps when no plan yet", () => {
    expect(
      shouldSuspendForEvidenceGap({
        modePlan: true,
        readiness: {
          status: "capped_incomplete",
          progressPct: 40,
          gaps: ["Which auth provider should we keep?"],
          readyToDraft: false,
        },
      }),
    ).toBe(true);
  });

  it("does not suspend ready dig", () => {
    expect(
      shouldSuspendForEvidenceGap({
        modePlan: true,
        readiness: {
          status: "ready",
          progressPct: 88,
          gaps: [],
          readyToDraft: true,
        },
      }),
    ).toBe(false);
  });

  it("does not suspend when high progress + readyToDraft despite capped label", () => {
    expect(
      shouldSuspendForEvidenceGap({
        modePlan: true,
        readiness: {
          status: "capped_incomplete",
          progressPct: 80,
          gaps: ["minor"],
          readyToDraft: true,
        },
      }),
    ).toBe(false);
  });

  it("does not suspend when a concrete plan was already drafted", () => {
    expect(
      shouldSuspendForEvidenceGap({
        modePlan: true,
        hasReadyPlan: true,
        readiness: {
          status: "capped_incomplete",
          progressPct: 65,
          gaps: ["cases/ actual case folders and metadata"],
          readyToDraft: false,
        },
      }),
    ).toBe(false);
  });

  it("does not suspend on dig research TODO gaps alone", () => {
    expect(
      shouldSuspendForEvidenceGap({
        modePlan: true,
        readiness: {
          status: "capped_incomplete",
          progressPct: 65,
          gaps: [
            "cases/ actual case folders and metadata (legacy layout examples)",
            "catalog/ generated catalog and its generation script",
            "scripts/ directory (build/migration scripts)",
            "packages/runner/src remaining loader/discovery entry points",
          ],
          readyToDraft: false,
        },
      }),
    ).toBe(false);
  });

  it("does not suspend when hard scope fork owns clarify", () => {
    expect(
      shouldSuspendForEvidenceGap({
        modePlan: true,
        scopeFork: true,
        readiness: {
          status: "stagnated",
          progressPct: 20,
          gaps: ["Need targets"],
        },
      }),
    ).toBe(false);
  });

  it("builds prompt from user-facing gaps only", () => {
    const prompt = buildEvidenceGapClarificationPrompt({
      gaps: [
        "cases/ layout unread",
        "Which migration outcome is in scope this turn?",
      ],
    });
    expect(prompt).toContain("Discovery could not finish");
    expect(prompt).toContain("Which migration outcome is in scope this turn?");
    expect(prompt).not.toContain("cases/ layout unread");
  });

  it("classifies path inventory language as dig research TODOs", () => {
    expect(
      isDigResearchTodoGap(
        "cases/ actual case folders and metadata (legacy layout examples)",
      ),
    ).toBe(true);
    expect(isDigResearchTodoGap("Which provider should we keep?")).toBe(false);
  });
});
