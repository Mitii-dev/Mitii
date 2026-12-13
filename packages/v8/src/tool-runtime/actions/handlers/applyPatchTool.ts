import type { RegisteredTool } from "../../internal/ToolRegistry";
import {
  applyPatchInputSchema,
  applyPatchOutputSchema,
  defineTool,
} from "../../internal/ToolCatalog";
import { MutationError } from "../../internal/mutation";
import type { DiagnosticItem } from "../../contracts";
import {
  DEFAULT_FALLBACK_MUTATION_BUDGET,
  MAX_APPLY_PATCH_PATCHES,
} from "../../defaults";
import { executeApplyPatch } from "../ExecuteApplyPatch";
import { collectPostEditDiagnostics } from "../collectPostEditDiagnostics";

/** Model nudge = preferredBatchSize; Zod / grant hard max = MAX_APPLY_PATCH_PATCHES. */
const APPLY_PATCH_MODEL_MAX_ITEMS =
  DEFAULT_FALLBACK_MUTATION_BUDGET.preferredBatchSize;

export const applyPatchTool: RegisteredTool = {
  definition: defineTool({
    name: "apply_patch",
    effects: ["workspace_write"],
    description:
      `Apply structured oldText/newText patches inside a recoverable transaction. Arguments MUST be \`{ "patches": [ { "path", "oldText", "newText" } ] }\` — \`patches\` is a JSON array (not a string). Every patch carries its own \`path\`; do not send a flat \`{ path, oldText, newText }\` object. Default is exact unique oldText match (no regex). Set replaceAll=true to replace every exact occurrence in that file. Set fuzzyMatch=true for bounded recovery when exact oldText is missing (trim / indent / ±5 line window); ambiguous fuzzy hits return patch_fuzzy_ambiguous. Set dryRun=true to validate and preview without writing (checkpointId "dry_run"). Batch to the mutation budget on this grant (preferredBatchSize ${APPLY_PATCH_MODEL_MAX_ITEMS} / maxUniqueFilesPerCall; catalog hard max ${MAX_APPLY_PATCH_PATCHES}). Use minimal hunks — never rewrite many whole files in one response; continue across turns for large refactors. Create new files with oldText="". Empty oldText on an existing large file that shrinks the content is rejected as patch_too_destructive — use a minimal hunk instead. Distinct rejections: old_text_not_found, old_text_ambiguous, patch_fuzzy_ambiguous, patch_target_missing, patch_hash_mismatch, identical_old_and_new, patch_syntax_invalid, patch_too_destructive. For deletes use delete_file/delete_directory; for renames/moves use move_file.`,
    inputSchema: applyPatchInputSchema,
    outputSchema: applyPatchOutputSchema,
    modelInputSchema: {
      type: "object",
      properties: {
        patches: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: { type: "string" },
              oldText: { type: "string" },
              newText: { type: "string" },
              expectedHash: { type: "string" },
              replaceAll: { type: "boolean" },
              fuzzyMatch: { type: "boolean" },
            },
            required: ["path", "oldText", "newText"],
          },
          minItems: 1,
          maxItems: APPLY_PATCH_MODEL_MAX_ITEMS,
        },
        dryRun: { type: "boolean" },
      },
      required: ["patches"],
    },
    executeSupported: true,
  }),
  async execute(ctx) {
    if (!ctx.transactions) {
      throw new MutationError(
        "execution_failed",
        "Mutation transaction registry is not configured.",
      );
    }

    const parsed = applyPatchInputSchema.parse(ctx.arguments);
    if (parsed.dryRun === true) {
      return executeApplyPatch({
        arguments: ctx.arguments,
        grant: ctx.grant,
        workspaceRoot: ctx.workspaceRoot,
        fileSystem: ctx.ports.fileSystem,
        transactions: ctx.transactions,
        dirtyPaths: ctx.dirtyPaths,
        alreadyMutatedPaths: ctx.alreadyMutatedPaths,
      });
    }
    // Creates use oldText "". Baseline diagnostics on those paths throw in the
    // host TS service ("Could not find source file") and used to abort the
    // write before executeApplyPatch ran — skip creates for baseline.
    const existingPaths = [
      ...new Set(
        parsed.patches
          .filter((patch) => patch.oldText !== "")
          .map((patch) => patch.path),
      ),
    ];
    const diagnosticsPort = ctx.ports.diagnostics;
    const baseline =
      diagnosticsPort !== undefined && existingPaths.length > 0
        ? await safeReadDiagnostics(diagnosticsPort, {
            workspaceRoot: ctx.workspaceRoot,
            paths: existingPaths,
          })
        : [];

    const result = await executeApplyPatch({
      arguments: ctx.arguments,
      grant: ctx.grant,
      workspaceRoot: ctx.workspaceRoot,
      fileSystem: ctx.ports.fileSystem,
      transactions: ctx.transactions,
      dirtyPaths: ctx.dirtyPaths,
      alreadyMutatedPaths: ctx.alreadyMutatedPaths,
    });

    if (!diagnosticsPort || result.output.changedFiles.length === 0) {
      return result;
    }

    const postEdit = await collectPostEditDiagnostics({
      diagnostics: diagnosticsPort,
      workspaceRoot: ctx.workspaceRoot,
      changedPaths: result.output.changedFiles,
      baseline,
    });

    return {
      ...result,
      output: {
        ...result.output,
        ...(postEdit.newDiagnostics.length > 0
          ? { newDiagnostics: postEdit.newDiagnostics }
          : {}),
        postEditDiagnostics: {
          settled: postEdit.settled,
          errorCount: postEdit.errorCount,
          warningCount: postEdit.warningCount,
          infoCount: postEdit.infoCount,
          hintCount: postEdit.hintCount,
          requiresRepair: postEdit.requiresRepair,
        },
      },
    };
  },
};

async function safeReadDiagnostics(
  port: {
    readDiagnostics(params: {
      workspaceRoot: string;
      paths?: readonly string[];
    }): Promise<readonly DiagnosticItem[]>;
  },
  params: { workspaceRoot: string; paths: readonly string[] },
): Promise<DiagnosticItem[]> {
  try {
    return [...(await port.readDiagnostics(params))];
  } catch {
    // Never fail a successful mutation because diagnostics blew up.
    return [];
  }
}
