import { describe, expect, it } from "vitest";

import { shouldCarryCampaignDesk } from "../../helpers/task/ShouldCarryCampaignDesk";

describe("shouldCarryCampaignDesk", () => {
  it("carries on Continue prompt or continue turnKind", () => {
    expect(
      shouldCarryCampaignDesk({
        message: "Continue: finish remaining checklist (3 open)",
        turnKind: "follow_up",
      }),
    ).toEqual({ carry: true, reasonCode: "desk_carry_continue_prompt" });
    expect(
      shouldCarryCampaignDesk({
        message: "wire the remaining http cases",
        turnKind: "continue",
      }),
    ).toEqual({ carry: true, reasonCode: "desk_carry_continue_turn" });
  });

  it("does not carry on a follow-up even when the text names open files", () => {
    expect(
      shouldCarryCampaignDesk({
        message: "finish remaining work in docs/CASE_LAYOUT.md",
        turnKind: "follow_up",
        taskList: {
          items: [
            {
              title: "Migrate layout",
              status: "active",
              write: ["docs/CASE_LAYOUT.md"],
            },
          ],
        },
      }),
    ).toEqual({ carry: false, reasonCode: "desk_drop_non_continue_turn" });
  });

  it("carries a recover turn that has open work", () => {
    expect(
      shouldCarryCampaignDesk({
        message: "retry",
        turnKind: "recover",
        taskList: { items: [{ title: "x", status: "active" }] },
      }).carry,
    ).toBe(true);
  });

  it("drops desk on new/steer/follow_up without Continue", () => {
    expect(
      shouldCarryCampaignDesk({
        message: "can you remove pending changes in git which are not staged",
        turnKind: "follow_up",
      }),
    ).toEqual({ carry: false, reasonCode: "desk_drop_non_continue_turn" });
    expect(
      shouldCarryCampaignDesk({
        message: "explain this project",
        turnKind: "new",
      }).carry,
    ).toBe(false);
    expect(
      shouldCarryCampaignDesk({
        message: "switch to cleaning the working tree instead",
        turnKind: "steer",
      }).carry,
    ).toBe(false);
  });
});
