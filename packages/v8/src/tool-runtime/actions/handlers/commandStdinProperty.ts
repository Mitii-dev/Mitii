import { MAX_COMMAND_STDIN_CHARS } from "../../defaults";

/** Model-facing JSON schema for the optional stdin answers of a command. */
export const COMMAND_STDIN_MODEL_PROPERTY = {
  type: "string",
  maxLength: MAX_COMMAND_STDIN_CHARS,
  description:
    "Answers for a command that asks questions, newline-separated. Written to stdin once, then stdin is closed. Omit for normal commands.",
} as const;
