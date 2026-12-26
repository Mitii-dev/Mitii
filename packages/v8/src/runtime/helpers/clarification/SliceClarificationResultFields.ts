import type { ClarificationOptionPayload } from "./ClarificationTypes";

export interface ClarificationResultFields {
  clarificationPrompt?: string;
  clarifyOrigin?: string;
  clarificationContext?: string[];
  clarificationOptions?: ClarificationOptionPayload[];
}

/** Copy host-facing clarification fields off a gate payload. */
export function sliceClarificationResultFields(
  payload: Record<string, unknown> | undefined,
): ClarificationResultFields {
  if (!payload) return {};
  const prompt =
    typeof payload.clarificationPrompt === "string" &&
    payload.clarificationPrompt.trim()
      ? payload.clarificationPrompt.trim()
      : undefined;
  const origin =
    typeof payload.clarifyOrigin === "string" && payload.clarifyOrigin.trim()
      ? payload.clarifyOrigin.trim()
      : undefined;
  const context = Array.isArray(payload.clarificationContext)
    ? payload.clarificationContext.filter(
        (line): line is string => typeof line === "string" && line.trim().length > 0,
      )
    : undefined;
  const options = Array.isArray(payload.clarificationOptions)
    ? payload.clarificationOptions
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === "object",
        )
        .flatMap((item) => {
          const id = typeof item.id === "string" ? item.id.trim() : "";
          const label = typeof item.label === "string" ? item.label.trim() : "";
          if (!id || !label) return [];
          const description =
            typeof item.description === "string" && item.description.trim()
              ? item.description.trim()
              : undefined;
          const reason =
            typeof item.reason === "string" && item.reason.trim()
              ? item.reason.trim()
              : undefined;
          const option: ClarificationOptionPayload = {
            id,
            label,
            ...(description ? { description } : {}),
            ...(item.recommended === true ? { recommended: true } : {}),
            ...(reason ? { reason } : {}),
          };
          return [option];
        })
    : undefined;

  return {
    ...(prompt ? { clarificationPrompt: prompt } : {}),
    ...(origin ? { clarifyOrigin: origin } : {}),
    ...(context && context.length > 0 ? { clarificationContext: context } : {}),
    ...(options && options.length > 0 ? { clarificationOptions: options } : {}),
  };
}
