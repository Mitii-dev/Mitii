import { z } from "zod";

export const knowledgeGraphEntitySchema = z
  .object({
    name: z.string().min(1).max(512),
    entityType: z.string().min(1).max(128),
    observations: z.array(z.string().min(1).max(8_000)).max(500).default([]),
  })
  .strict();

export type KnowledgeGraphEntity = z.infer<typeof knowledgeGraphEntitySchema>;

export const knowledgeGraphRelationSchema = z
  .object({
    from: z.string().min(1).max(512),
    to: z.string().min(1).max(512),
    relationType: z.string().min(1).max(128),
  })
  .strict();

export type KnowledgeGraphRelation = z.infer<
  typeof knowledgeGraphRelationSchema
>;

export const knowledgeGraphSchema = z
  .object({
    entities: z.array(knowledgeGraphEntitySchema),
    relations: z.array(knowledgeGraphRelationSchema),
  })
  .strict();

export type KnowledgeGraph = z.infer<typeof knowledgeGraphSchema>;

export interface KnowledgeGraphDeleteEntitiesResult {
  deleted: string[];
  notFound: string[];
}

export interface KnowledgeGraphAddObservationsResult {
  entityName: string;
  addedObservations: string[];
}
