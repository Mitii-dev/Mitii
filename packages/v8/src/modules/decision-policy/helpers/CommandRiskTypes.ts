import type { CommandRisk } from "../rules/commandRisk";

/** One finding about a command: how risky it is and why. */
export interface CommandRiskAssessment {
  risk: CommandRisk;
  /** Stable reason code, `command_risk_*`. */
  reasonCode: string;
  /** Short human line for the approval card. */
  detail: string;
}

export const ROUTINE_ASSESSMENT: CommandRiskAssessment = {
  risk: "routine",
  reasonCode: "command_risk_routine",
  detail: "Runs inside the workspace without discarding data.",
};

export function assessment(
  risk: CommandRisk,
  reasonCode: string,
  detail: string,
): CommandRiskAssessment {
  return { risk, reasonCode, detail };
}
