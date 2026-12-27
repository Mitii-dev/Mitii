import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../constants";
import { compileDiscoveryBrief } from "../../../helpers/CompileDiscoveryBrief";
import { declaredVerificationHints } from "../../../helpers/declaredVerificationHints";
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

  it("sees lockfiles that discovery listed or targeted without reading them", () => {
    expect(
      resolveObservedPackageManager({
        filesRead: [],
        listings: [{ path: ".", entries: ["package.json", "package-lock.json", "src"] }],
      }),
    ).toBe("npm");
    expect(
      resolveObservedPackageManager({
        listings: [{ path: "apps/web", entries: ["pnpm-lock.yaml"] }],
      }),
    ).toBe("pnpm");
    expect(
      resolveObservedPackageManager({
        targets: [{ kind: "config", value: "yarn.lock", reason: "listed", explicit: false }],
      }),
    ).toBe("yarn");
  });

  it("defaults to npm with no evidence", () => {
    expect(resolveObservedPackageManager(brief([{ path: "package.json" }]))).toBe("npm");
    expect(resolveObservedPackageManager(undefined)).toBe("npm");
  });
});

describe("declaredVerificationHints", () => {
  const manifest = {
    path: "package.json",
    reason: "discovery_tool_read",
    excerpt: '{ "scripts": { "test:profile": "node run.js" } }',
  };

  it("invokes scripts through the resolved manager", () => {
    expect(declaredVerificationHints([manifest], "npm")[0]?.command).toBe(
      "npm run test:profile",
    );
    expect(declaredVerificationHints([manifest], "pnpm")[0]?.command).toBe(
      "pnpm test:profile",
    );
    expect(declaredVerificationHints([manifest])[0]?.command).toBe("npm run test:profile");
  });

  it("compiles npm hints for a repo whose lockfile was only listed", () => {
    const compiled = compileDiscoveryBrief({
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Add run profiles",
      filesRead: [manifest],
      listings: [{ path: ".", entries: ["package.json", "package-lock.json"] }],
    } as Parameters<typeof compileDiscoveryBrief>[0]);
    const commands = compiled.verificationHints.map((hint) => hint.command);
    expect(commands).toContain("npm run test:profile");
    expect(commands.some((command) => command?.startsWith("pnpm "))).toBe(false);
  });
});
