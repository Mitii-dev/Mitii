import { describe, expect, it } from "vitest";

import { resolveRunOffer } from "../../helpers/host-offer/ResolveRunOffer";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";

describe("resolveRunOffer", () => {
  it("returns verify_repair for repair desks", () => {
    const offer = resolveRunOffer({
      taskList: {
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "agent",
        purpose: "execution",
        title: "Verification repair",
        items: [
          {
            id: "repair_fix",
            title: "Verification failed · api.test.js · 2 failed",
            status: "active",
            detail: "Command: node --test api.test.js",
          },
          {
            id: "repair_reverify",
            title: "Re-run verification",
            status: "pending",
          },
        ],
      },
      nextAction: {
        kind: "verify_repair",
        prompt: "Fix verification for api.test.js · 2 failed",
      },
    });
    expect(offer.kind).toBe("verify_repair");
    expect(offer.prompt).toMatch(/^Fix verification for/);
    expect(offer.label).toContain("api.test.js");
    expect(offer.detail).toContain("node --test");
  });

  it("hides weak path-dump desks even when source claims plan", () => {
    for (const source of ["agent", "plan"] as const) {
      const offer = resolveRunOffer({
        taskList: {
          schemaVersion: TASK_LIST_SCHEMA_VERSION,
          source,
          purpose: "execution",
          title: "Campaign checklist",
          items: [
            {
              id: "slice_1",
              title: "`folders` and `folders/files`",
              status: "active",
            },
          ],
        },
        nextAction: {
          kind: "continue_checklist",
          prompt:
            "Continue with the next plan item: `folders` and `folders/files`",
        },
      });
      expect(offer.kind).toBe("none");
    }
  });

  it("returns plan_continue for open campaign items", () => {
    const offer = resolveRunOffer({
      taskList: {
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "plan",
        purpose: "execution",
        title: "Campaign",
        items: [
          { id: "s1", title: "Desugar http", status: "done" },
          { id: "s2", title: "Session continuity", status: "pending" },
        ],
      },
    });
    expect(offer.kind).toBe("plan_continue");
    expect(offer.label).toBe("Session continuity");
  });
});
