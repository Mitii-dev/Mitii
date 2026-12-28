import { describe, expect, it } from "vitest";

import { selectVerificationPolicy } from "../../helpers/verify";

const EXECUTE_DEFAULT = {
  required: true,
  minimumEvidence: ["diagnostics", "diff_review"],
  checks: ["diagnostics", "diff_review"],
  allowUnavailable: true,
  onFailure: "retry" as const,
};

const withTests = [
  {
    id: ".",
    scripts: { build: "vite build", test: "vitest run" },
    testRoots: ["tests"],
  },
];

function select(params: {
  changedPaths: string[];
  catalogProjects?: Parameters<typeof selectVerificationPolicy>[0]["catalogProjects"];
  checks?: string[];
}) {
  return selectVerificationPolicy({
    runId: "r",
    route: "execute",
    verification: {
      ...EXECUTE_DEFAULT,
      ...(params.checks ? { checks: params.checks } : {}),
    },
    changedPaths: params.changedPaths,
    catalogProjects: params.catalogProjects,
  });
}

describe("selectVerificationPolicy: change class requires tests", () => {
  it("adds tests to the execute baseline when code changed and the workspace has tests", () => {
    const result = select({
      changedPaths: ["src/api/cart.js", "src/auth/AuthContext.jsx"],
      catalogProjects: withTests,
    });
    expect(result.request?.checks).toEqual(["diagnostics", "tests", "diff_review"]);
    expect(result.reasonCodes).toContain("verify_select_class_requires_tests");
  });

  it("adds nothing without a catalog", () => {
    const result = select({ changedPaths: ["src/a.js"] });
    expect(result.request?.checks).toEqual(["diagnostics", "diff_review"]);
    expect(result.reasonCodes).not.toContain("verify_select_class_requires_tests");
  });

  it("adds nothing when no test folder exists", () => {
    const result = select({
      changedPaths: ["src/a.js"],
      catalogProjects: [{ id: ".", scripts: { test: "vitest run" }, testRoots: [] }],
    });
    expect(result.request?.checks).not.toContain("tests");
  });

  it("adds nothing for a placeholder test script", () => {
    const result = select({
      changedPaths: ["src/a.js"],
      catalogProjects: [
        {
          id: ".",
          scripts: { test: 'echo "Error: no test specified" && exit 1' },
          testRoots: ["tests"],
        },
      ],
    });
    expect(result.request?.checks).not.toContain("tests");
  });

  it("adds nothing when the only test script runs a browser suite", () => {
    const result = select({
      changedPaths: ["src/a.js"],
      catalogProjects: [
        { id: ".", scripts: { test: "wdio run wdio.conf.ts" }, testRoots: ["test"] },
      ],
    });
    expect(result.request?.checks).not.toContain("tests");
  });

  it("keeps docs-only changes light", () => {
    const result = select({ changedPaths: ["README.md"], catalogProjects: withTests });
    expect(result.request?.checks).not.toContain("tests");
  });

  it("does not duplicate an explicit tests check", () => {
    const result = select({
      changedPaths: ["src/a.js"],
      catalogProjects: withTests,
      checks: ["diagnostics", "tests"],
    });
    expect(result.request?.checks).toEqual(["diagnostics", "tests", "diff_review"]);
    expect(result.reasonCodes).not.toContain("verify_select_class_requires_tests");
  });

  it("finds tests in any workspace member", () => {
    const result = select({
      changedPaths: ["packages/lib/src/a.ts"],
      catalogProjects: [
        { id: ".", scripts: { build: "tsc -b" }, testRoots: [] },
        { id: "packages/lib", scripts: { "test:unit": "vitest run" }, testRoots: ["packages/lib/test"] },
      ],
    });
    expect(result.request?.checks).toContain("tests");
  });
});
