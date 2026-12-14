/**
 * On mutation-deny resume: the call the user declined becomes its tool result,
 * so the model sees the refusal and chooses another way. The turn loop then
 * continues from the saved messages; nothing is executed.
 */

import type { StoreSnapshot } from "../store/StoreSnapshot";
import type { RuntimeModelMessage } from "../../ports/RuntimeModelPort";
import {
  patchPendingToolMessage,
  resolvePending,
} from "./SettleApprovedMutationOnResume";
import { formatToolMessageContent } from "./TurnLoopToolEventHelpers";

/** What the model is told when the user declines its call. */
export const DENIED_CALL_NOTE =
  "The user declined this call. Do not run it or a variation of it. Continue with a different approach, or say what you cannot do without it.";

export function settleDeniedMutationOnResume(input: {
  snapshot: StoreSnapshot | undefined;
  checkpointPayload?: Record<string, unknown>;
}): {
  snapshot: StoreSnapshot | undefined;
  reasonCodes: string[];
  /** The model can continue from the saved conversation. */
  canContinueLoop: boolean;
} {
  const pending = resolvePending(input.snapshot, input.checkpointPayload);
  const prior = input.snapshot?.slices.turnLoopMessages;
  const messages = Array.isArray(prior) ? (prior as RuntimeModelMessage[]) : [];
  if (!input.snapshot || !pending?.invocationId || messages.length === 0) {
    return {
      snapshot: input.snapshot,
      reasonCodes: ["resume_mutation_denied_no_conversation"],
      canContinueLoop: false,
    };
  }
  const content = formatToolMessageContent(undefined, {
    ok: false,
    reason: "denied_by_user",
    status: "failed",
    note: DENIED_CALL_NOTE,
  });
  return {
    snapshot: {
      ...input.snapshot,
      slices: {
        ...input.snapshot.slices,
        pendingMutationApproval: undefined,
        mutationSettledOnResume: true,
        turnLoopMessages: patchPendingToolMessage(
          messages,
          pending.invocationId,
          content,
        ),
      },
      capturedAt: new Date().toISOString(),
    },
    reasonCodes: ["resume_mutation_denied_continues"],
    canContinueLoop: true,
  };
}
