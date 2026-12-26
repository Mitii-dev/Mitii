import type {
  AmbiguousSlotKind,
  ClarificationFactPatch,
} from "../../../modules/request-understanding";

export interface ClarificationOptionPayload {
  id: string;
  label: string;
  description?: string;
  recommended?: boolean;
  reason?: string;
}

export interface ClarificationSessionOption {
  id: string;
  label: string;
  description?: string;
  recommended?: boolean;
  reason?: string;
  patch: ClarificationFactPatch;
}

/**
 * Persisted on clarification suspend so resume can map option id → facts.
 */
export interface ClarificationSession {
  question: string;
  slotKind?: AmbiguousSlotKind | "intent";
  options: ClarificationSessionOption[];
}

export interface ClarificationPayload {
  clarificationPrompt: string;
  clarificationContext?: string[];
  clarificationOptions: ClarificationOptionPayload[];
  clarificationSession?: ClarificationSession;
}
