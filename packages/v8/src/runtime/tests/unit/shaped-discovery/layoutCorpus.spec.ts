import { describe, expect, it } from "vitest";

import {
  resolveShapedDiscoveryProfile,
} from "../../../helpers/shaped-discovery";

describe("layoutCorpusDiscoveryProfile", () => {
  it("wins layout/case-folder migration asks over generic monorepo", () => {
    const profile = resolveShapedDiscoveryProfile(
      "Goal: rewrite mitii-bench’s older case / folder structure into one clear layout",
    );
    expect(profile?.id).toBe("layout_corpus");
  });

  it("matches starters/catalog/authoring vocabulary", () => {
    const profile = resolveShapedDiscoveryProfile(
      "Fix case:new scaffolding and catalog paths for starters",
    );
    expect(profile?.id).toBe("layout_corpus");
  });

  it("scores cases/ and runners above noise", () => {
    const profile = resolveShapedDiscoveryProfile(
      "migrate cases folder structure and packages/runner discovery",
    );
    expect(profile).toBeDefined();
    expect(profile!.scorePath("cases/js/atomic/frontend/foo/task.yaml")).toBeGreaterThan(
      profile!.scorePath("README.md"),
    );
    expect(profile!.scorePath("packages/runner/src/paths.js")).toBeGreaterThan(
      profile!.scorePath("apps/desktop/package.json"),
    );
  });
});
