/**
 * Optional host embedding space. Omit → BM25 + file retrieve only.
 * Must not pull model runtimes into `@mitii/v8`.
 */
export interface MemoryEmbeddingPort {
  readonly profileId?: string;
  readonly dimensions: number;
  embed(text: string, signal?: AbortSignal): Promise<Float32Array> | Float32Array;
  embedBatch?(texts: readonly string[], signal?: AbortSignal): Promise<readonly Float32Array[]>;
}
