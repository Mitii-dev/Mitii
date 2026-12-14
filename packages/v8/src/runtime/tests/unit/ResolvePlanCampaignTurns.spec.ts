import { describe, expect, it } from "vitest";

import {
  MAX_PORT_TURNS_EXECUTE,
  resolvePlanCampaignTurns,
} from "../../helpers/turn/ResolveMaxPortTurns";

describe("resolvePlanCampaignTurns", () => {
  it("covers every plan phase with the phase allocation", () => {
    expect(
      resolvePlanCampaignTurns({
        baseTurns: MAX_PORT_TURNS_EXECUTE,
        phaseCount: 5,
      }),
    ).toBe(5 * 48);
  });

  it("keeps a larger base turn budget", () => {
    expect(
      resolvePlanCampaignTurns({
        baseTurns: 64,
        phaseCount: 1,
      }),
    ).toBe(64);
  });
});
