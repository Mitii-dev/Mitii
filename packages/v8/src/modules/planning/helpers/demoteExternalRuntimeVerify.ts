import { matchExternalRuntimeRunner } from "../../verification";
import type { PlanArtifact, PlanningParsedInput } from "../contracts";
import {
  extractPackageScripts,
  type ObservedPackageScript,
} from "./extractPackageScripts";

const PACKAGE_MANAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const VALUE_FLAGS = new Set(["--dir", "--prefix", "-C", "--cwd", "--filter", "-F", "-w", "--workspace"]);
const MAX_SCRIPT_HOPS = 3;
const MANUAL_QA_LIMIT = 12;

/**
 * A Verify step whose command starts a live browser or device runtime moves to
 * manual QA when the Verify phase declares another runnable check. When it is
 * the only Verify check it stays; run-time evidence then reports it honestly.
 */
export function demoteExternalRuntimeVerify(
  plan: PlanArtifact,
  input: PlanningParsedInput,
  isVerifyPhase: (phase: PlanArtifact["phases"][number]) => boolean,
): PlanArtifact {
  const scripts = (input.discoveryBrief?.filesRead ?? []).flatMap((file) =>
    file.excerpt ? extractPackageScripts(file.path, file.excerpt) : [],
  );
  const demoted: string[] = [];
  const phases = plan.phases.map((phase) => {
    if (!isVerifyPhase(phase)) return phase;
    const external = phase.steps.filter((step) =>
      startsExternalRuntime(step.verification, scripts),
    );
    const runnable = phase.steps.filter(
      (step) =>
        step.verification?.trim() &&
        !startsExternalRuntime(step.verification, scripts),
    );
    if (external.length === 0 || runnable.length === 0) return phase;
    demoted.push(...external.map((step) => step.verification!.trim()));
    return { ...phase, steps: phase.steps.filter((step) => !external.includes(step)) };
  });
  if (demoted.length === 0) return plan;
  const demotedKeys = new Set(demoted.map(normalizeCommand));
  const manualQa = [...plan.verification.manualQa];
  for (const command of demoted) {
    const note = `Run \`${command}\` where a browser/device is available`.slice(0, 300);
    if (!manualQa.includes(note)) manualQa.push(note);
  }
  return {
    ...plan,
    phases,
    verification: {
      ...plan.verification,
      commands: plan.verification.commands.filter(
        (command) => !demotedKeys.has(normalizeCommand(command)),
      ),
      manualQa: manualQa.slice(0, MANUAL_QA_LIMIT),
    },
  };
}

/** True when the command, or the package script it names, starts a live runtime. */
export function startsExternalRuntime(
  command: string | undefined,
  scripts: readonly ObservedPackageScript[],
  hops = 0,
): boolean {
  const value = command?.trim();
  if (!value) return false;
  if (/(?:^|\s)--(?:list|dry-run|help|version)\b/.test(value)) return false;
  if (matchExternalRuntimeRunner(value)) return true;
  if (hops >= MAX_SCRIPT_HOPS) return false;
  const name = scriptNameOf(value);
  if (!name) return false;
  const script = scripts.find((candidate) => candidate.name === name);
  if (!script || script.command.trim() === value) return false;
  return startsExternalRuntime(script.command, scripts, hops + 1);
}

function scriptNameOf(command: string): string | undefined {
  const tokens = command.split(/\s+/).filter(Boolean);
  if (!PACKAGE_MANAGERS.has(tokens[0] ?? "")) return undefined;
  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (token === "--") return undefined;
    if (VALUE_FLAGS.has(token)) {
      index += 1;
      continue;
    }
    if (token.startsWith("-")) continue;
    if (token === "run" || token === "run-script") continue;
    return token;
  }
  return undefined;
}

function normalizeCommand(command: string): string {
  return command.trim().replace(/\s+/g, " ").toLowerCase();
}
