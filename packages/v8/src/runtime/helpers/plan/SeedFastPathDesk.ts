/**
 * Fast-path execute starts with Change then Verify. Finish waits for Verify.
 * Verify is seeded only when the catalog declares a verify command: a row no
 * evidence can settle would hold finish until promotion and the turn cap.
 * Finish verification still runs its own checks without the row.
 * The row names which script to run in `doneWhen`, not `verify`: `verify` is a
 * command line settle judges runs against, and the exact invocation (runner,
 * flags) is the agent's to choose and name in `verifiedBy`.
 */

import {
  TASK_LIST_SCHEMA_VERSION,
  taskListSchema,
  type TaskList,
} from "../../../modules/task-list";

export function declaredVerifyCommand(catalog?: {
  projects?: ReadonlyArray<{
    scripts?: Record<string, string>;
    commands?: Record<string, string>;
  }>;
}): string | undefined {
  const project = catalog?.projects?.[0];
  const scripts = { ...(project?.commands ?? {}), ...(project?.scripts ?? {}) };
  if (scripts.test) return "run the declared test command";
  if (scripts.typecheck) return "run the declared typecheck command";
  if (scripts.build) return "run the declared build command";
  return undefined;
}

export function isFastPathDesk(taskList?: TaskList): boolean {
  return Boolean(
    taskList?.items.some(
      (item) => item.id === "fast_change" || item.id === "fast_verify",
    ),
  );
}

export function seedFastPathDesk(input: {
  planningDepth?: string;
  route?: string;
  current?: TaskList;
  planArtifact?: unknown;
  catalog?: {
    projects?: ReadonlyArray<{
      scripts?: Record<string, string>;
      commands?: Record<string, string>;
    }>;
  };
}): { taskList?: TaskList; reasonCodes: string[] } {
  if (input.route !== "execute" || input.planningDepth !== "none") {
    return { reasonCodes: ["fast_path_desk_skipped"] };
  }
  if (input.planArtifact) {
    return { reasonCodes: ["fast_path_desk_skipped_approved_plan"] };
  }
  if (input.current?.items?.length && input.current.purpose !== "discovery") {
    return { taskList: input.current, reasonCodes: ["fast_path_desk_kept"] };
  }
  const verify = declaredVerifyCommand(input.catalog);
  return {
    taskList: taskListSchema.parse({
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "agent",
      purpose: "execution",
      title: "Fast path",
      items: [
        {
          id: "fast_change",
          title: "Change",
          status: "active",
          settleOn: "writes",
        },
        ...(verify
          ? [
              {
                id: "fast_verify",
                title: "Verify",
                status: "pending",
                settleOn: "verify",
                doneWhen: verify,
              },
            ]
          : []),
      ],
    }),
    reasonCodes: verify
      ? ["fast_path_desk_seeded"]
      : ["fast_path_desk_seeded", "fast_path_verify_none_declared"],
  };
}

export function fastPathVerifyPending(taskList?: TaskList): boolean {
  return Boolean(
    taskList?.items.some(
      (item) =>
        item.settleOn === "verify" &&
        item.status !== "done" &&
        item.status !== "skipped",
    ),
  );
}
