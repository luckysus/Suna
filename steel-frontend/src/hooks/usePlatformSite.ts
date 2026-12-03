import { useEffect, useState } from "react";
import { API_BASE } from "../services/api";

export type PlatformSite = {
  name?: string;
  logo_url?: string;
  announcement?: string;
  contact_email?: string;
  help_url?: string;
  terms_url?: string;
  maintenance?: boolean;
};

let cached: { at: number; value: PlatformSite } | null = null;
let pending: Promise<PlatformSite> | null = null;

function load(): Promise<PlatformSite> {
  if (cached && Date.now() - cached.at < 60_000) return Promise.resolve(cached.value);
  pending ??= fetch(`${API_BASE}/api/platform/site`, { credentials: "same-origin" })
    .then((response) => (response.ok ? response.json() : {}))
    .catch(() => ({}))
    .then((value: PlatformSite) => {
      cached = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

export default function usePlatformSite() {
  const [site, setSite] = useState<PlatformSite | null>(cached?.value ?? null);
  useEffect(() => {
    let active = true;
    const sync = () => {
      load().then((value) => active && setSite(value));
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    sync();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return site;
}