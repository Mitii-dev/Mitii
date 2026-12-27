import {
  directionInputFromSituationPack,
} from "../../../modules/request-understanding/helpers/direction/AssessDirection";
import {
  assessDirectionWithLlm,
} from "../../../modules/request-understanding/helpers/direction/AssessDirectionWithLlm";
import type { TaskDirectionAssessment } from "../../contracts/assess/TaskDirectionAssessment";
import type { SituationPack } from "../../contracts/orient/SituationPack";
import { pushRuntimeModelTurnEvent } from "../../helpers/events/PushRuntimeModelEvents";
import { takeSealedAssessment } from "../../helpers/carry";
import { loadClarificationSkillText } from "../../helpers/clarification";
import type { StepContext } from "./StepContext";

/**
 * Step 3 — Direction ballot via RU.assessDirectionWithLlm.
 * Uses RuntimeModelPort when present; else deterministic. DP owns authority.
 * Emits model_turn so plan-mode hosts see direction tokens on the meter.
 */
export async function assessDirection(
  ctx: StepContext,
  situation?: SituationPack,
): Promise<TaskDirectionAssessment> {
  // A resume of the same ask keeps its sealed ballot (no second model call).
  const sealed = takeSealedAssessment<TaskDirectionAssessment>(ctx.store);
  if (sealed) return sealed;

  const pack =
    situation ??
    (ctx.store.getSlice<SituationPack>("situationPack") as SituationPack);

  const base = directionInputFromSituationPack(
    pack ?? {
      requestText: ctx.input.message,
      mode: ctx.mode,
    },
  );
  const input = {
    ...base,
    turnKind: ctx.input.turnKind ?? base.turnKind ?? "new",
  };

  const model = ctx.deps?.model;
  const sink = ctx.deps?.eventSink;
  const runId = ctx.store.getStore().runId;
  const clarificationSkill = await loadClarificationSkillText(
    ctx.deps?.skillsCatalog,
  );
  const assessment = await assessDirectionWithLlm(
    input,
    model
      ? async ({ system, user }) => {
          const response = await model.complete(
            {
              messages: [
                { role: "system", content: system },
                { role: "user", content: user },
              ],
              tools: [],
              reasoningEnabled: false,
            },
            { abortSignal: ctx.abortSignal },
          );
          pushRuntimeModelTurnEvent(sink, {
            runId,
            turnIndex: 0,
            messageCount: 2,
            ...(response.usage ? { usage: response.usage } : {}),
            ...(response.finishReason
              ? { finishReason: response.finishReason }
              : {}),
          });
          return response.text;
        }
      : undefined,
    { clarificationSkill },
  );

  ctx.store.setSlice("assessment", assessment);
  return assessment;
}
