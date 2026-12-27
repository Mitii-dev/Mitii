/**
 * File-backed discovery quality floor (S3A-DISCOVER) — thin bar for the pump.
 * Full sufficiency helpers live in PlanDiscoveryQuality (evacuated from engine).
 */

import type { DiscoveryBrief } from "../../../modules/planning";
import {
  countProductiveDiscoveryReads,
  isProductiveDiscoveryReadPath,
} from "./PlanDiscoveryQuality";

export function isProductiveDiscoveryPath(path: string): boolean {
  return isProductiveDiscoveryReadPath(path);
}

export function countProductiveReads(
  filesRead: readonly { path: string }[],
  isChangeSurface?: (path: string) => boolean,
): number {
  if (!isChangeSurface) return countProductiveDiscoveryReads(filesRead);
  const seen = new Set<string>();
  for (const file of filesRead) {
    if (isProductiveDiscoveryReadPath(file.path) || isChangeSurface(file.path)) {
      seen.add(file.path.replace(/\\/g, "/").toLowerCase());
    }
  }
  return seen.size;
}

export interface EnforceDiscoveryQualityFloorInput {
  brief: Pick<
    DiscoveryBrief,
    "filesRead" | "proposedChangeSurfaces" | "confidence"
  >;
  /** Plan mode / thorough agent big-task. */
  requireFloor: boolean;
  minProductiveReads?: number;
  searchCount?: number;
  minSearches?: number;
  /**
   * Paths the ask itself changes (e.g. the manifest for a dependency ask).
   * They count as productive even when the generic rule treats them as padding.
   */
  isChangeSurface?: (path: string) => boolean;
}

export interface EnforceDiscoveryQualityFloorResult {
  ok: boolean;
  productiveReads: number;
  reasonCodes: string[];
}

export function enforceDiscoveryQualityFloor(
  input: EnforceDiscoveryQualityFloorInput,
): EnforceDiscoveryQualityFloorResult {
  const productiveReads = countProductiveReads(
    input.brief.filesRead,
    input.isChangeSurface,
  );
  if (!input.requireFloor) {
    return {
      ok: true,
      productiveReads,
      reasonCodes: ["discovery_quality_floor_waived"],
    };
  }

  const minReads = input.minProductiveReads ?? 2;
  const reasonCodes: string[] = [];
  let ok = true;

  if (productiveReads < minReads) {
    ok = false;
    reasonCodes.push("discovery_quality_insufficient_reads");
  }
  if (
    input.minSearches != null &&
    (input.searchCount ?? 0) < input.minSearches
  ) {
    ok = false;
    reasonCodes.push("discovery_quality_insufficient_searches");
  }
  if (
    input.brief.confidence === "low" &&
    input.brief.proposedChangeSurfaces.length === 0
  ) {
    ok = false;
    reasonCodes.push("discovery_quality_low_confidence_empty");
  }

  if (ok) reasonCodes.push("discovery_quality_floor_passed");
  return { ok, productiveReads, reasonCodes };
}
