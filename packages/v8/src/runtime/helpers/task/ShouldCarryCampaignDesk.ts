import { looksLikeAgentExecuteContinue } from "../../../modules/decision-policy";

export type CampaignDeskTurnKind =
  | "new"
  | "continue"
  | "steer"
  | "follow_up"
  | "recover";

export interface ShouldCarryCampaignDeskInput {
  turnKind?: CampaignDeskTurnKind;
  message: string;
}

export interface ShouldCarryCampaignDeskResult {
  carry: boolean;
  reasonCode: string;
}

/**
 * Whether the host-carried / store campaign desk should stay live this run.
 *
 * Contract: the desk is a Continue surface. New work units and steers do not
 * inherit a sticky checklist — only explicit Continue turns/prompts do.
 * `follow_up` / `recover` without a Continue prompt also drop the desk so an
 * unrelated act ask cannot be hijacked by leftover campaign CTAs.
 */
export function shouldCarryCampaignDesk(
  input: ShouldCarryCampaignDeskInput,
): ShouldCarryCampaignDeskResult {
  const message = input.message.trim();
  if (message.length > 0 && looksLikeAgentExecuteContinue(message)) {
    return { carry: true, reasonCode: "desk_carry_continue_prompt" };
  }
  if (input.turnKind === "continue") {
    return { carry: true, reasonCode: "desk_carry_continue_turn" };
  }
  return { carry: false, reasonCode: "desk_drop_non_continue_turn" };
}
