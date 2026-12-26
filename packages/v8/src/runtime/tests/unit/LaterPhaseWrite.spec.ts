import { describe, expect, it } from "vitest";

import { laterPhaseWritePath } from "../../helpers/campaign/LaterPhaseWrite";

const plan = {
  phases: [
    {
      id: "phase-change",
      steps: [
        {
          targetRefs: ["packages/cases/src/index.ts"],
          likelyModify: ["packages/cases/src/layout.ts"],
        },
      ],
    },
    {
      id: "phase-verify",
      steps: [
        {
          targetRefs: ["packages/cases/tests/layout.spec.ts"],
          likelyModify: ["packages/cases/src/index.ts"],
        },
      ],
    },
  ],
};

describe("later phase writes", () => {
  it("refuses a write that belongs only to a later phase", () => {
    expect(
      laterPhaseWritePath({
        plan,
        activePhaseId: "phase-change",
        paths: ["packages/cases/tests/layout.spec.ts"],
      }),
    ).toBe("packages/cases/tests/layout.spec.ts");
  });

  it("allows an active-phase path that a later phase also names", () => {
    expect(
      laterPhaseWritePath({
        plan,
        activePhaseId: "phase-change",
        paths: ["packages/cases/src/index.ts"],
      }),
    ).toBeUndefined();
  });

  it("allows repairing an earlier-phase file that a later phase also names", () => {
    expect(
      laterPhaseWritePath({
        plan: {
          phases: [
            {
              id: "phase-2",
              steps: [{ targetRefs: ["packages/runner/src/loader.js"] }],
            },
            {
              id: "phase-3",
              steps: [{ targetRefs: ["packages/runner/src/catalog.js"] }],
            },
            {
              id: "phase-verify",
              steps: [
                {
                  targetRefs: [
                    "packages/runner/src/cli.js",
                    "packages/runner/src/loader.js",
                  ],
                },
              ],
            },
          ],
        },
        activePhaseId: "phase-3",
        paths: ["packages/runner/src/loader.js"],
      }),
    ).toBeUndefined();
  });

  it("allows an active-phase file after detailing kept the outline path", () => {
    expect(
      laterPhaseWritePath({
        plan: {
          phases: [
            {
              id: "phase-1",
              steps: [
                { targetRefs: ["test/shared/config/runProfiles.ts"] },
                { targetRefs: ["package.json"] },
              ],
            },
            {
              id: "phase-2",
              steps: [{ targetRefs: ["package.json", "README.md"] }],
            },
          ],
        },
        activePhaseId: "phase-1",
        paths: ["package.json"],
      }),
    ).toBeUndefined();
  });

  it("allows a later-phase path after that phase becomes active", () => {
    expect(
      laterPhaseWritePath({
        plan,
        activePhaseId: "phase-verify",
        paths: ["packages/cases/tests/layout.spec.ts"],
      }),
    ).toBeUndefined();
  });

  it("allows the active step write even when a later verify step only reads it", () => {
    expect(
      laterPhaseWritePath({
        plan: {
          phases: [
            {
              id: "phase-3",
              steps: [
                {
                  targetRefs: ["test/shared/config/wdioProfile.ts"],
                  write: ["test/shared/reporters/profileSummary.ts"],
                },
              ],
            },
            {
              id: "phase-verify",
              steps: [
                {
                  targetRefs: [
                    "test/shared/config/wdioProfile.ts",
                    "test/shared/reporters/profileSummary.ts",
                  ],
                  write: [],
                },
              ],
            },
          ],
        },
        activePhaseId: "phase-3",
        paths: ["test/shared/reporters/profileSummary.ts"],
      }),
    ).toBeUndefined();
  });

  it("still refuses a later-phase write that the active phase does not own", () => {
    expect(
      laterPhaseWritePath({
        plan: {
          phases: [
            {
              id: "phase-3",
              steps: [
                {
                  targetRefs: ["test/shared/config/wdioProfile.ts"],
                  write: ["test/shared/config/wdioProfile.ts"],
                },
              ],
            },
            {
              id: "phase-4",
              steps: [{ write: ["README.md"], targetRefs: ["package.json"] }],
            },
          ],
        },
        activePhaseId: "phase-3",
        paths: ["README.md"],
      }),
    ).toBe("README.md");
  });
});
