import {
  isNonLaunchingCommand,
  matchExternalRuntimeConfig,
  matchExternalRuntimeRunner,
} from "../../verification";
import type { PlanArtifact, PlanStep, PlanningParsedInput } from "../contracts";
import {
  extractPackageScripts,
  type ObservedPackageScript,
} from "./extractPackageScripts";

const PACKAGE_MANAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const VALUE_FLAGS = new Set(["--dir", "--prefix", "-C", "--cwd", "--filter", "-F", "-w", "--workspace"]);
const MAX_SCRIPT_HOPS = 3;
const MANUAL_QA_LIMIT = 12;

type Phase = PlanArtifact["phases"][number];

/**
 * A Verify check (a Verify step's command or a `verification.commands` entry)
 * that starts a live browser or device runtime moves to manual QA when the plan
 * declares another runnable check. When it is the only check it stays;
 * run-time evidence then reports it honestly.
 */
export function demoteExternalRuntimeVerify(
  plan: PlanArtifact,
  input: PlanningParsedInput,
  isVerifyPhase: (phase: Phase) => boolean,
): PlanArtifact {
  const observed = (input.discoveryBrief?.filesRead ?? []).flatMap((file) =>
    file.excerpt ? extractPackageScripts(file.path, file.excerpt) : [],
  );
  const scripts = [
    ...observed,
    ...planDefinedScripts(plan).filter(
      (script) => !observed.some((existing) => existing.name === script.name),
    ),
  ];
  const planCreated = planCreatedRuntimeScript(plan, isVerifyPhase);
  const isExternal = (command: string | undefined) =>
    startsExternalRuntime(command, scripts, { planCreated });
  const verifySteps = plan.phases
    .filter(isVerifyPhase)
    .flatMap((phase) => phase.steps)
    .filter((step) => step.verification?.trim());
  const externalSteps = verifySteps.filter((step) => isExternal(step.verification));
  const commands = plan.verification.commands.filter((command) => command.trim());
  const externalCommands = commands.filter((command) => isExternal(command));
  const runnable =
    verifySteps.some((step) => !isExternal(step.verification)) ||
    commands.some((command) => !isExternal(command));
  if (!runnable || externalSteps.length + externalCommands.length === 0) return plan;

  const demoted = [
    ...externalSteps.map((step) => step.verification!.trim()),
    ...externalCommands.map((command) => command.trim()),
  ];
  const demotedKeys = new Set(demoted.map(normalizeCommand));
  const phases = plan.phases.map((phase) => {
    if (!isVerifyPhase(phase)) return phase;
    const kept = phase.steps.filter((step) => !externalSteps.includes(step));
    if (kept.length === phase.steps.length) return phase;
    // Schema requires a non-empty step list; keep the row without its command.
    return { ...phase, steps: kept.length > 0 ? kept : [stripVerifyCommand(phase.steps[0]!)] };
  });
  const manualQa = [...plan.verification.manualQa];
  for (const command of new Set(demoted)) {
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
  options: { hops?: number; planCreated?: (command: string) => boolean } = {},
): boolean {
  const value = command?.trim();
  if (!value) return false;
  if (isNonLaunchingCommand(value)) return false;
  if (matchExternalRuntimeRunner(value)) return true;
  if (options.planCreated?.(value)) return true;
  const hops = options.hops ?? 0;
  if (hops >= MAX_SCRIPT_HOPS) return false;
  const name = scriptNameOf(value);
  if (!name) return false;
  const script = scripts.find((candidate) => candidate.name === name);
  if (!script || script.command.trim() === value) return false;
  return startsExternalRuntime(script.command, scripts, { ...options, hops: hops + 1 });
}

/**
 * A command that runs a file this plan writes belongs to a live-runtime suite
 * when the writing step names a runner or runner config, or the plan writes a
 * runner config (`wdio.*.conf.*`, `playwright.config.*`, …).
 */
export function planCreatedRuntimeScript(
  plan: PlanArtifact,
  isVerifyPhase: (phase: Phase) => boolean,
): (command: string) => boolean {
  const writers = plan.phases.flatMap((phase) =>
    phase.steps.map((step) => ({
      step,
      paths: (step.write ?? (isVerifyPhase(phase) ? [] : step.targetRefs)).map(normalizePath),
    })),
  );
  const writesConfig = writers.some(({ paths }) =>
    paths.some((path) => matchExternalRuntimeConfig(path)),
  );
  return (command) => {
    const tokens = new Set(command.split(/\s+/).map(normalizePath).filter(Boolean));
    return writers.some(
      ({ step, paths }) =>
        paths.some((path) => tokens.has(path)) && (writesConfig || stepNamesRunner(step)),
    );
  };
}

const MANIFEST_PATH = /(?:^|[\\/])package\.json$/i;
const SCRIPT_PAIR = /"([\w:.@/-]{1,80})"\s*:\s*"([^"\n]{1,200})"/g;

/**
 * Scripts a step that writes or targets a package manifest says it adds
 * (`"test:profile": "tsx scripts/runProfile.ts"` in its text), so a Verify
 * command naming one can be followed to the file it runs.
 */
export function planDefinedScripts(plan: PlanArtifact): ObservedPackageScript[] {
  const scripts: ObservedPackageScript[] = [];
  for (const step of plan.phases.flatMap((phase) => phase.steps)) {
    const manifest = [...(step.write ?? []), ...step.targetRefs]
      .map(normalizePath)
      .find((path) => MANIFEST_PATH.test(path));
    if (!manifest) continue;
    const text = [step.intent, step.actionSummary, step.expectedOutcome].join("\n");
    for (const [, name, command] of text.matchAll(SCRIPT_PAIR)) {
      if (!scripts.some((script) => script.name === name)) {
        scripts.push({ manifestPath: manifest, name: name!, command: command!.trim() });
      }
    }
  }
  return scripts;
}

function stepNamesRunner(step: PlanStep): boolean {
  const text = [step.intent, step.actionSummary, step.expectedOutcome].join(" ");
  return (
    Boolean(matchExternalRuntimeRunner(text)) ||
    text.split(/\s+/).some((token) => matchExternalRuntimeConfig(token))
  );
}

function normalizePath(path: string): string {
  return path.trim().replace(/^['"`]+|['"`]+$/g, "").replace(/^\.\//, "");
}

function stripVerifyCommand(step: PlanStep): PlanStep {
  const { verification: _verification, expectedExit: _exit, expectOutput: _output, ...rest } = step;
  return rest;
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
