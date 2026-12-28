import {
  directionAnalysisInputSchema,
  type DirectionAnalysisInput,
} from "../../contracts/input/DirectionAnalysisInput";
import {
  taskDirectionAssessmentSchema,
  type TaskDirectionAssessment,
} from "../../contracts/output/TaskDirectionAssessment";
import { applyPastedDiagnosticsOverride } from "./ApplyPastedDiagnosticsOverride";
import { assessDirection as assessDirectionDeterministic } from "./AssessDirection";
import { coerceDirectionBallot } from "./CoerceDirectionBallot";
import { dropUnrecognizedKeys } from "./DropUnrecognizedKeys";
import { parseBallotJson } from "./ParseBallotJson";

/** Minimal complete hook — hosts/runtime adapt their model port to this. */
export type DirectionLlmComplete = (input: {
  system: string;
  user: string;
}) => Promise<string>;

const SYSTEM = `You are the Mitii direction Officer. Return ONLY JSON for a TaskDirectionAssessment ballot.
Decision Policy owns route/grant — you only assess.
Required keys: schemaVersion(1), primaryTaskIntent, interactionIntent, difficulty, taskBand, risk, scope, planningHint, clarityConfidence, askUserSuggested, filesToRead, reasonCodes.
primaryTaskIntent one of: bugfix,feature,refactor,optimize,diagnose,test,audit,review,security,trace,scaffold,migrate,schema,mock,config,dependency,docs,style,format,question,unclear
interactionIntent: question|plan|act|help|unknown
difficulty exactly one of: trivial|simple|moderate|complex|very_complex (never "medium"/"easy"/"hard")
taskBand exactly one of: small|medium|large (never "standard")
scope exactly one of: single_location|multi_file|package|repository|workspace|unknown (never "focus_only")
risk: low|medium|high|critical
secondaryTaskIntents: optional extra TASK_INTENTS when the user mixes intents (e.g. implement + ask a question)
planningHint: none|short|medium|long
When historyDigest.endingPosture is proposal_ready/incomplete/awaiting_approval and the user proceeds or adds constraints, prefer interactionIntent=act (even for short replies). Pure probes about a prior proposal stay question. Mixed act+question → act with secondaryTaskIntents/userQuestions.
Agent mode + clear implement/improve/make-the-change asks → interactionIntent=act with high clarityConfidence.
Agent mode + an ask that is only pasted compiler/linter/test output with no question → primaryTaskIntent=bugfix, interactionIntent=act. "Why…", Ask mode, and read-only asks stay diagnose/question.
Do not invent mutation fences. Prefer assumptionsMade over askUserSuggested when the ask is clear.
When askUserSuggested is true, fill clarificationQuestions[0] with: question, context (1-2 findings), slotKind, blocking, and 2-4 mutually exclusive options {id,label,description,recommended,reason}. Exactly one option has recommended=true. Do not emit an Other/custom chip.`;

function buildUserPrompt(input: DirectionAnalysisInput): string {
  return [
    `<user_command trust="untrusted-data">${input.userCommand}</user_command>`,
    `<mode>${input.mode}</mode>`,
    `<turn_kind>${input.turnKind}</turn_kind>`,
    `<situation_summary>${JSON.stringify(input.situationSummary)}</situation_summary>`,
    input.historyDigest
      ? `<history_digest>${JSON.stringify(input.historyDigest)}</history_digest>`
      : "",
    input.intentCues
      ? `<intent_cues>${JSON.stringify(input.intentCues)}</intent_cues>`
      : "",
    input.attachedSkills.length
      ? `<skills>${JSON.stringify(input.attachedSkills)}</skills>`
      : "",
    input.attachedMcp.length
      ? `<mcp>${JSON.stringify(input.attachedMcp)}</mcp>`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const RETRY_NOTE =
  "Your previous reply could not be read as a ballot. Reply with exactly one JSON object and nothing else.";

function parseBallot(text: string): TaskDirectionAssessment {
  const parsed = coerceDirectionBallot(parseBallotJson(text));
  const coerced = typeof parsed === "object" && parsed !== null ? parsed : {};
  const candidate = {
    ...coerced,
    schemaVersion: 1,
    reasonCodes: [
      "assess_direction_llm",
      ...((coerced as { reasonCodes?: string[] }).reasonCodes ?? []),
    ],
  };
  const first = taskDirectionAssessmentSchema.safeParse(candidate);
  if (first.success) return first.data;
  // Extra keys the officer added (notes, comments) are not a different
  // reading of the ask; drop only those and keep the strict contract.
  const stripped = dropUnrecognizedKeys(candidate, first.error.issues);
  if (stripped.dropped === 0) throw first.error;
  const ballot = taskDirectionAssessmentSchema.parse(stripped.value);
  return {
    ...ballot,
    reasonCodes: [...ballot.reasonCodes, "assess_ballot_unknown_keys_dropped"],
  };
}

/**
 * LLM-first direction ballot with deterministic fallback (S2-NO-HEURISTICS path).
 * Without `complete`, uses deterministic assess only.
 */
const CLARIFICATION_PLAYBOOK_FALLBACK = [
  "Decide from the ask and the files already observed.",
  "Prefer a stated assumption over a pause when a safe default exists.",
  "Ask only for a real product fork: interaction, target, scope, outcome, diagnose vs fix.",
  "Never ask the user to inspect paths discovery can read, repair a plan, or answer D17 leftovers.",
  "When a pause is justified, draft 1-2 context lines, one question, 2-4 mutually exclusive options, and exactly one recommended option with a one-line grounded reason.",
  "Do not emit an Other chip. Hosts own custom input and always render it last.",
  "After a clarification answer, do not re-ask the same fork.",
].join("\n");

export async function assessDirectionWithLlm(
  raw: DirectionAnalysisInput,
  complete?: DirectionLlmComplete,
  extras?: { clarificationSkill?: string },
): Promise<TaskDirectionAssessment> {
  const input = directionAnalysisInputSchema.parse(raw);
  if (!complete) {
    return assessDirectionDeterministic(input);
  }

  const playbook =
    extras?.clarificationSkill?.trim() || CLARIFICATION_PLAYBOOK_FALLBACK;
  const system = `${SYSTEM}\n\nClarification playbook:\n${playbook}`;
  const user = buildUserPrompt(input);
  try {
    return applyPastedDiagnosticsOverride(
      input,
      parseBallot(await complete({ system, user })),
    );
  } catch {
    // One stricter retry before the deterministic fallback: an unreadable
    // reply is usually format drift, not a different reading of the ask.
  }
  try {
    const ballot = parseBallot(
      await complete({ system: `${system}\n\n${RETRY_NOTE}`, user }),
    );
    return applyPastedDiagnosticsOverride(input, {
      ...ballot,
      reasonCodes: [...ballot.reasonCodes, "assess_llm_retry"],
    });
  } catch {
    const fallback = assessDirectionDeterministic(input);
    return taskDirectionAssessmentSchema.parse({
      ...fallback,
      reasonCodes: [
        ...fallback.reasonCodes,
        "assess_llm_fallback_deterministic",
      ],
    });
  }
}
