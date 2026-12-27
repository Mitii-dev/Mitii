import { describe, expect, it } from "vitest";

import { assessPlanGrounding } from "../../../helpers/assessPlanGrounding";
import { collectObservedFacts } from "../../../helpers/collectObservedFacts";
import { compileDiscoveryBrief } from "../../../helpers/CompileDiscoveryBrief";
import { extractDeclaredCommands } from "../../../helpers/extractDeclaredCommands";
import { extractIdentityFields } from "../../../helpers/extractIdentityFields";
import { extractPackageScripts } from "../../../helpers/extractPackageScripts";
import { extractRecordFields } from "../../../helpers/extractRecordFields";
import { fillStepMustRead } from "../../../helpers/fillStepMustRead";
import { filterDiscoveryChangeSurfaces } from "../../../helpers/filterDiscoveryChangeSurfaces";
import { filterGenericOpenQuestions } from "../../../helpers/filterGenericOpenQuestions";
import { filterPlanOutOfScope } from "../../../helpers/filterPlanOutOfScope";
import { inspectPackageScripts } from "../../../helpers/inspectPackageScripts";
import { listObservedTests } from "../../../helpers/listObservedTests";
import { preferDeclaredVerificationCommands } from "../../../helpers/preferDeclaredVerificationCommands";
import { retainDiscoveryExcerpt } from "../../../helpers/retainDiscoveryExcerpt";
import { reviseGroundedDimensions } from "../../../helpers/reviseGroundedDimensions";
import { selectDraftExcerpts } from "../../../helpers/selectDraftExcerpts";
import { PLANNING_SCHEMA_VERSION } from "../../../constants";
import type { PlanArtifact, PlanningParsedInput } from "../../../contracts";

