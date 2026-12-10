import { describe, expect, it } from "vitest";

import {
  remapScaffoldChangeSurfaces,
  resolveScaffoldPackageMapping,
} from "../../helpers/remapScaffoldChangeSurfaces";

describe("resolveScaffoldPackageMapping", () => {
  it("maps create X like Y to package prefixes", () => {
    expect(
      resolveScaffoldPackageMapping({
        objective:
          "Create a package mui-builder like formik-form-builder with the same structure",
      }),
    ).toEqual({
      sourcePrefix: "packages/formik-form-builder",
      targetPrefix: "packages/mui-builder",
    });
  });

  it("maps full-port phrasing onto target and template packages", () => {
    expect(
      resolveScaffoldPackageMapping({
        objective:
          "Create packages/mui-builder as a full port of packages/formik-form-builder, but with MUI Material instead of Joy.",
      }),
    ).toEqual({
      sourcePrefix: "packages/formik-form-builder",
      targetPrefix: "packages/mui-builder",
    });
  });

  it("returns undefined for ordinary bugfix asks", () => {
    expect(
      resolveScaffoldPackageMapping({
        objective: "Fix the null crash in LoginForm.tsx",
        filesRead: [{ path: "src/LoginForm.tsx", reason: "bug" }],
      }),
    ).toBeUndefined();
  });

  it("does not invent packages/cases for migrate/layout canonicalize asks", () => {
    expect(
      resolveScaffoldPackageMapping({
        objective:
          "Migrate mitii-bench's older case / folder layout into a clean, canonical structure — keep all 273 case IDs, rewrite writers/loaders, do not invent a new packages/cases tree.",
        filesRead: [
          { path: "packages/runner/src/catalog.js", reason: "discovery_tool_read" },
          { path: "packages/runner/src/cli.js", reason: "discovery_tool_read" },
        ],
      }),
    ).toBeUndefined();
  });

  it("does not remap on migrate alone even with runner filesRead", () => {
    expect(
      resolveScaffoldPackageMapping({
        objective: "migrate cases folder structure under cases/",
        filesRead: [
          { path: "packages/runner/src/index.js", reason: "discovery_tool_read" },
        ],
      }),
    ).toBeUndefined();
  });
});

describe("remapScaffoldChangeSurfaces", () => {
  it("rewrites source-package write surfaces onto the target package", () => {
    const remapped = remapScaffoldChangeSurfaces({
      objective: "Scaffold packages/mui-builder from packages/formik-form-builder",
      surfaces: [
        {
          path: "packages/formik-form-builder/src/index.ts",
          actionHint: "Change",
          riskLevel: "low",
          evidence: "template entry",
        },
        {
          path: "packages/other/src/keep.ts",
          actionHint: "Change",
          riskLevel: "low",
          evidence: "unrelated",
        },
      ],
      filesRead: [
        {
          path: "packages/formik-form-builder/src/index.ts",
          reason: "template",
        },
      ],
    });

    expect(remapped.map((surface) => surface.path)).toEqual([
      "packages/mui-builder/src/index.ts",
      "packages/other/src/keep.ts",
    ]);
    expect(remapped[0]?.evidence).toContain("templated from");
  });
});
