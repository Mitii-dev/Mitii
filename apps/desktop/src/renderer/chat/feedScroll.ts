/** Stick-to-bottom rules shared by the chat feed and terminal output panes. */

/** How close to the end (px) still counts as "following the latest output". */
export const FOLLOW_THRESHOLD_PX = 48;

export interface ScrollMetrics {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}

/** True when the viewport shows the end of its content. */
export function isFollowingEnd(
  metrics: ScrollMetrics,
  thresholdPx = FOLLOW_THRESHOLD_PX,
): boolean {
  const distance =
    metrics.scrollHeight - metrics.clientHeight - metrics.scrollTop;
  return distance <= thresholdPx;
}
