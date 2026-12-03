import { useEffect, useState } from "react";
import { desktopFetch, isSteelDesktop } from "../../desktop/api";

export default function useKnowledgeRawUrl(path: string | null) {
  const desktop = isSteelDesktop();
  const [result, setResult] = useState<{ path: string; url?: string; error?: string }>();
  useEffect(() => {
    if (!desktop || !path) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    void desktopFetch(path, { signal: controller.signal }).then(response => response.blob()).then(blob => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setResult({ path, url: objectUrl });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ path, error: error.message });
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setResult(current => current?.path === path ? undefined : current);
    };
  }, [desktop, path]);
  if (!desktop) return { url: path ?? undefined, error: undefined };
  return result?.path === path ? result : {};
}
