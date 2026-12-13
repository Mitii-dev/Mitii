interface PhaseWriteSource {
  id?: string;
  steps?: ReadonlyArray<{
    targetRefs?: readonly string[];
    likelyModify?: readonly string[];
  }>;
}

function normalizePath(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
}

function isPathRef(value: string): boolean {
  return value.includes("/") || /\.[A-Za-z0-9]+$/.test(value);
}

function matchesTarget(path: string, target: string): boolean {
  const left = normalizePath(path);
  const right = normalizePath(target);
  if (!left || !right) return false;
  return (
    left === right ||
    left.startsWith(`${right}/`) ||
    right.startsWith(`${left}/`)
  );
}

function phasePaths(phase: PhaseWriteSource | undefined): string[] {
  const paths: string[] = [];
  for (const step of phase?.steps ?? []) {
    for (const ref of [...(step.targetRefs ?? []), ...(step.likelyModify ?? [])]) {
      const trimmed = ref.trim();
      if (trimmed && isPathRef(trimmed)) paths.push(trimmed);
    }
  }
  return paths;
}

/** First write that belongs only to a later phase while the active phase is open. */
export function laterPhaseWritePath(input: {
  plan?: { phases?: readonly PhaseWriteSource[] };
  activePhaseId?: string;
  paths: readonly string[];
}): string | undefined {
  const phases = input.plan?.phases ?? [];
  if (!input.activePhaseId || phases.length === 0 || input.paths.length === 0) {
    return undefined;
  }
  const activeIndex = phases.findIndex((phase) => phase.id === input.activePhaseId);
  if (activeIndex < 0) return undefined;
  const activePaths = phasePaths(phases[activeIndex]);
  const earlierPaths = phases
    .slice(0, activeIndex)
    .flatMap((phase) => phasePaths(phase));
  const laterPaths = phases.slice(activeIndex + 1).flatMap((phase) => phasePaths(phase));
  if (laterPaths.length === 0) return undefined;
  for (const path of input.paths) {
    const onActive = activePaths.some((target) => matchesTarget(path, target));
    const onEarlier = earlierPaths.some((target) => matchesTarget(path, target));
    const onLater = laterPaths.some((target) => matchesTarget(path, target));
    if (onLater && !onActive && !onEarlier) return path;
  }
  return undefined;
}
