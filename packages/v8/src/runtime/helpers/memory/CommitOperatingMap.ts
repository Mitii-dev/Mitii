import {
  MEMORY_SCHEMA_VERSION,
  type MemoryPipeline,
  type MemoryScope,
} from "../../../modules/memory";

export interface OperatingMapLocators {
  currentRun: string;
  logs: string;
  plans: string;
  chatHistory: string;
  modelIo: string;
}

export const DEFAULT_OPERATING_MAP_LOCATORS: OperatingMapLocators = {
  currentRun: ".mitii",
  logs: ".mitii/logs",
  plans: ".mitii/plans",
  chatHistory: ".mitii",
  modelIo: ".mitii/logs",
};

const LOCATOR_FACTS: Array<{
  claimKey: string;
  title: string;
  content: (locators: OperatingMapLocators) => string;
}> = [
  {
    claimKey: "loc:current-run",
    title: "Current run",
    content: (locators) =>
      `Current run store is the host project folder at ${locators.currentRun}.`,
  },
  {
    claimKey: "loc:logs",
    title: "Logs",
    content: (locators) => `Logs are in ${locators.logs}/.`,
  },
  {
    claimKey: "loc:plans",
    title: "Plans",
    content: (locators) => `Plans are in ${locators.plans}/.`,
  },
  {
    claimKey: "loc:chat-history",
    title: "Chat history",
    content: (locators) => `Chat history is in ${locators.chatHistory}.`,
  },
  {
    claimKey: "loc:model-io",
    title: "Model IO",
    content: (locators) => `Model IO is in ${locators.modelIo}/.`,
  },
];

async function commitLocator(params: {
  pipeline: MemoryPipeline;
  scope: MemoryScope;
  content: string;
  title: string;
  claimKey: string;
  now?: string;
}): Promise<{ committed: boolean; reasonCodes: string[] }> {
  const result = await params.pipeline.commit({
    schemaVersion: MEMORY_SCHEMA_VERSION,
    content: params.content,
    scope: params.scope,
    type: "workflow",
    title: params.title,
    tags: ["operating_map", params.claimKey],
    privacy: "shareable",
    source: "host",
    importance: 9,
    pinned: true,
    claimKey: params.claimKey,
    now: params.now,
  });
  return {
    committed: result.status === "committed",
    reasonCodes: result.reasonCodes.map(String),
  };
}

/** Pin host-registered operating locators as workflow facts. */
export async function commitOperatingMap(params: {
  pipeline: MemoryPipeline;
  scope: MemoryScope;
  locators?: Partial<OperatingMapLocators>;
  now?: string;
}): Promise<{ committed: number; reasonCodes: string[] }> {
  const locators = { ...DEFAULT_OPERATING_MAP_LOCATORS, ...params.locators };
  const map = await commitLocator({
    pipeline: params.pipeline,
    scope: params.scope,
    content: [
      `Current run store is the host project folder at ${locators.currentRun}.`,
      `Logs: ${locators.logs}/.`,
      `Plans: ${locators.plans}/.`,
      `Chat history: ${locators.chatHistory}.`,
      `Model IO: ${locators.modelIo}/.`,
    ].join(" "),
    title: "Operating map",
    claimKey: "loc:map",
    now: params.now,
  });
  const reasonCodes = [...map.reasonCodes];
  let committed = map.committed ? 1 : 0;
  for (const locator of LOCATOR_FACTS) {
    const result = await commitLocator({
      pipeline: params.pipeline,
      scope: params.scope,
      content: locator.content(locators),
      title: locator.title,
      claimKey: locator.claimKey,
      now: params.now,
    });
    if (result.committed) committed += 1;
    reasonCodes.push(...result.reasonCodes);
  }
  return { committed, reasonCodes };
}
