import type { DiscoveryObservation } from "../../../modules/planning";
import {
  captureDiscoveryExcerpt,
  mergeDiscoveryFileRead,
  type CapturedDiscoveryRead,
} from "./captureDiscoveryExcerpt";

/**
 * Store file text from a successful discovery read onto the observation.
 */
export function recordDiscoveryRead(
  observation: DiscoveryObservation,
  output: unknown,
  fallbackPath: string | undefined,
  reason: string,
): CapturedDiscoveryRead[] {
  const outputText =
    typeof output === "string" ? output : stringifyOutput(output);
  const captured = captureDiscoveryReads(output, outputText, fallbackPath);
  let files = observation.filesRead ?? [];
  for (const item of captured) {
    files = mergeDiscoveryFileRead(files, item, reason);
  }
  observation.filesRead = files;
  return captured;
}

function captureDiscoveryReads(
  output: unknown,
  outputText: string,
  fallbackPath: string | undefined,
): CapturedDiscoveryRead[] {
  const records = manyFileRecords(output);
  if (records.length > 0) {
    return records.map((record) =>
      captureDiscoveryExcerpt(JSON.stringify(record), recordPath(record) ?? fallbackPath),
    );
  }
  return [captureDiscoveryExcerpt(outputText, fallbackPath)];
}

function manyFileRecords(output: unknown): Record<string, unknown>[] {
  if (Array.isArray(output)) {
    return output.filter(isRecord);
  }
  if (isRecord(output) && Array.isArray(output.files)) {
    return output.files.filter(isRecord);
  }
  return [];
}

function recordPath(record: Record<string, unknown>): string | undefined {
  return typeof record.path === "string" ? record.path : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringifyOutput(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
