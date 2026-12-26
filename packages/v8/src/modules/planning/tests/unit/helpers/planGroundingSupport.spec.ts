import { describe, expect, it } from "vitest";

import { assessPlanGrounding } from "../../../helpers/assessPlanGrounding";
import { bindIdentityValues } from "../../../helpers/bindIdentityValues";
import { buildPlanMemoryFacts } from "../../../helpers/BuildPlanMemoryFacts";
import { checkCitedPaths } from "../../../helpers/checkCitedPaths";
import { cleanVerificationCommands } from "../../../helpers/cleanVerificationCommands";
import { extractDeclaredSymbols } from "../../../helpers/extractDeclaredSymbols";
import { extractImportPaths } from "../../../helpers/extractImportPaths";
import { fillStepMustRead } from "../../../helpers/fillStepMustRead";
import { filterPlanOutOfScope } from "../../../helpers/filterPlanOutOfScope";
import { filterStepWriteTargets } from "../../../helpers/filterStepWriteTargets";
import { groundOutputShape } from "../../../helpers/groundOutputShape";
import { inventoryObservedCorpus } from "../../../helpers/inventoryObservedCorpus";
import { sampleRecordValues } from "../../../helpers/sampleRecordValues";
import { extractCommandBehavior } from "../../../helpers/extractCommandBehavior";
import { impactReportsFromImports } from "../../../helpers/impactReportsFromImports";
import { selectPlanVerificationChecks } from "../../../helpers/selectPlanVerificationChecks";
import { attachPlanEvidenceFindings } from "../../../helpers/attachPlanEvidenceFindings";
import { attachStepSymbols } from "../../../helpers/attachStepSymbols";
import { filterPlanVerificationCommands } from "../../../helpers/filterPlanVerificationCommands";
import { preferEvidenceFindings } from "../../../helpers/preferEvidenceFindings";
import { selectDraftExcerpts } from "../../../helpers/selectDraftExcerpts";
import { PLANNING_SCHEMA_VERSION } from "../../../constants";
import type { PlanArtifact } from "../../../contracts";

const files = [
  {
    path: "cases/js/tasks/fullstack/todo-board/task.yaml",
    excerpt: [
      'id: "fullstack-todo-board"',
      'title: "Todo board with API and database"',
      'starter: "node"',
      'family: "fullstack"',
      'difficulty: "medium"',
      'language: "javascript"',
    ].join("\n"),
  },
  {
    path: "packages/runner/src/catalog.js",
    excerpt:
      'import { discoverTasks } from "./loader.js";\nexport function collectCatalog() { return { id, runId }; }',
  },
];

