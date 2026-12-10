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

  it("omits a linear flowchart when dependencies are empty", () => {
    expect(
      buildPlanPhaseMermaid({
        phases: [
          { id: "p1", name: "Discover", dependencies: [] },
          { id: "p2", name: "Change", dependencies: [] },
          { id: "p3", name: "Verify", dependencies: [] },
        ],
      }),
    ).toBeUndefined();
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

  it("prefers authored branched flowMermaid over phase names", () => {
    const block = buildPlanPhaseMermaid({
      flowMermaid: "flowchart TD\n  A[discover] --> B{ready}\n  B --> C[load]\n  B --> D[fail]",
      phases: [
        { id: "phase-change", name: "Change", dependencies: [] },
        { id: "phase-verify", name: "Verify", dependencies: [] },
      ],
    });
    expect(block).toContain("A[discover]");
    expect(block).toContain("B{ready}");
    expect(block).not.toContain("P1[Change]");
  });

  it("omits authored linear flowMermaid", () => {
    expect(
      buildPlanPhaseMermaid({
        flowMermaid: "flowchart LR\n  A[discover] --> B[load]",
        phases: [{ id: "phase-change", name: "Change", dependencies: [] }],
      }),
    ).toBeUndefined();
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
    expect(block).toBeUndefined();
  });
});
