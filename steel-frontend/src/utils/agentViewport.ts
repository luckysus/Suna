/** 与 Tailwind `max-md` 一致：手机端智能体侧栏默认收起。 */
export function isNarrowAgentViewport(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(max-width: 767px)").matches;
}
