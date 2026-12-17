/**
 * Persist plan artifacts under `.mitii/plans/` as JSON + companion markdown.
 * Shared by desktop and VS Code hosts.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { randomBytes } from "node:crypto";
import type { PlanArtifact } from "@mitii/sdk";
import { serializePlanText, shortPlanTitle } from "@mitii/sdk";
import { shouldReuseSavedPlan } from "./shouldReuseSavedPlan.js";

export const PLAN_STORE_DIR = "plans" as const;

export interface SavedPlanRecord {
  schemaVersion: 1;
  savedAt: string;
  source: "plan_mode" | "plan_approval" | "agent";
  threadId?: string;
  plan: PlanArtifact;
}

export interface SavePlanOptions {
  workspaceRoot: string;
  plan: PlanArtifact;
  source: SavedPlanRecord["source"];
  threadId?: string;
  /** Injected clock for tests. */
  now?: Date;
  /** Injected id for tests. */
  id?: string;
  /**
   * When refining an existing plan, overwrite this relative path
   * (e.g. `.mitii/plans/….md`) and its sibling `.json` instead of minting new names.
   */
  existingMarkdownRelativePath?: string;
}

export interface SavePlanResult {
  absolutePath: string;
  relativePath: string;
  fileName: string;
  markdownPath: string;
  /** Workspace-relative markdown path for UI open links. */
  markdownRelativePath: string;
  savedAt: string;
}

export function mitiiPlansDir(workspaceRoot: string): string {
  return join(workspaceRoot, ".mitii", PLAN_STORE_DIR);
}

/**
 * Build a filesystem-safe plan basename:
 * `MM-DD-YYYY-HH-MM-<id>-<slug>`
 */
export function buildPlanFileBaseName(options: {
  plan: PlanArtifact;
  now?: Date;
  id?: string;
}): string {
  const stamp = formatTimestamp(options.now ?? new Date());
  const id = options.id ?? randomBytes(3).toString("hex");
  const slug = slugifyObjective(options.plan.objective);
  return `${stamp}-${id}-${slug}`;
}

/** Map JSON relative path ↔ markdown relative path. */
export function savedPlanMarkdownRelative(jsonRelativePath: string): string {
  return jsonRelativePath.replace(/\.json$/i, ".md");
}

/**
 * Persist a plan under `.mitii/plans/` as JSON (+ companion markdown).
 */
export function savePlanToWorkspace(options: SavePlanOptions): SavePlanResult {
  const root = options.workspaceRoot.trim();
  if (!root) {
    throw new Error("workspaceRoot is required to save a plan");
  }

  const now = options.now ?? new Date();
  const savedAt = now.toISOString();
  const plansDir = mitiiPlansDir(root);
  mkdirSync(plansDir, { recursive: true });

  let jsonName: string;
  let mdName: string;
  let absolutePath: string;
  let markdownPath: string;
  let relativePath: string;
  let markdownRelativePath: string;

  const requestedMd = options.existingMarkdownRelativePath?.trim();
  const existingMd =
    requestedMd &&
    shouldReuseSavedPlan({
      workspaceRoot: root,
      existingMarkdownRelativePath: requestedMd,
      nextObjective: options.plan.objective,
    })
      ? requestedMd
      : undefined;
  if (existingMd) {
    markdownRelativePath = existingMd.replace(/\\/g, "/");
    relativePath = markdownRelativePath.replace(/\.md$/i, ".json");
    jsonName = relativePath.split("/").pop() ?? "plan.json";
    mdName = markdownRelativePath.split("/").pop() ?? "plan.md";
    absolutePath = join(root, ...relativePath.split("/"));
    markdownPath = join(root, ...markdownRelativePath.split("/"));
    mkdirSync(dirname(absolutePath), { recursive: true });
  } else {
    const baseName = buildPlanFileBaseName({
      plan: options.plan,
      now,
      id: options.id,
    });
    jsonName = `${baseName}.json`;
    mdName = `${baseName}.md`;
    absolutePath = join(plansDir, jsonName);
    markdownPath = join(plansDir, mdName);
    relativePath = posix.join(".mitii", PLAN_STORE_DIR, jsonName);
    markdownRelativePath = posix.join(".mitii", PLAN_STORE_DIR, mdName);
  }

  const record: SavedPlanRecord = {
    schemaVersion: 1,
    savedAt,
    source: options.source,
    threadId: options.threadId,
    plan: options.plan,
  };

  writeFileSync(absolutePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  writeFileSync(
    markdownPath,
    [
      `# ${shortPlanTitle(options.plan.objective)}`,
      "",
      `- Saved: ${savedAt}`,
      `- Source: ${options.source}`,
      options.threadId ? `- Thread: ${options.threadId}` : undefined,
      "",
      serializePlanText(options.plan),
      "",
    ]
      .filter((line) => line !== undefined)
      .join("\n"),
    "utf8",
  );

  return {
    absolutePath,
    relativePath,
    fileName: jsonName,
    markdownPath,
    markdownRelativePath,
    savedAt,
  };
}

/** Local wall-clock stamp: `MM-DD-YYYY-HH-MM`. */
export function formatTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return [
    pad(date.getMonth() + 1),
    "-",
    pad(date.getDate()),
    "-",
    date.getFullYear(),
    "-",
    pad(date.getHours()),
    "-",
    pad(date.getMinutes()),
  ].join("");
}

function slugifyObjective(objective: string): string {
  const slug = objective
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "plan";
}
