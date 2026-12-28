import { PLACEHOLDER_TEST_SCRIPT } from "../../verification";
import type {
  PlanArtifact,
  PlanStep,
  PlanningParsedInput,
  PlanningWorkspaceProject,
} from "../contracts";
import { DOCUMENT_FILE, TEST_COMMAND, TEST_SCRIPT_NAME } from "../rules";
import { startsExternalRuntime } from "./demoteExternalRuntimeVerify";
import { isVerifyPhase } from "./dropUnsoundPlanVerification";
import type { ObservedPackageScript } from "./extractPackageScripts";
import { listObservedTests } from "./listObservedTests";
import { isNonTerminatingCommand } from "./nonTerminatingCommand";

const MAX_PLAN_COMMANDS = 12;
const MAX_PHASE_STEPS = 20;
const STEP_ID = "verify-declared-tests";

export interface AddDeclaredTestVerifyResult {
  plan: PlanArtifact;
  /** The test command the engine declared, when it added one. */
  added?: string;
}

/**
 * A plan that changes code in a project with existing tests and a runnable
 * test script must run that script in Verify. A build or typecheck proves the
 * code compiles, not that it behaves. Adds nothing when the plan already
 * declares a test command, changes only documentation, or the project has no
 * tests on disk.
 */
export function addDeclaredTestVerify(
  plan: PlanArtifact,
  input: PlanningParsedInput,
): AddDeclaredTestVerifyResult {
  const projects = input.workspaceProjects ?? [];
  if (projects.length === 0) return { plan };
  if (declaredCommands(plan).some((command) => TEST_COMMAND.test(command))) {
    return { plan };
  }
  const changed = changedCodePaths(plan);
  if (changed.length === 0) return { plan };

  const observedTests = listObservedTests({
    filesRead: input.discoveryBrief?.filesRead ?? [],
    listings: input.discoveryBrief?.listings,
  });
  for (const project of owningProjects(projects, changed)) {
    if (!hasTests(project, observedTests)) continue;
    const script = runnableTestScript(project);
    if (!script) continue;
    const command = scriptInvocation(project, script);
    return { plan: withTestCommand(plan, command), added: command };
  }
  return { plan };
}

function declaredCommands(plan: PlanArtifact): string[] {
  return [
    ...plan.verification.commands,
    ...plan.phases.flatMap((phase) =>
      phase.steps.map((step) => step.verification?.trim() ?? ""),
    ),
  ].filter(Boolean);
}

function changedCodePaths(plan: PlanArtifact): string[] {
  const paths = new Set<string>();
  for (const phase of plan.phases) {
    if (isVerifyPhase(phase)) continue;
    for (const step of phase.steps) {
      for (const path of step.write ?? step.targetRefs) {
        const normalized = normalizePath(path);
        if (normalized && !DOCUMENT_FILE.test(normalized)) paths.add(normalized);
      }
    }
  }
  return [...paths];
}

/** Projects owning a changed path, nearest root first; the workspace root last. */
function owningProjects(
  projects: readonly PlanningWorkspaceProject[],
  changed: readonly string[],
): PlanningWorkspaceProject[] {
  const owners = new Map<string, PlanningWorkspaceProject>();
  for (const path of changed) {
    const owner = [...projects]
      .filter((project) => contains(projectRoot(project), path))
      .sort((a, b) => projectRoot(b).length - projectRoot(a).length)[0];
    if (owner) owners.set(owner.id, owner);
  }
  return [...owners.values()].sort(
    (a, b) => projectRoot(b).length - projectRoot(a).length,
  );
}

function hasTests(
  project: PlanningWorkspaceProject,
  observedTests: readonly string[],
): boolean {
  if ((project.testRoots?.length ?? 0) > 0) return true;
  const root = projectRoot(project);
  return observedTests.some((path) => contains(root, normalizePath(path)));
}

function runnableTestScript(project: PlanningWorkspaceProject): string | undefined {
  const scripts = project.scripts ?? {};
  const observed: ObservedPackageScript[] = Object.entries(scripts).map(
    ([name, command]) => ({ manifestPath: "package.json", name, command }),
  );
  const names = Object.keys(scripts)
    .filter((name) => TEST_SCRIPT_NAME.test(name))
    .sort((a, b) => Number(b === "test") - Number(a === "test"));
  return names.find((name) => {
    const command = scripts[name] ?? "";
    if (PLACEHOLDER_TEST_SCRIPT.test(command)) return false;
    if (isNonTerminatingCommand(command)) return false;
    return !startsExternalRuntime(command, observed);
  });
}

function scriptInvocation(project: PlanningWorkspaceProject, script: string): string {
  const manager = project.packageManager ?? "npm";
  const root = projectRoot(project);
  const run =
    script === "test" && manager !== "bun" ? "test" : `run ${script}`;
  if (!root) return `${manager} ${run}`;
  const dirFlag =
    manager === "npm" ? "--prefix" : manager === "pnpm" ? "--dir" : "--cwd";
  return `${manager} ${dirFlag} ${root} ${run}`;
}

function withTestCommand(plan: PlanArtifact, command: string): PlanArtifact {
  const commands =
    plan.verification.commands.includes(command) ||
    plan.verification.commands.length >= MAX_PLAN_COMMANDS
      ? plan.verification.commands
      : [...plan.verification.commands, command];
  const step: PlanStep = {
    id: uniqueStepId(plan),
    intent: "Run the project's declared test script",
    targetRefs: [],
    actionSummary: `Run \`${command}\`. It runs the existing tests and any test this plan adds.`,
    expectedOutcome: `\`${command}\` exits 0.`,
    verification: command,
    riskLevel: "low",
  };
  let placed = false;
  const phases = plan.phases.map((phase) => {
    if (placed || !isVerifyPhase(phase) || phase.steps.length >= MAX_PHASE_STEPS) {
      return phase;
    }
    placed = true;
    return { ...phase, steps: [...phase.steps, step] };
  });
  return { ...plan, phases, verification: { ...plan.verification, commands } };
}

function uniqueStepId(plan: PlanArtifact): string {
  const ids = new Set(plan.phases.flatMap((phase) => phase.steps.map((step) => step.id)));
  if (!ids.has(STEP_ID)) return STEP_ID;
  let index = 2;
  while (ids.has(`${STEP_ID}-${index}`)) index += 1;
  return `${STEP_ID}-${index}`;
}

function projectRoot(project: PlanningWorkspaceProject): string {
  const id = normalizePath(project.id);
  return id === "." ? "" : id;
}

function contains(root: string, path: string): boolean {
  return root === "" || path === root || path.startsWith(`${root}/`);
}

function normalizePath(path: string): string {
  return path.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
}
