import { seedAgentTasks, type TaskList } from "../../../modules/task-list";

/** Start a campaign brief for small agent work from the current ask. */
export function startTaskCampaign(
  message: string,
  focusPaths?: readonly string[],
): TaskList | undefined {
  return seedAgentTasks(message, focusPaths);
}
