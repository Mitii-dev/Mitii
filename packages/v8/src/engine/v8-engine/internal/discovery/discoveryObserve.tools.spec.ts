import { describe, expect, it } from "vitest";

import {
  buildDiscoveryPrompt,
  isDiscoveryToolAllowed,
} from "./index";

describe("discovery dig tool surface", () => {
  it("allows structural_search alongside text search tools", () => {
    expect(isDiscoveryToolAllowed("search_files")).toBe(true);
    expect(isDiscoveryToolAllowed("structural_search")).toBe(true);
    expect(isDiscoveryToolAllowed("glob_files")).toBe(true);
    expect(isDiscoveryToolAllowed("apply_patch")).toBe(false);
  });

  it("embeds workspace sketch so dig cannot deny observed folders", () => {
    const prompt = buildDiscoveryPrompt({
      query: "migrate case folder structure",
      objective: "canonicalize cases/",
      workspaceSketch: ".\n├── cases\n├── starters\n├── packages",
      preferredPaths: ["cases/js/atomic/frontend/foo/task.yaml"],
    });
    expect(prompt.system).toContain("structural_search");
    expect(prompt.user).toContain("Workspace sketch");
    expect(prompt.user).toContain("├── cases");
  });
});
