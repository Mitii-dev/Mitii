import type { MitiiAgentEngine } from "./ComposeAgentEngine";
import { composeAgentEngine } from "./ComposeAgentEngine";
import type { ComposeV8EngineOptions } from "./ComposeV8EngineOptions";

export type { ComposeV8EngineOptions } from "./ComposeV8EngineOptions";

/**
 * Compose the runtime shell host surface.
 * Hosts should prefer composeAgentEngine({ implementation: "v8", ... }).
 */
export function composeV8Engine(
  options: ComposeV8EngineOptions,
): MitiiAgentEngine {
  return composeAgentEngine(options).engine;
}
