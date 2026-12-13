import type { MemoryRetrieveInput } from "../contracts/input/MemoryRetrieveInput";
import type { MemoryFact, MemoryScope } from "../contracts/output/MemoryFact";

/**
 * Host/application supplies durable memory storage.
 * Memory never writes outside this port.
 */
export interface MemoryStorePort {
  query(input: {
    scope: MemoryRetrieveInput["scope"];
    query: string;
  }): Promise<readonly MemoryFact[]> | readonly MemoryFact[];

  commit(fact: MemoryFact): Promise<void> | void;

  /** Execute a synchronous decision against current scoped rows and persist its
   * complete write set atomically. Never await external I/O inside the decision. */
  transact?<T>(scope: MemoryScope, decide: (facts: readonly MemoryFact[]) => {
    facts: readonly MemoryFact[];
    result: T;
  }): Promise<T> | T;

  /** Optional listing for hosts that expose scoped inventory outside retrieve. */
  list?(scope?: MemoryScope): Promise<readonly MemoryFact[]> | readonly MemoryFact[];

  /** Increment access timestamps after a successful retrieve. */
  recordAccess?(
    ids: readonly string[],
    at: string,
  ): Promise<void> | void;
}
