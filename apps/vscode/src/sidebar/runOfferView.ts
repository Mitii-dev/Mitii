import type { CampaignSurface } from '@mitii/sdk';
import type { RunOfferView } from '@mitii/ui-protocol';

/** Map campaign surface to the webview Fix verification offer (or clear). */
export function runOfferForWebview(
  surface: CampaignSurface,
): RunOfferView | null {
  if (
    !surface.showVerifyRepair ||
    surface.offer.kind !== 'verify_repair'
  ) {
    return null;
  }
  return {
    kind: 'verify_repair',
    label: surface.offer.label,
    prompt: surface.offer.prompt,
    ...(surface.offer.detail ? { detail: surface.offer.detail } : {}),
  };
}
