import { describe, expect, it } from "vitest";

import {
  allowsDiscoveryDryRunChecks,
  buildReadonlyDiscoveryGrant,
  DIG_DRY_RUN_COMMAND_PREFIXES,
  DISCOVERY_CORE_TOOLS,
  DISCOVERY_DRY_RUN_TOOL,
  DISCOVERY_NAVIGATION_TOOLS,
  DISCOVERY_PRECISION_TOOLS,
  DISCOVERY_TOOLS,
} from "../../../helpers/plan-discovery/BuildReadonlyDiscoveryGrant";

describe("buildReadonlyDiscoveryGrant (W8b / D20)", () => {
  it("keeps small dig on readonly tools including navigation and precision", () => {
    const grant = buildReadonlyDiscoveryGrant({
      readPaths: ["."],
      taskSize: "small",
    });
    expect(grant.allowedTools).toEqual([
      ...DISCOVERY_CORE_TOOLS,
      ...DISCOVERY_PRECISION_TOOLS,
    ]);
    expect(grant.allowedTools).toEqual(
      expect.arrayContaining([...DISCOVERY_NAVIGATION_TOOLS]),
    );
    expect(grant.allowedTools).not.toContain(DISCOVERY_DRY_RUN_TOOL);
    expect(grant.allowedEffects).toEqual(["workspace_read"]);
    expect(grant.commandRules).toBeUndefined();
  });

  it("unlocks run_readonly_command for medium+", () => {
    for (const taskSize of ["medium", "large", "xlarge"] as const) {
      expect(allowsDiscoveryDryRunChecks(taskSize)).toBe(true);
      const grant = buildReadonlyDiscoveryGrant({
        readPaths: ["."],
        taskSize,
      });
      expect(grant.allowedTools).toEqual([...DISCOVERY_TOOLS]);
      expect(grant.allowedTools).toContain(DISCOVERY_DRY_RUN_TOOL);
      expect(grant.allowedEffects).toEqual([
        "workspace_read",
        "process_execute",
      ]);
      expect(grant.commandRules?.[0]?.prefixes).toEqual([
        ...DIG_DRY_RUN_COMMAND_PREFIXES,
      ]);
    }
  });

  it("honors explicit allowDryRunChecks override", () => {
    const denied = buildReadonlyDiscoveryGrant({
      taskSize: "medium",
      allowDryRunChecks: false,
    });
    expect(denied.allowedTools).not.toContain(DISCOVERY_DRY_RUN_TOOL);

    const forced = buildReadonlyDiscoveryGrant({
      taskSize: "small",
      allowDryRunChecks: true,
    });
    expect(forced.allowedTools).toContain(DISCOVERY_DRY_RUN_TOOL);
  });
});
