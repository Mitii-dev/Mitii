import { seedAgentTasks } from "../../helpers/SeedAgentTasks";
import type { TaskList } from "../../contracts";

/** Flow entry: short brief for small agent work from the current ask. */
export function seedAgentBrief(
  message: string,
  focusPaths?: readonly string[],
): TaskList | undefined {
  return seedAgentTasks(message, focusPaths);
}
