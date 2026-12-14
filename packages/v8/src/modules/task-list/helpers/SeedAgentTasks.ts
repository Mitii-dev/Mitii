import { TASK_LIST_SCHEMA_VERSION } from "../constants";
import {
  DEFAULT_MAX_TASK_ACTION_CHARS,
  DEFAULT_MAX_TASK_PATHS,
  DEFAULT_MAX_TASK_TITLE_CHARS,
} from "../defaults";
import type { TaskList } from "../contracts";
import { taskListSchema } from "../contracts";

/**
 * A path token starts at a token boundary, so scoped package names
 * (`@scope/pkg`) are not mistaken for workspace paths.
 */
const PATH_PATTERN =
  /(?<![@A-Za-z0-9_.-])(?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+(?:\.[A-Za-z0-9]+)?/g;

function namedPaths(message: string): string[] {
  return [
    ...new Set(
      (message.match(PATH_PATTERN) ?? []).map((path) =>
        path.replace(/[.,;:]+$/, ""),
      ),
    ),
  ].slice(0, DEFAULT_MAX_TASK_PATHS);
}

/**
 * Short brief for small agent work from the current ask only.
 *
 * Paths named in the ask are recorded as `affected` scope only. Whether the
 * ask needs writes is not knowable from its wording, so the row declares no
 * required write or must-read targets; mutation evidence and the phase
 * outcome record what the run actually changed.
 */
export function seedAgentTasks(
  message: string,
  focusPaths?: readonly string[],
): TaskList | undefined {
  const content = message.trim().replace(/\s+/g, " ");
  if (content.length < 4) {
    return undefined;
  }
  const fromAsk = namedPaths(content);
  const fromFocus = (focusPaths ?? [])
    .map((path) => path.trim())
    .filter((path) => path.length > 0 && content.toLowerCase().includes(path.toLowerCase()));
  const paths = [...new Set([...fromAsk, ...fromFocus])].slice(
    0,
    DEFAULT_MAX_TASK_PATHS,
  );
  const title = content.slice(0, DEFAULT_MAX_TASK_TITLE_CHARS);
  return taskListSchema.parse({
    schemaVersion: TASK_LIST_SCHEMA_VERSION,
    source: "agent",
    purpose: "execution",
    title: "Current ask",
    items: [
      {
        id: "ask-1",
        title,
        status: "active",
        actionSummary: content.slice(0, DEFAULT_MAX_TASK_ACTION_CHARS),
        doneWhen: "The requested work is complete and verified.",
        detail: content.slice(0, 4_000),
        ...(paths.length > 0 ? { affected: paths } : {}),
      },
    ],
  });
}
