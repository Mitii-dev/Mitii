export interface MemoryIdGeneratorPort {
  next(prefix: string): string;
}