describe("discovery evidence helpers", () => {
  it("keeps the head and tail of a long excerpt", () => {
    const text = `${"A".repeat(3_000)}${"B".repeat(3_000)}`;
    const excerpt = retainDiscoveryExcerpt(undefined, text);
    expect(excerpt.length).toBeLessThanOrEqual(4_000);
    expect(excerpt.startsWith("A")).toBe(true);
    expect(excerpt.endsWith("B")).toBe(true);
  });

  it("extracts declared scripts, commands, flags, and identity fields", () => {
    const scripts = extractPackageScripts(
      "package.json",
      `{ "scripts": { "test": "vitest run", "cases": "node cli.js cases" } }`,
    );
    expect(scripts.map((item) => item.name)).toEqual(["test", "cases"]);
    const declared = extractDeclaredCommands(
      `switch (name) { case "cases": break; }\nif (args.includes("--json")) {}`,
    );
    expect(declared.commands).toContain("cases");
    expect(declared.flags).toContain("--json");
    const fields = extractRecordFields(
      "return { count, tasks, errors, id, runId };",
    );
    expect(fields).toEqual(expect.arrayContaining(["count", "tasks", "id"]));
    expect(extractIdentityFields(fields)).toEqual(["id", "runId"]);
  });

  it("collects facts, listings, and nearby tests from excerpts", () => {
    const filesRead = [
      {
        path: "package.json",
        reason: "discovery_tool_read",
        excerpt: `{ "scripts": { "test": "vitest run" } }`,
      },
      {
        path: "src/cli.js",
        reason: "discovery_tool_read",
        excerpt: `case "cases": return { id, runId, title };`,
      },
    ];
    const listings = [{ path: "src", entries: ["cli.js", "cli.test.js"] }];
    expect(listObservedTests({ filesRead, listings })).toContain(
      "src/cli.test.js",
    );
    const facts = collectObservedFacts({ filesRead, listings });
    expect(facts.some((fact) => fact.includes("script test"))).toBe(true);
    expect(facts.some((fact) => fact.includes("cases"))).toBe(true);
    expect(inspectPackageScripts(filesRead)).toContain("test: vitest run");
    expect(selectDraftExcerpts(filesRead)).toHaveLength(2);
  });

  it("compiles excerpts and observed facts into the discovery brief", () => {
    const brief = compileDiscoveryBrief({
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Add a JSON inventory command",
      filesRead: [
        {
          path: "src/cli.js",
          reason: "discovery_tool_read",
          excerpt: `case "cases": return { id, title };`,
        },
        {
          path: "src/catalog.js",
          reason: "discovery_tool_read",
          excerpt: "export function collectCatalog() { return { id, runId }; }",
        },
      ],
      listings: [{ path: "src", entries: ["cli.js", "cli.test.js"] }],
    });
    expect(brief.filesRead[0]?.excerpt).toContain("cases");
    expect(brief.observedFacts?.some((fact) => fact.includes("cases"))).toBe(
      true,
    );
    expect(brief.listings?.[0]?.entries).toContain("cli.test.js");
  });

  it("rejects a grounded draft that defers observed contracts", () => {
    const result = assessPlanGrounding(
      {
        objective: "Add JSON inventory",
        findings: ["The command appears to emit records"],
        outputShape: "{ count, tasks }",
        verificationCommands: ["node cli.js --json"],
        steps: [
          {
            phaseHint: "change",
            intent: "Add JSON output",
            actionSummary: "Figure out later which fields to emit",
            targetRefs: ["src/cli.js"],
            expectedOutcome: "JSON is printed",
          },
        ],
      },
      {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Add JSON inventory",
        filesRead: [
          {
            path: "src/cli.js",
            reason: "discovery_tool_read",
            excerpt: `case "cases": return { id, tasks, count };`,
          },
        ],
        targets: [],
        proposedChangeSurfaces: [],
        discoveredConstraints: [],
        verificationHints: [],
        openQuestions: [],
        confidence: "medium",
      },
    );
    expect(result.ok).toBe(false);
    expect(result.reasonCodes).toEqual(
      expect.arrayContaining([
        "draft_deferred_decision",
        "draft_missing_declared_command",
        "draft_output_shape_ungrounded",
      ]),
    );
  });

  it("drops generic questions, mode-only scope, glob surfaces, and fills reads", () => {
    expect(
      filterGenericOpenQuestions(
        [
          "Which outcome is in scope for this turn, and what should remain unchanged?",
          "Which modules or packages are in scope if the change should not span the whole workspace?",
          "Should JSON include errors?",
        ],
        true,
      ),
    ).toEqual(["Should JSON include errors?"]);
    expect(
      filterPlanOutOfScope([
        "Implementing the planned changes.",
        "Leave the HTML browser unchanged.",
      ]),
    ).toEqual(["Leave the HTML browser unchanged."]);
    expect(
      filterDiscoveryChangeSurfaces(
        [
          {
            path: "src/**/*.js",
            actionHint: "Edit",
            riskLevel: "low",
            evidence: "glob",
          },
          {
            path: "src/cli.js",
            actionHint: "Edit",
            riskLevel: "low",
            evidence: "read",
          },
          {
            path: "packages/mui-builder/src/index.ts",
            actionHint: "Edit",
            riskLevel: "low",
            evidence: "remap",
          },
        ],
        [{ path: "src/cli.js" }],
      ).map((item) => item.path),
    ).toEqual(["src/cli.js", "packages/mui-builder/src/index.ts"]);

    const named = samplePlan();
    named.phases[0]!.steps[0]!.actionSummary = "Add JSON output using catalog.js";
    const plan = fillStepMustRead(named, [
      { path: "src/cli.js" },
      { path: "src/catalog.js" },
    ]);
    expect(plan.phases[0]?.steps[0]?.mustRead).toContain("src/catalog.js");
    const unnamed = fillStepMustRead(samplePlan(), [
      { path: "src/cli.js" },
      { path: "src/catalog.js" },
      { path: "src/version.js" },
    ]);
    expect(unnamed.phases[0]?.steps[0]?.mustRead ?? []).not.toContain(
      "src/version.js",
    );
  });

  it("prefers declared scripts and revises grounded dimensions", () => {
    const nestedBrief = (extra: Array<{ path: string; reason: string }>) => ({
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Add tests",
      filesRead: [
        {
          path: "src/package.json",
          reason: "discovery_tool_read",
          excerpt: `{ "scripts": { "test": "vitest run" } }`,
        },
        ...extra,
      ],
      targets: [],
      proposedChangeSurfaces: [],
      discoveredConstraints: [],
      verificationHints: [],
      openQuestions: [],
      confidence: "medium" as const,
    });
    const commands = preferDeclaredVerificationCommands(
      ["pnpm --dir src test"],
      nestedBrief([{ path: "pnpm-lock.yaml", reason: "discovery_root_peek" }]),
    );
    expect(commands).toContain("pnpm --dir src test");
    expect(
      preferDeclaredVerificationCommands(["pnpm --dir src test"], nestedBrief([])),
    ).toContain("npm --prefix src run test");

    const npmCommands = preferDeclaredVerificationCommands([], {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Add tests",
      filesRead: [
        {
          path: "package.json",
          reason: "discovery_tool_read",
          excerpt: `{ "scripts": { "desktop:test": "wdio" } }`,
        },
        { path: "package-lock.json", reason: "discovery_root_peek" },
      ],
      targets: [],
      proposedChangeSurfaces: [],
      discoveredConstraints: [],
      verificationHints: [],
      openQuestions: [],
      confidence: "medium",
    });
    expect(npmCommands).toContain("npm run desktop:test");
    expect(npmCommands.some((command) => command.startsWith("pnpm "))).toBe(
      false,
    );

    const revised = reviseGroundedDimensions(samplePlan(), {
      discoveryBrief: {
        confidence: "high",
        filesRead: [{ path: "src/cli.js" }, { path: "src/catalog.js" }],
        proposedChangeSurfaces: [{ path: "src/cli.js" }],
      },
    } as PlanningParsedInput);
    expect(revised.dimensions.scope).toBe("module");
    expect(revised.dimensions.clarity).toBe("clear");
  });
});

function samplePlan(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Add JSON inventory",
    findings: [],
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "unknown",
      risk: "low",
      clarity: "partially_clear",
      complexity: "simple",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-1",
        name: "Change",
        purpose: "Ship",
        dependencies: [],
        successCriteria: [],
        steps: [
          {
            id: "step-1",
            intent: "Update the CLI",
            targetRefs: ["src/cli.js"],
            actionSummary: "Add JSON output",
            expectedOutcome: "JSON prints",
            riskLevel: "low",
          },
        ],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: [] },
    approvalRequired: false,
    processHintsApplied: [],
  };
}
