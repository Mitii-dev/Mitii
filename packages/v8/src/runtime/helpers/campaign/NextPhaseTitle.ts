/** Name of the phase after the active one. Later phase bodies stay out of the brief. */
export function nextPhaseTitle(
  plan:
    | {
        phases?: ReadonlyArray<{ id: string; name: string }>;
      }
    | undefined,
  campaign?: { activePhaseId?: string } | null,
): string | undefined {
  const phases = plan?.phases ?? [];
  if (phases.length === 0) return undefined;
  const activeId = campaign?.activePhaseId ?? phases[0]?.id;
  const index = phases.findIndex((phase) => phase.id === activeId);
  if (index < 0) return undefined;
  return phases[index + 1]?.name;
}
