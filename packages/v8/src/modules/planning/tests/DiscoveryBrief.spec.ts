import { describe, expect, it } from "vitest";

import {
  PLANNING_SCHEMA_VERSION,
  PlanningPipeline,
  compileDiscoveryBrief,
  discoveryBriefSchema,
  discoveryObservationSchema,
} from "../index";

describe("DiscoveryBrief contract", () => {
  it("accepts a generic evidence brief and rejects mutable task state", () => {
    const brief = discoveryBriefSchema.parse({
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Add a retry wrapper around the payment client",
      filesRead: [
        {
          path: "src/payments/client.ts",
          reason: "Entrypoint for outbound payment calls",
          symbols: ["createCharge"],
        },
      ],
      targets: [
        {
          kind: "file",
          value: "src/payments/client.ts",
          reason: "Observed call site",
          explicit: false,
        },
      ],
      proposedChangeSurfaces: [
        {
          path: "src/payments/client.ts",
          actionHint: "Change",
          riskLevel: "medium",
          evidence: "Retries are missing around createCharge",
        },
      ],
      discoveredConstraints: ["Keep existing error mapping"],
      verificationHints: [
        { kind: "test", reason: "Nearby client test covers success path" },
      ],
      openQuestions: [],
      confidence: "high",
    });
    expect(brief.schemaVersion).toBe(1);
    expect(brief.filesRead[0]?.path).toBe("src/payments/client.ts");
    expect(
      discoveryBriefSchema.safeParse({
        ...brief,
        items: [{ id: "todo", status: "active" }],
      }).success,
    ).toBe(false);
  });

  it("compiles observations into concrete surfaces and low-confidence questions", () => {
    const compiled = compileDiscoveryBrief(
      discoveryObservationSchema.parse({
        schemaVersion: 1,
        objective: "Add a retry wrapper around the payment client",
        filesRead: [
          {
            path: "src/payments/client.ts",
            reason: "Read payment client",
          },
          {
            path: "src/payments/retry.ts",
            reason: "Read retry helper",
          },
          {
            path: "src/payments/client.test.ts",
            reason: "Read nearby test",
          },
        ],
        searchHits: [
          { path: "src/payments/client.ts", reason: "Matched createCharge" },
        ],
        constraints: ["Keep existing error mapping"],
      }),
    );
    expect(compiled.proposedChangeSurfaces.map((item) => item.path)).toEqual([
      "src/payments/client.ts",
      "src/payments/retry.ts",
    ]);
    expect(compiled.verificationHints.some((hint) => hint.kind === "test")).toBe(
      true,
    );
    expect(compiled.confidence).toBe("high");

    const empty = compileDiscoveryBrief({
      schemaVersion: 1,
      objective: "Investigate the request",
    });
    expect(empty.confidence).toBe("low");
    expect(empty.proposedChangeSurfaces).toEqual([]);
    expect(empty.openQuestions.length).toBeGreaterThan(0);
  });

  it("keeps sampled records when file reads exceed the observation cap", () => {
    const filesRead = [
      ...Array.from({ length: 42 }, (_, index) => ({
        path: `src/generated/file-${index + 1}.ts`,
        reason: "discovery_tool_read",
        excerpt: `export const value${index + 1} = ${index + 1};`,
      })),
      {
        path: "cases/js/tasks/frontend/react/forms/todo-form/task.yaml",
        reason: "discovery_sample_read",
        excerpt: "id: frontend-todo-form-react\ntitle: Todo form with validation",
      },
    ];
    const compiled = compileDiscoveryBrief({
      schemaVersion: 1,
      objective: "Canonicalize case layout",
      filesRead,
    });
    expect(compiled.filesRead.length).toBeLessThanOrEqual(40);
    expect(
      compiled.filesRead.some((file) => file.path.endsWith("todo-form/task.yaml")),
    ).toBe(true);
  });

  it("clamps oversized objectives instead of throwing too_big", () => {
    const compiled = compileDiscoveryBrief({
      schemaVersion: 1,
      objective: `Plan a large change. ${"detail ".repeat(400)}`,
    });
    expect(compiled.objective.length).toBeLessThanOrEqual(1_000);
  });

  it("does not treat config-only reads as high-confidence change surfaces", () => {
    const compiled = compileDiscoveryBrief({
      schemaVersion: 1,
      objective: "Fix all the ts erros in this package",
      filesRead: [
        { path: "packages/mui-builder/package.json", reason: "Read package manifest" },
        { path: "packages/mui-builder/tsconfig.json", reason: "Read tsconfig" },
      ],
    });
    expect(compiled.proposedChangeSurfaces).toEqual([]);
    expect(compiled.confidence).toBe("low");
    expect(compiled.openQuestions.length).toBeGreaterThan(0);
  });

  it("treats read project config modules as change surfaces", () => {
    const compiled = compileDiscoveryBrief({
      schemaVersion: 1,
      objective: "Add headless Chrome args to desktop tests",
      filesRead: [
        {
          path: "test/shared/config/testConfig.ts",
          reason: "Preferred seed path",
        },
        {
          path: "wdio.desktop.conf.ts",
          reason: "Preferred seed path",
        },
      ],
    });
    expect(compiled.proposedChangeSurfaces.map((item) => item.path)).toEqual([
      "test/shared/config/testConfig.ts",
      "wdio.desktop.conf.ts",
    ]);
    expect(compiled.confidence).toBe("high");
  });

  it("does not promote sampled data files into change surfaces", () => {
    const compiled = compileDiscoveryBrief({
      schemaVersion: 1,
      objective: "Add a loopback helper to the plan package",
      filesRead: [
        { path: "packages/plan/src/version.js", reason: "discovery_tool_read" },
        { path: "runner.config.json", reason: "discovery_sample_read" },
        {
          path: "cases/js/tasks/backend/http/notes-api/task.yaml",
          reason: "discovery_sample_read",
        },
      ],
    });
    expect(compiled.proposedChangeSurfaces.map((item) => item.path)).toEqual([
      "packages/plan/src/version.js",
    ]);
  });

  it("keeps a sampled file when the ask named it", () => {
    const compiled = compileDiscoveryBrief({
      schemaVersion: 1,
      objective: "Bump timeoutSec in runner.config.json",
      filesRead: [{ path: "runner.config.json", reason: "discovery_sample_read" }],
      explicitTargets: [
        {
          kind: "file",
          value: "runner.config.json",
          reason: "Named in ask",
          explicit: true,
        },
      ],
    });
    expect(compiled.proposedChangeSurfaces.map((item) => item.path)).toEqual([
      "runner.config.json",
    ]);
  });

  it("does not promote discovery_root_peek files into change surfaces", () => {
    const compiled = compileDiscoveryBrief({
      schemaVersion: 1,
      objective: "Notes UI in src/App.jsx with Vitest",
      filesRead: [
        { path: "src/App.jsx", reason: "discovery_tool_read" },
        { path: "CONTRIBUTING.md", reason: "discovery_root_peek" },
        { path: "README.md", reason: "discovery_root_peek" },
        {
          path: "scripts/data/react-core-cases.mjs",
          reason: "discovery_root_glob",
        },
      ],
      explicitTargets: [
        {
          kind: "file",
          value: "src/App.jsx",
          reason: "Named in ask",
          explicit: true,
        },
      ],
    });
    expect(compiled.proposedChangeSurfaces.map((item) => item.path)).toEqual([
      "src/App.jsx",
    ]);
  });

  it("remaps scaffold template surfaces onto the target package", () => {
    const compiled = compileDiscoveryBrief({
      schemaVersion: 1,
      objective:
        "Create package mui-builder like formik-form-builder with the same public API",
      filesRead: [
        {
          path: "packages/formik-form-builder/src/index.ts",
          reason: "Template entry",
        },
        {
          path: "packages/formik-form-builder/src/Form.tsx",
          reason: "Template form",
        },
      ],
      explicitTargets: [
        {
          kind: "folder",
          value: "packages/mui-builder",
          reason: "Requested package",
          explicit: true,
        },
      ],
    });
    expect(compiled.proposedChangeSurfaces.map((item) => item.path)).toEqual([
      "packages/mui-builder/src/index.ts",
      "packages/mui-builder/src/Form.tsx",
    ]);
  });

  it("keeps package manifests as surfaces for package port asks", () => {
    const compiled = compileDiscoveryBrief({
      schemaVersion: 1,
      objective:
        "Create packages/mui-builder as a full port of packages/formik-form-builder",
      filesRead: [
        {
          path: "packages/formik-form-builder/package.json",
          reason: "Template package manifest",
        },
      ],
      searchHits: [
        {
          path: "packages/formik-form-builder/tsconfig.json",
          reason: "Template TypeScript config",
        },
        {
          path: "packages/formik-form-builder/src/index.ts",
          reason: "Template package entry",
        },
      ],
      explicitTargets: [
        {
          kind: "folder",
          value: "packages/mui-builder",
          reason: "Requested package",
          explicit: true,
        },
      ],
    });

    expect(compiled.proposedChangeSurfaces.map((item) => item.path)).toEqual([
      "packages/mui-builder/package.json",
      "packages/mui-builder/tsconfig.json",
      "packages/mui-builder/src/index.ts",
    ]);
  });

  it("retains up to sixteen package port surfaces for execution planning", () => {
    const files = Array.from(
      { length: 20 },
      (_, index) => `packages/formik-form-builder/src/file-${index + 1}.ts`,
    );
    const compiled = compileDiscoveryBrief({
      schemaVersion: 1,
      objective:
        "Create packages/mui-builder as a full port of packages/formik-form-builder",
      filesRead: [
        {
          path: "packages/formik-form-builder/src/index.ts",
          reason: "Template entry",
        },
      ],
      searchHits: files.map((path) => ({
        path,
        reason: "Template package file",
      })),
      explicitTargets: [
        {
          kind: "folder",
          value: "packages/mui-builder",
          reason: "Requested package",
          explicit: true,
        },
      ],
    });

    expect(compiled.proposedChangeSurfaces).toHaveLength(16);
    expect(compiled.proposedChangeSurfaces[0]?.path).toBe(
      "packages/mui-builder/src/index.ts",
    );
    expect(compiled.proposedChangeSurfaces.at(-1)?.path).toBe(
      "packages/mui-builder/src/file-15.ts",
    );
  });

  it("exposes compileDiscovery on the Planning facade", () => {
    const pipeline = new PlanningPipeline();
    const brief = pipeline.compileDiscovery({
      schemaVersion: 1,
      objective: "Inspect config loading",
      filesRead: [
        { path: "src/config/load.ts", reason: "Config loader" },
      ],
    });
    expect(discoveryBriefSchema.parse(brief).targets[0]?.value).toBe(
      "src/config/load.ts",
    );
  });
});
