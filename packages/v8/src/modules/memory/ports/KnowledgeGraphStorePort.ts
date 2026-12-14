import type { KnowledgeGraph } from "../contracts/output/KnowledgeGraph";

/** Persistence backend for KnowledgeGraphManager. */
export interface KnowledgeGraphStorePort {
  load(): Promise<KnowledgeGraph> | KnowledgeGraph;
  save(graph: KnowledgeGraph): Promise<void> | void;
}
