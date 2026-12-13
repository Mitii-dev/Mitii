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
  taskList?: {
    items?: ReadonlyArray<{
      title?: string;
      status?: string;
      write?: readonly string[];
      mustRead?: readonly string[];
    }>;
  };
}

export interface ShouldCarryCampaignDeskResult {
  carry: boolean;
  reasonCode: string;
}

/**
 * Whether the host-carried / store campaign desk should stay live this run.
 *
 * Continue turns (host Continue, or a resume of a suspended run) and
 * recover turns carry the brief. New asks, steers, and follow-ups start a
 * new work unit and drop leftover campaign focus — the message text never
 * decides this beyond the host's explicit continue prompt.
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
  const open = (input.taskList?.items ?? []).filter(
    (item) => item.status === "pending" || item.status === "active",
  );
  if (input.turnKind === "recover" && open.length > 0) {
    return { carry: true, reasonCode: "desk_carry_recover_brief" };
  }
  return { carry: false, reasonCode: "desk_drop_non_continue_turn" };
}
