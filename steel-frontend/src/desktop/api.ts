export type ChatModel = {
  base_url: string;
  model: string;
  has_key: boolean;
};

export type ModelInput = Omit<ChatModel, "has_key"> & { api_key?: string; clear_key?: boolean };

export const desktopDocumentTypes = ".pdf,.docx,.xls,.xlsx,.csv,.txt,.md,.markdown,.html,.htm,.json";

export type DesktopSource = {
  chunk_id: number;
  document_id: string;
  file_name: string;
  mime_type: string;
  location:
    | { kind: "pdf_page"; page: number; bbox?: { x: number; y: number; width: number; height: number } | null }
    | { kind: "sheet_range"; sheet: string; range: string }
    | { kind: "heading"; path: string[] }
    | { kind: "text_offsets"; start: number; end: number };
  text: string;
};

export function desktopSourceLabel({ location }: DesktopSource) {
  switch (location.kind) {
    case "pdf_page": return `第 ${location.page} 页`;
    case "sheet_range": return `${location.sheet} · ${location.range}`;
    case "heading": return location.path.join(" › ");
    case "text_offsets": return "原文片段";
  }
}

export class DesktopRequestError extends Error {
  constructor(public readonly status: number, detail: string) {
    super(detail);
  }
}

export function isSteelDesktop() {
  return Boolean(steelDesktopToken());
}

export function steelDesktopToken() {
  return (globalThis as typeof globalThis & { __STEEL_DESKTOP_TOKEN__?: string }).__STEEL_DESKTOP_TOKEN__;
}

export async function desktopFetch(path: string, init: RequestInit = {}) {
  const token = steelDesktopToken();
  if (!token) throw new Error("请在钢铁智能体桌面应用中打开。");
  if (!path.startsWith("/api/")) throw new Error("桌面请求地址无效。");
  const headers = new Headers(init.headers);
  headers.set("x-steel-desktop-token", token);
  if (typeof init.body === "string") headers.set("content-type", "application/json");
  const response = await fetch(path, { ...init, cache: "no-store", headers });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new DesktopRequestError(
      response.status,
      typeof payload?.detail === "string" ? payload.detail : "桌面服务请求失败（" + response.status + "）。",
    );
  }
  return response;
}

export async function desktopJson<T>(path: string, init?: RequestInit): Promise<T> {
  return (await desktopFetch(path, init)).json() as Promise<T>;
}

export async function downloadDesktopFile(path: string, name: string) {
  const response = await desktopFetch(path);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