describe("plan grounding support", () => {
  it("samples records and binds identity values", () => {
    const records = sampleRecordValues(files);
    expect(records[0]?.fields.id).toBe("fullstack-todo-board");
    expect(bindIdentityValues(files).some((item) => item.value === "fullstack-todo-board")).toBe(
      true,
    );
  });

  it("samples data files first and keeps YAML arrays", () => {
    const records = sampleRecordValues([
      {
        path: "package.json",
        excerpt: '{ "name": "bench", "private": "yes", "type": "module" }',
      },
      {
        path: "cases/js/tasks/frontend/react/forms/todo-form/task.yaml",
        excerpt: [
          "id: frontend-todo-form-react",
          "runId: frontend-todo-form-react",
          "tags: [react, forms, medium]",
          "title: Todo form with validation",
        ].join("\n"),
      },
    ]);
    expect(records[0]?.path).toContain("todo-form");
    expect(records[0]?.fields.tags).toContain("react");
    expect(records[0]?.fields.runId).toBe("frontend-todo-form-react");
  });

  it("skips lockfiles and type-annotation values", () => {
    expect(
      sampleRecordValues([
        {
          path: "package-lock.json",
          excerpt: '{ "name": "billde", "lockfileVersion": 3, "packages": {} }',
        },
        {
          path: "config/profiles.ts",
          excerpt: "export type Profile = { name: string; id: string };",
        },
      ]),
    ).toEqual([]);
  });

  it("grounds invented output examples and keeps data excerpts", () => {
    const grounded = groundOutputShape(
      '{ "id": "todo-board", "title": "Todo board", "starter": "next-js" }',
      files,
    );
    expect(grounded).toContain("fullstack-todo-board");
    expect(grounded).toContain("Todo board with API and database");
    const placeholders = groundOutputShape(
      '{ "id": "t.runId", "runId": "t.runId", "tags": ["<tag>"], "title": "<string|null>" }',
      [
        {
          path: "cases/js/tasks/frontend/react/forms/todo-form/task.yaml",
          excerpt: [
            "id: frontend-todo-form-react",
            "title: Todo form with validation",
            "tags: [react, forms, medium]",
          ].join("\n"),
        },
      ],
    );
    expect(placeholders).toContain("frontend-todo-form-react");
    expect(placeholders).toContain("Todo form with validation");
    expect(placeholders).toContain('"react"');
    expect(placeholders).not.toContain("t.runId");
    expect(placeholders).not.toContain("<tag>");
    expect(
      selectDraftExcerpts([
        { path: "src/cli.js", reason: "read", excerpt: "export const cli = 1;" },
        {
          path: "cases/js/tasks/fullstack/todo-board/task.yaml",
          reason: "read",
          excerpt: 'id: "fullstack-todo-board"',
        },
      ]).some((item) => item.path.endsWith("task.yaml")),
    ).toBe(true);
  });

  it("inventories listings, imports, and declared symbols", () => {
    expect(
      inventoryObservedCorpus({
        filesRead: files,
        listings: [{ path: "cases/legacy", entries: ["js", "python"] }],
      }).some((fact) => fact.includes("cases/legacy")),
    ).toBe(true);
    expect(
      inventoryObservedCorpus({
        filesRead: files,
        searchHits: [
          { path: "cases/js/tasks/frontend/react/forms/todo-form/task.yaml" },
          { path: "cases/legacy/js/tasks/frontend/react/forms/login-form/task.yaml" },
        ],
      }).some((fact) => fact.includes("3 case records: 2 active and 1 legacy")),
    ).toBe(true);
    expect(extractImportPaths("packages/runner/src/catalog.js", files[1]!.excerpt!)).toContain(
      "packages/runner/src/loader.js",
    );
    expect(extractDeclaredSymbols(files[1]!.excerpt!)).toContain("collectCatalog");
  });

  it("cleans command prose, write targets, and planning-pass scope", () => {
    expect(
      cleanVerificationCommands([
        "pnpm test passes",
        "pnpm catalog",
        "npm run",
        "not a command",
      ]),
    ).toEqual(["pnpm test", "pnpm catalog"]);
    expect(
      filterStepWriteTargets(
        ["README.md", "cases/js/tasks/fullstack/todo-board/task.yaml"],
        "Update README.md with the canonical grammar",
      ),
    ).toEqual([
      "README.md",
      "cases/js/tasks/fullstack/todo-board/task.yaml",
    ]);
    expect(
      filterPlanOutOfScope([
        "Implementing the flag or tests in this planning pass.",
        "Leave the HTML browser unchanged.",
      ]),
    ).toEqual(["Leave the HTML browser unchanged."]);
  });

  it("rejects invented flags and unobserved cited paths", () => {
    const result = assessPlanGrounding(
      {
        objective: "Canonicalize layout",
        findings: ["login-form lives at cases/js/tasks/frontend/react/forms/login-form"],
        outputShape: '{ "id": "todo-board" }',
        verificationCommands: ["pnpm case:new --dryRun"],
        steps: [
          {
            phaseHint: "change",
            intent: "Freeze identity",
            actionSummary: "Add parseCasePath",
            targetRefs: ["packages/runner/src/paths.js"],
            expectedOutcome: "Parser exists",
          },
        ],
      },
      {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Canonicalize layout",
        filesRead: [
          {
            path: "packages/runner/src/case-new.js",
            reason: "discovery_tool_read",
            excerpt: 'case "cases": flags include --ecosystem and --slug',
          },
          ...files.map((file) => ({ ...file, reason: "discovery_tool_read" })),
        ],
        listings: [
          {
            path: "cases/legacy/js/tasks/frontend/react/forms",
            entries: ["login-form"],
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
      expect.arrayContaining(["draft_invented_flag", "draft_identity_ungrounded"]),
    );
    expect(
      checkCitedPaths(
        "cases/js/tasks/frontend/react/forms/login-form",
        ["cases/legacy/js/tasks/frontend/react/forms/login-form"],
      ),
    ).toContain("cases/js/tasks/frontend/react/forms/login-form");
  });

  it("fills mustRead from imports and writes plan memory facts", () => {
    const plan = fillStepMustRead(samplePlan(), [
      {
        path: "packages/runner/src/catalog.js",
        excerpt: 'import { discoverTasks } from "./loader.js";',
      },
      { path: "packages/runner/src/loader.js", excerpt: "export function discoverTasks() {}" },
    ]);
    expect(plan.phases[0]?.steps[0]?.mustRead).toContain(
      "packages/runner/src/loader.js",
    );
    const facts = buildPlanMemoryFacts(samplePlan(), {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Add JSON inventory",
      filesRead: files.map((file) => ({ ...file, reason: "discovery_tool_read" })),
      targets: [],
      proposedChangeSurfaces: [],
      discoveredConstraints: [],
      verificationHints: [],
      openQuestions: [],
      confidence: "medium",
      observedFacts: ["catalog emits id"],
    });
    expect(facts[0]?.content.startsWith("plan:")).toBe(true);
    expect(facts[0]?.tags).toContain("repository_note");
    expect(facts.some((fact) => fact.content.includes("catalog emits id"))).toBe(false);
    expect(facts.some((fact) => fact.content.includes("packages/runner/src/catalog.js"))).toBe(
      true,
    );
    expect(facts.some((fact) => fact.claimKey?.startsWith("plan:write:"))).toBe(false);
  });

  it("records command behavior, import impact, and verification checks", () => {
    expect(
      extractCommandBehavior(
        "packages/runner/src/cli.js",
        "if (flags.json) process.stdout.write(JSON.stringify(rows));",
      )[0],
    ).toContain("JSON.stringify");
    expect(
      impactReportsFromImports([
        {
          path: "packages/runner/src/catalog.js",
          reason: "discovery_tool_read",
          excerpt: 'import { discoverTasks } from "./loader.js";',
        },
      ])[0]?.mustRead,
    ).toContain("packages/runner/src/loader.js");
    expect(
      selectPlanVerificationChecks({
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Add JSON inventory",
        filesRead: files.map((file) => ({ ...file, reason: "discovery_tool_read" })),
        targets: [],
        proposedChangeSurfaces: [],
        discoveredConstraints: [],
        verificationHints: [{ kind: "test", command: "pnpm test", reason: "declared" }],
        openQuestions: [],
        confidence: "medium",
      }),
    ).toContain("test");
    expect(
      attachPlanEvidenceFindings(samplePlan(), {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Add JSON inventory",
        filesRead: [],
        targets: [],
        proposedChangeSurfaces: [],
        discoveredConstraints: [],
        verificationHints: [],
        openQuestions: [],
        confidence: "medium",
        observedFacts: ["Inventory cases/legacy: 2 entries (js, python)"],
      }).findings ?? [],
    ).not.toContain("Inventory cases/legacy: 2 entries (js, python)");
  });

  it("keeps findings on repository evidence and drops mutating commands", () => {
    expect(
      preferEvidenceFindings(
        [
          "package.json declares script bench: node bench.js",
          "cases/js/tasks/frontend/react/forms/todo-form/task.yaml id=frontend-todo-form-react",
        ],
        ["Layout still mixes active and legacy cases"],
      )[0],
    ).toBe("Layout still mixes active and legacy cases");
    expect(
      preferEvidenceFindings(
        [
          "package-lock.json name=billde",
          "config/profiles.ts name=string;",
          "Inventory cases/legacy: 2 entries (js, python)",
        ],
        ["Keep the current runner"],
      ),
    ).toEqual(["Keep the current runner"]);
    expect(
      filterPlanVerificationCommands(
        ["pnpm cases", "pnpm bench", "pnpm case:new", "pnpm case:new --open", "pnpm cases --open"],
        "Canonicalize layout",
      ),
    ).toEqual(["pnpm cases"]);
    const symbolic = attachStepSymbols(samplePlan(), [
      {
        path: "packages/runner/src/catalog.js",
        excerpt: "export function collectCatalog() {}\nconst i = 0;\nconst dir = 1;",
        symbols: ["i", "dir", "collectCatalog"],
      },
    ]);
    expect(symbolic.phases[0]?.steps[0]?.symbols).toEqual(["collectCatalog"]);
  });
});

function samplePlan(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Add JSON inventory",
    findings: ["catalog emits id"],
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "module",
      risk: "low",
      clarity: "clear",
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
            intent: "Update the catalog",
            targetRefs: ["packages/runner/src/catalog.js"],
            actionSummary: "Extract collectCatalog",
            expectedOutcome: "Mapper exists",
            riskLevel: "low",
          },
        ],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: ["pnpm test"] },
    approvalRequired: false,
    processHintsApplied: [],
  };
}
