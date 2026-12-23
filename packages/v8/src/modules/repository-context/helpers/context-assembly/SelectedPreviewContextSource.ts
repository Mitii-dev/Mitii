import {
  CONTEXT_ASSEMBLY_DEFAULTS,
  CONTEXT_ASSEMBLY_IDS,
} from "./constants";

import type {
  ContextContentSource,
  ContextContentSourceContext,
  ContextContentSourceRequest,
  ContextContentSourceResult,
  WorkspaceFileContextSourceDependencies,
} from "./types";
import {
  previewMatchesLiveContent,
  resolveSnapshotFile,
} from "./previewFreshness";

export class SelectedPreviewContextSource
  implements ContextContentSource
{
  public readonly id =
    CONTEXT_ASSEMBLY_IDS
      .SELECTED_PREVIEW_SOURCE;

  public readonly priority =
    CONTEXT_ASSEMBLY_DEFAULTS
      .BUILTIN_SOURCE_PRIORITY;

  constructor(
    private readonly dependencies?:
      Partial<WorkspaceFileContextSourceDependencies>,
  ) {}

  public supports(
    request:
      ContextContentSourceRequest,
  ): boolean {
    return Boolean(
      request.item
        .retrievalCandidate
        ?.preview,
    ) &&
      request.representation !==
        "full_file" &&
      request.representation !==
        "exact_range";
  }

  public async load(
    request:
      ContextContentSourceRequest,
    context:
      ContextContentSourceContext,
  ): Promise<ContextContentSourceResult> {
    if (
      context.abortSignal
        ?.aborted
    ) {
      return {
        status:
          "unavailable",
        message:
          "Context loading was cancelled.",
      };
    }

    const candidate =
      request.item
        .retrievalCandidate;
    const preview =
      candidate?.preview
        ?.trim();
    const contentHash =
      candidate
        ?.contentHash;

    if (!preview) {
      return {
        status:
          "unavailable",
        message:
          "The retrieval candidate does not contain a preview.",
      };
    }

    const stale =
      await this.staleReason(
        request,
        context,
        preview,
      );
    if (stale) {
      return stale;
    }

    const representation =
      request.representation ===
        "symbol_signature" &&
      request.item
        .entityKind ===
        "symbol"
        ? "symbol_signature"
        : "targeted_excerpt";

    return {
      status:
        "loaded",
      content:
        preview,
      representation,
      ...(request.item
        .startLine !==
      undefined
        ? {
            startLine:
              request.item
                .startLine,
          }
        : {}),
      ...(request.item
        .endLine !==
      undefined
        ? {
            endLine:
              request.item
                .endLine,
          }
        : {}),
      ...(contentHash
        ? {
            contentHash:
              contentHash,
          }
        : {}),
    };
  }

  /**
   * Without a file system the preview is served as indexed. With one, a hit
   * whose file is gone is reported not_found, and a preview that no longer
   * matches the live lines is declined so a live source loads the file.
   */
  private async staleReason(
    request:
      ContextContentSourceRequest,
    context:
      ContextContentSourceContext,
    preview: string,
  ): Promise<ContextContentSourceResult | undefined> {
    const fileSystem =
      this.dependencies
        ?.fileSystem;
    if (!fileSystem) {
      return undefined;
    }

    const file =
      resolveSnapshotFile(
        context.snapshot,
        request.item
          .relativePath,
        request.item
          .rootId,
      );
    if (!file) {
      return {
        status:
          "not_found",
        message:
          "The indexed file is no longer in the workspace snapshot.",
      };
    }
    if (!file.providerPath) {
      return undefined;
    }

    let live: string;
    try {
      live =
        await fileSystem.readText(
          file.providerPath,
          {
            encoding:
              "utf8",
            maximumBytes:
              request
                .maximumBytes,
          },
        );
    } catch {
      return {
        status:
          "not_found",
        message:
          "The indexed file could not be read from disk.",
      };
    }

    return previewMatchesLiveContent(
      preview,
      live,
      request.item
        .startLine,
      request.item
        .endLine,
    )
      ? undefined
      : {
          status:
            "unavailable",
          message:
            "The indexed preview is stale; loading live content instead.",
        };
  }
}
