import type {
  KnowledgeGraph,
  KnowledgeGraphAddObservationsResult,
  KnowledgeGraphDeleteEntitiesResult,
  KnowledgeGraphEntity,
  KnowledgeGraphRelation,
} from "../contracts/output/KnowledgeGraph";

/**
 * Durable relational memory beside MemoryFact store.
 * Hosts inject a concrete adapter; V8 never touches the filesystem.
 */
export interface KnowledgeGraphPort {
  read(): Promise<KnowledgeGraph> | KnowledgeGraph;

  search(query: string): Promise<KnowledgeGraph> | KnowledgeGraph;

  open(names: readonly string[]): Promise<KnowledgeGraph> | KnowledgeGraph;

  createEntities(
    entities: readonly KnowledgeGraphEntity[],
  ):
    | Promise<readonly KnowledgeGraphEntity[]>
    | readonly KnowledgeGraphEntity[];

  createRelations(
    relations: readonly KnowledgeGraphRelation[],
  ):
    | Promise<readonly KnowledgeGraphRelation[]>
    | readonly KnowledgeGraphRelation[];

  addObservations(
    observations: readonly {
      entityName: string;
      contents: readonly string[];
    }[],
  ):
    | Promise<readonly KnowledgeGraphAddObservationsResult[]>
    | readonly KnowledgeGraphAddObservationsResult[];

  deleteEntities(
    names: readonly string[],
  ):
    | Promise<KnowledgeGraphDeleteEntitiesResult>
    | KnowledgeGraphDeleteEntitiesResult;

  deleteRelations(
    relations: readonly KnowledgeGraphRelation[],
  ): Promise<{ deletedCount: number }> | { deletedCount: number };
}
