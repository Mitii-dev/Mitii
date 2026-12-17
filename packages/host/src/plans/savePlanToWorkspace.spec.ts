import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { savePlanToWorkspace } from "./savePlanToWorkspace.js";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

function samplePlan(objective: string) {
  return {
    schemaVersion: 1 as const,
    objective,
    findings: [],
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "module",
      risk: "low" as const,
      clarity: "clear",
      complexity: "simple",
      changeImpact: ["code" as const],
    },
    phases: [
      {
        id: "phase-1",
        name: "Change",
        purpose: "Ship",
        steps: [
          {
            id: "step-1",
            intent: "Write the feature",
            targetRefs: ["notes/create.ts"],
            actionSummary: "Add create",
            expectedOutcome: "Works",
            riskLevel: "low" as const,
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: [] },
    approvalRequired: false,
    processHintsApplied: [],
  };
}

describe("savePlanToWorkspace", () => {
  it("writes JSON + markdown under .mitii/plans", () => {
    const root = mkdtempSync(join(tmpdir(), "mitii-plan-"));
    roots.push(root);
    const saved = savePlanToWorkspace({
      workspaceRoot: root,
      plan: samplePlan("Add notes"),
      source: "plan_mode",
      id: "abc123",
      now: new Date("2026-01-15T12:00:00"),
    });
    expect(saved.relativePath).toMatch(/^\.mitii\/plans\/.+\.json$/);
    expect(saved.markdownRelativePath).toMatch(/^\.mitii\/plans\/.+\.md$/);
    const md = readFileSync(saved.markdownPath, "utf8");
    expect(md).toContain("# Add notes");
    expect(md).toContain("Write the feature");
    expect(md).not.toContain("## Flow");
  });

  it("overwrites the same paths when refining via existingMarkdownRelativePath", () => {
    const root = mkdtempSync(join(tmpdir(), "mitii-plan-"));
    roots.push(root);
    const first = savePlanToWorkspace({
      workspaceRoot: root,
      plan: samplePlan("Add notes"),
      source: "plan_mode",
      id: "abc123",
      now: new Date("2026-01-15T12:00:00"),
    });
    const second = savePlanToWorkspace({
      workspaceRoot: root,
      plan: samplePlan("Add notes and edit"),
      source: "plan_mode",
      existingMarkdownRelativePath: first.markdownRelativePath,
    });
    expect(second.markdownRelativePath).toBe(first.markdownRelativePath);
    expect(second.relativePath).toBe(first.relativePath);
    const md = readFileSync(second.markdownPath, "utf8");
    expect(md).toContain("# Add notes and edit");
  });

  it("normalizes Windows-style existingMarkdownRelativePath when refining", () => {
    const root = mkdtempSync(join(tmpdir(), "mitii-plan-"));
    roots.push(root);
    const first = savePlanToWorkspace({
      workspaceRoot: root,
      plan: samplePlan("Add notes"),
      source: "plan_mode",
      id: "abc123",
      now: new Date("2026-01-15T12:00:00"),
    });
    const second = savePlanToWorkspace({
      workspaceRoot: root,
      plan: samplePlan("Add notes and edit"),
      source: "plan_mode",
      existingMarkdownRelativePath: first.markdownRelativePath.replace(/\//g, "\\"),
    });
    expect(second.markdownRelativePath).toBe(first.markdownRelativePath);
    expect(second.relativePath).toBe(first.relativePath);
  });

  it("mints a new file when the next objective is a different plan", () => {
    const root = mkdtempSync(join(tmpdir(), "mitii-plan-"));
    roots.push(root);
    const first = savePlanToWorkspace({
      workspaceRoot: root,
      plan: samplePlan("Canonicalize the case layout"),
      source: "plan_mode",
      id: "abc123",
      now: new Date("2026-01-15T12:00:00"),
    });
    const second = savePlanToWorkspace({
      workspaceRoot: root,
      plan: samplePlan("Add a JSON inventory command"),
      source: "plan_mode",
      id: "def456",
      now: new Date("2026-01-15T12:05:00"),
      existingMarkdownRelativePath: first.markdownRelativePath,
    });
    expect(second.markdownRelativePath).not.toBe(first.markdownRelativePath);
    expect(readFileSync(first.markdownPath, "utf8")).toContain(
      "# Canonicalize the case layout",
    );
    expect(readFileSync(second.markdownPath, "utf8")).toContain(
      "# Add a JSON inventory command",
    );
  });
});
