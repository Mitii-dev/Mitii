import type { LlmPort, ModelToolDefinition } from "../../../modules/model-gateway";
import type { MemoryEmbeddingPort, MemoryStorePort } from "../../../modules/memory";
import type { RepositoryContextPipeline } from "../../../modules/repository-context";
import type { RepositoryStatePipeline } from "../../../modules/repository-state";
import type { RequestIntakePipelineDependencies } from "../../../modules/request-intake";
import type { SkillsCatalogPort } from "../../../modules/skills";
import type { RepositoryGraphPort, ToolRuntimePipeline } from "../../../tool-runtime";
import type {
  AdversaryFailMode,
  ToolAdversaryPort,
} from "../../../tool-runtime";
import type { VerificationPipeline } from "../../../modules/verification";
import type { ReviewPipeline } from "../../../modules/review";

import type {
  AgentEngineClockPort,
  AgentEngineIdGeneratorPort,
} from "../../contracts/host";
import type { AgentEngineRunCheckpointStorePort } from "../checkpoint/RunCheckpoint";

export interface ComposeV8EngineOptions {
  /** LLM used by Request Understanding (structured classification). */
  understandingLlm: LlmPort;
  /** Optional cheaper LLM for strategy/enrichment planning calls. */
  planningLlm?: LlmPort;
  /** LLM used by the Engine model/tool loop. */
  runLlm: LlmPort;
  repositoryState?: RepositoryStatePipeline;
  repositoryContext?: RepositoryContextPipeline;
  tools?: ToolRuntimePipeline;
  /**
   * Optional published RepoGraph port used by follow_evidence planning to
   * collect hop-1 mustRead/affected reports. Hosts should pass the same
   * port already wired into ToolRuntime.
   */
  repoGraphs?: RepositoryGraphPort;
  /** Enables verification-gated completion for mutation routes. */
  verification?: VerificationPipeline;
  /** Optional structured code-review pipeline. */
  review?: ReviewPipeline;
  /** Required to suspend/resume mutation approvals across process turns. */
  checkpointStore?: AgentEngineRunCheckpointStorePort;
  /** Optional Skills catalog — omitting leaves the core loop intact. */
  skillsCatalog?: SkillsCatalogPort;
  /** Optional Memory store — omitting leaves the core loop intact. */
  memoryStore?: MemoryStorePort;
  /** Optional embeddings for hybrid memory retrieve. */
  memoryEmbedding?: MemoryEmbeddingPort;
  /** Host-registered operating locators. Relative names, never required absolute paths. */
  operatingMap?: {
    currentRun?: string;
    logs?: string;
    plans?: string;
    chatHistory?: string;
    modelIo?: string;
  };
  /**
   * When true (default), wire the generic Planning facade.
   * Set false only for tests that intentionally skip structured plans.
   */
  enablePlanning?: boolean;
  toolDefinitions?: readonly ModelToolDefinition[];
  /**
   * Opt-in checklist auto-advance after successful built-in mutating tools.
   * Defaults to false for library-safe composition; hosts may enable by default.
   */
  taskListAutoAdvance?: boolean;
  /** Restrict-only adversary fence. Default unset = no-op. */
  adversary?: ToolAdversaryPort;
  adversaryFailMode?: AdversaryFailMode;
  intake?: Partial<RequestIntakePipelineDependencies>;
  clock?: AgentEngineClockPort;
  idGenerator?: AgentEngineIdGeneratorPort;
}
