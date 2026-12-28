import type { TaskList } from "../../../modules/task-list";
import { campaignSettled } from "./OfferTurnLoopTools";

export const TURN_LOOP_TOOLS_CLOSED_REASON =
  "turn_loop_tools_closed_after_campaign" as const;

/**
 * Once every row is settled no tools are offered; calls the model still
 * returns are dropped so the loop ends through its no-tool-call path.
 */
export function dropToolCallsWhenClosed<T>(input: {
  taskList: TaskList | undefined;
  toolCalls: T[];
  reasonCodes: string[];
}): T[] {
  if (input.toolCalls.length === 0 || !campaignSettled(input.taskList)) {
    return input.toolCalls;
  }
  input.reasonCodes.push(TURN_LOOP_TOOLS_CLOSED_REASON);
  return [];
}
