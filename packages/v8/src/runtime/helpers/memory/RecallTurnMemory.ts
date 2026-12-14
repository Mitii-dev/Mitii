import { formatMemoryInject } from "../../../modules/memory";

/** Format the selected memory slice: small index, then ranked facts. */
export function recallTurnMemory(
  blocks: ReadonlyArray<{ title?: string; content: string; lane?: string }>,
  query = "",
): string[] {
  const wantsEpisode =
    /\b(previous|last run|last time|episode|did we|continue)\b/i.test(query);
  const facts = blocks.map((block) => {
    if ((block.lane ?? "") === "episodic" && !wantsEpisode) {
      const line = block.content.trim().split("\n")[0] ?? block.content.trim();
      return formatMemoryInject({ ...block, content: line.slice(0, 160) });
    }
    return formatMemoryInject(block);
  });
  if (blocks.length === 0) return facts;
  const index = blocks.slice(0, 6).map((block) => {
    const label = block.title?.trim() || block.content.trim().split("\n")[0] || "";
    return `- ${label.slice(0, 80)}`;
  });
  return [`Index:\n${index.join("\n")}`, ...facts];
}
