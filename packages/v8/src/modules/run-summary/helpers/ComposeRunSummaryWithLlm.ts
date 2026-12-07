/**
 * LLM-only run summary — no leftover heuristics.
 * Invalid model output → skipped (hosts keep the draft answer).
 */

import {
  runSummaryInputSchema,
  type RunSummaryInput,
} from "../contracts/input/RunSummaryInput";
import {
  runSummaryOutputSchema,
  type RunSummaryOutput,
} from "../contracts/output/RunSummaryOutput";
import type { RunSummaryModelPort } from "../ports/RunSummaryModelPort";

const SYSTEM = `You are Mitii's end-of-run Summary Officer. Return ONLY JSON matching RunSummaryOutput success shape:
{ "schemaVersion": 1, "kind": "summary", "headline": string,
  "whatChanged": string[], "verified": { "status": "passed"|"failed"|"could_not_run"|"not_run"|"unknown",
  "command"?: string, "passed"?: number, "failed"?: number, "skipped"?: number, "total"?: number, "note"?: string },
  "leftOpen": string[], "nextOffer"?: string, "blockers": string[], "reasonCodes": string[] }
Be concise and professional. Prefer counts when present in evidence. Never invent file edits that are not in changedFiles.
If the grant was read-only, say so once in blockers — do not pretend writes landed.
reasonCodes must include "run_summary_llm".`;

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced?.[1]?.trim() ?? trimmed;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("no_json_object");
  }
  return JSON.parse(raw.slice(start, end + 1));
}

export async function composeRunSummaryWithLlm(input: {
  raw: RunSummaryInput;
  model?: RunSummaryModelPort;
}): Promise<RunSummaryOutput> {
  const parsed = runSummaryInputSchema.parse(input.raw);
  if (!input.model) {
    return {
      schemaVersion: 1,
      kind: "skipped",
      reasonCodes: ["run_summary_model_unavailable"],
    };
  }

  try {
    const text = await input.model.complete({
      system: SYSTEM,
      user: JSON.stringify(parsed),
    });
    const json = extractJsonObject(text);
    return runSummaryOutputSchema.parse({
      ...(typeof json === "object" && json !== null ? json : {}),
      schemaVersion: 1,
      kind: "summary",
      reasonCodes: [
        "run_summary_llm",
        ...((json as { reasonCodes?: string[] })?.reasonCodes ?? []),
      ],
    });
  } catch {
    return {
      schemaVersion: 1,
      kind: "skipped",
      reasonCodes: ["run_summary_parse_failed"],
    };
  }
}
