export type AgentScrollMetrics = {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
};

export const AGENT_SCROLL_THROTTLE_MS = 80;

export function getAgentScrollDelay(
  now: number,
  lastScrollAt: number,
  interval = AGENT_SCROLL_THROTTLE_MS,
) {
  if (!Number.isFinite(lastScrollAt) || lastScrollAt <= 0) return 0;
  return Math.max(0, interval - Math.max(0, now - lastScrollAt));
}

export function isAgentScrollNearBottom(
  metrics: AgentScrollMetrics,
  threshold = 64,
) {
  return metrics.scrollHeight - metrics.scrollTop - metrics.clientHeight <= threshold;
}
