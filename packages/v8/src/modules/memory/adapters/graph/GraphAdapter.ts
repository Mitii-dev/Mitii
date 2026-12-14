import type { KnowledgeGraphPort, KnowledgeGraphStorePort } from "./contracts";
import { KnowledgeGraphManager } from "./KnowledgeGraphManager";

/** Thin graph adapter: wires store-backed manager methods to KnowledgeGraphPort. */
export class GraphAdapter implements KnowledgeGraphPort {
  private readonly manager: KnowledgeGraphManager;

  constructor(store: KnowledgeGraphStorePort) {
    this.manager = new KnowledgeGraphManager(store);
  }

  public read() {
    return this.manager.read();
  }

  public search(query: string) {
    return this.manager.search(query);
  }

  public open(names: readonly string[]) {
    return this.manager.open(names);
  }

  public createEntities(
    entities: Parameters<KnowledgeGraphPort["createEntities"]>[0],
  ) {
    return this.manager.createEntities(entities);
  }

  public createRelations(
    relations: Parameters<KnowledgeGraphPort["createRelations"]>[0],
  ) {
    return this.manager.createRelations(relations);
  }

  public addObservations(
    observations: Parameters<KnowledgeGraphPort["addObservations"]>[0],
  ) {
    return this.manager.addObservations(observations);
  }

  public deleteEntities(names: readonly string[]) {
    return this.manager.deleteEntities(names);
  }

  public deleteRelations(
    relations: Parameters<KnowledgeGraphPort["deleteRelations"]>[0],
  ) {
    return this.manager.deleteRelations(relations);
  }
}
