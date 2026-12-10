import { describe, expect, it } from "vitest";

import {
  buildPlanPhaseMermaid,
  sanitizeMermaidPhaseLabel,
} from "../../helpers/BuildPlanPhaseMermaid";

describe("buildPlanPhaseMermaid", () => {
  it("sanitizes labels without quotes or brackets", () => {
    expect(sanitizeMermaidPhaseLabel('Fix "auth" [login]')).toBe("Fix auth login");
  });

  it("returns undefined for empty phases", () => {
    expect(buildPlanPhaseMermaid({ phases: [] })).toBeUndefined();
  });

  it("draws a linear flowchart when dependencies are empty", () => {
    const block = buildPlanPhaseMermaid({
      phases: [
        { id: "p1", name: "Discover", dependencies: [] },
        { id: "p2", name: "Change", dependencies: [] },
        { id: "p3", name: "Verify", dependencies: [] },
      ],
    });
    expect(block).toContain("```mermaid");
    expect(block).toContain("flowchart TD");
    expect(block).toContain("P1[Discover]");
    expect(block).toContain("P1 --> P2");
    expect(block).toContain("P2 --> P3");
  });

  it("honors explicit phase dependencies over linear edges", () => {
    const block = buildPlanPhaseMermaid({
      phases: [
        { id: "p1", name: "Discover", dependencies: [] },
        { id: "p2", name: "Change A", dependencies: ["p1"] },
        { id: "p3", name: "Change B", dependencies: ["p1"] },
        { id: "p4", name: "Verify", dependencies: ["p2", "p3"] },
      ],
    });
    expect(block).toContain("P1 --> P2");
    expect(block).toContain("P1 --> P3");
    expect(block).toContain("P2 --> P4");
    expect(block).toContain("P3 --> P4");
    expect(block).not.toContain("P2 --> P3");
  });

  it("annotates parallelizable phase labels (G10)", () => {
    const block = buildPlanPhaseMermaid({
      phases: [
        { id: "p1", name: "Change A", dependencies: [], parallelizable: true },
        { id: "p2", name: "Change B", dependencies: [], parallelizable: true },
      ],
    });
    expect(block).toContain("P1[Change A ||]");
    expect(block).toContain("P2[Change B ||]");
  });

  it("omits two-node Change→Verify diagrams", () => {
    expect(
      buildPlanPhaseMermaid({
        phases: [
          { id: "phase-change", name: "Change", dependencies: [] },
          { id: "phase-verify", name: "Verify", dependencies: ["phase-change"] },
        ],
      }),
    ).toBeUndefined();
  });

  it("prefers authored flowMermaid over phase names", () => {
    const block = buildPlanPhaseMermaid({
      flowMermaid: "flowchart LR\n  A[discover] --> B[load]",
      phases: [
        { id: "phase-change", name: "Change", dependencies: [] },
        { id: "phase-verify", name: "Verify", dependencies: [] },
      ],
    });
    expect(block).toContain("A[discover]");
    expect(block).toContain("B[load]");
    expect(block).not.toContain("P1[Change]");
  });

  it("derives migration nodes from numbered Change step intents", () => {
    const block = buildPlanPhaseMermaid({
      phases: [
        {
          id: "phase-change",
          name: "Change",
          dependencies: [],
          steps: [
            { intent: "Phase 1 — Freeze inventory" },
            { intent: "Phase 2 — Encode path rules" },
            { intent: "Phase 3 — Migrate writers" },
            { intent: "Phase 4 — Delete shims" },
          ],
        },
        { id: "phase-verify", name: "Verify", dependencies: [] },
      ],
    });
    expect(block).toContain("M1[Phase 1: Freeze inventory]");
    expect(block).toContain("M2[Phase 2: Encode path rules]");
    expect(block).toContain("M5[Verify]");
    expect(block).toContain("M1 --> M2");
  });
});
