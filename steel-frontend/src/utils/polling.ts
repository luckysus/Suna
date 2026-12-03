/** True while the tab is visible; background tabs do not burn request quota. */
export function pageVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState === "visible";
}

/** Run `refresh` as soon as the tab becomes visible again. Returns an unsubscriber. */
export function refreshWhenVisible(refresh: () => void): () => void {
  if (typeof document === "undefined") return () => undefined;
  const handler = () => { if (pageVisible()) refresh(); };
  document.addEventListener("visibilitychange", handler);
  return () => document.removeEventListener("visibilitychange", handler);
}
