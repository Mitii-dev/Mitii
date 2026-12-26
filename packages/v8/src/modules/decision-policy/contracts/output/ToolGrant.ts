import { z } from "zod";

import {
  APPROVAL_MODES,
  MAX_APPROVED_COMMANDS,
  TOOL_EFFECTS,
  WORKSPACE_EFFECTS,
} from "../../constants";
import { approvalSkipCategorySchema } from "../shared/ApprovalSkip";

export const workspaceEffectSchema = z.enum(WORKSPACE_EFFECTS);
export const toolEffectSchema = z.enum(TOOL_EFFECTS);
export const approvalModeSchema = z.enum(APPROVAL_MODES);
export type ApprovalMode = z.infer<typeof approvalModeSchema>;

export const commandRuleSchema = z
  .object({
    prefixes: z.array(z.string().min(1)).min(1),
    allowShellMetacharacters: z.boolean().default(false),
    maxOutputBytes: z.number().int().positive().optional(),
  })
  .strict();

export type CommandRule = z.infer<typeof commandRuleSchema>;

export const toolGrantLimitsSchema = z
  .object({
    maxToolCalls: z.number().int().nonnegative(),
    maxWallTimeMs: z.number().int().nonnegative(),
    maxOutputBytes: z.number().int().nonnegative(),
    maxConcurrentTools: z.number().int().nonnegative().optional(),
  })
  .strict();

export type ToolGrantLimits = z.infer<typeof toolGrantLimitsSchema>;

/**
 * Per-call mutation batch limits for write grants.
 * Protects provider output-token limits on large multi-file tasks.
 * Tool Runtime enforces hard caps; Agent Engine uses preferredBatchSize for prompting.
 */
export const mutationBudgetSchema = z
  .object({
    /** Absolute max structured patches in one apply_patch call. */
    maxPatchesPerCall: z.number().int().positive(),
    /** Absolute max unique file paths in one apply_patch call. */
    maxUniqueFilesPerCall: z.number().int().positive(),
    /** Soft cap on sum(oldText + newText) characters across patches. */
    maxPatchPayloadCharacters: z.number().int().positive(),
    /** Hint for the model: prefer batches around this many files. */
    preferredBatchSize: z.number().int().positive(),
    /** When true, Engine instructs the model to plan then batch strictly. */
    requireBatchedExecution: z.boolean(),
  })
  .strict();

export type MutationBudget = z.infer<typeof mutationBudgetSchema>;

/**
 * Unified scopes (S2C-SCOPES). Dual-written alongside legacy pathScopes /
 * mutationPathScopes / protectedPathGlobs during migration.
 */
export const unifiedGrantScopesSchema = z
  .object({
    readPaths: z.array(z.string().min(1)).min(1),
    writePaths: z.array(z.string().min(1)).optional(),
    protectedPaths: z.array(z.string().min(1)).optional(),
    commandPrefixes: z.array(z.string().min(1)).optional(),
    networkHosts: z.array(z.string().min(1)).optional(),
    mcpServerIds: z.array(z.string().min(1)).optional(),
    extraAllowedRoots: z.array(z.string().min(1)).max(20).optional(),
  })
  .strict();

export type UnifiedGrantScopes = z.infer<typeof unifiedGrantScopesSchema>;

export const toolGrantSchema = z
  .object({
    maximumWorkspaceEffect: workspaceEffectSchema,
    allowedTools: z.array(z.string().min(1)),
    allowedEffects: z.array(toolEffectSchema),
    /** @deprecated Prefer scopes.readPaths */
    pathScopes: z.array(z.string().min(1)).min(1),
    /** @deprecated Prefer scopes.writePaths */
    mutationPathScopes: z.array(z.string().min(1)).min(1).optional(),
    commandRules: z.array(commandRuleSchema).optional(),
    networkHosts: z.array(z.string().min(1)).optional(),
    approvalMode: approvalModeSchema,
    limits: toolGrantLimitsSchema,
    /** Present on write grants; omitted for read-only / none grants. */
    mutationBudget: mutationBudgetSchema.optional(),
    /**
     * When set (non-empty), only `mcp__{id}__*` tools from these servers may
     * pass grant/catalog checks. Omitted/empty = all MCP tools under effect.
     */
    allowedMcpServerIds: z.array(z.string().min(1).max(64)).max(5).optional(),
    /**
     * Host UX: skip approval asks for these categories when the tool is
     * already granted. Never invents tools. Copied from UserSafetyRules.
     */
    approvalSkipCategories: z.array(approvalSkipCategorySchema).optional(),
    /**
     * Paths that still require approval under auto-approve write skips.
     * @deprecated Prefer scopes.protectedPaths
     */
    protectedPathGlobs: z.array(z.string().min(1)).optional(),
    /**
     * Mutation relative paths must match this regex when set (mode profiles).
     */
    mutationRelativePathRegex: z.string().min(1).optional(),
    /**
     * Absolute filesystem roots the user approved for access outside the
     * workspace. PathContainment admits paths under these roots after
     * grant_expansion approval. Never inferred — only user-approved.
     */
    extraAllowedRoots: z.array(z.string().min(1)).max(20).optional(),
    /**
     * Exact argv lists the user approved for a command outside the granted
     * prefixes. Single-call authority: set only when settling that approval.
     * Never inferred.
     */
    approvedCommands: z
      .array(z.array(z.string().min(1)).min(1).max(64))
      .max(MAX_APPROVED_COMMANDS)
      .optional(),
    /** Unified scopes (S2C). Attached at emit when missing. */
    scopes: unifiedGrantScopesSchema.optional(),
  })
  .strict();

export type ToolGrant = z.infer<typeof toolGrantSchema>;
