import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../constants";
import {
  resolveObservedPackageManager,
  scriptInvocationForManager,
} from "../../../helpers/resolveObservedPackageManager";

function brief(
  filesRead: Array<{ path: string; excerpt?: string }>,
  objective = "Add tests",
) {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective,
    filesRead: filesRead.map((file) => ({
      path: file.path,
      reason: "discovery_tool_read",
      ...(file.excerpt ? { excerpt: file.excerpt } : {}),
    })),
    targets: [],
    proposedChangeSurfaces: [],
    discoveredConstraints: [],
    verificationHints: [],
    openQuestions: [],
    confidence: "medium" as const,
  };
}

describe("resolveObservedPackageManager", () => {
  it("uses npm when the lockfile is package-lock.json", () => {
    expect(
      resolveObservedPackageManager(
        brief([{ path: "package.json" }, { path: "package-lock.json" }]),
      ),
    ).toBe("npm");
    expect(scriptInvocationForManager("npm", "package.json", "desktop:test")).toBe(
      "npm run desktop:test",
    );
  });

  it("keeps pnpm when the lockfile is pnpm-lock.yaml", () => {
    expect(
      resolveObservedPackageManager(
        brief([{ path: "package.json" }, { path: "pnpm-lock.yaml" }]),
      ),
    ).toBe("pnpm");
  });
});
