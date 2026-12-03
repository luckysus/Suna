import { useEffect, useState } from "react";
import { fetchJson } from "../../services/api";
import { desktopJson, isSteelDesktop } from "../../desktop/api";

type State = { status: "available" | "configured" | "unavailable" | "unknown"; message: string };
export type ParserStatus = {
  engines: Record<string, State>;
  file_types: Record<string, State & {engine: string}>;
  xlsx_builtin: State;
  xls_builtin: State;
  xlsb_builtin: State;
  libreoffice: State;
  remote_checked: boolean;
};
const labels: Record<string, string> = {builtin: "内置解析", markitdown: "MarkItDown", anydoc: "AnyDoc", mineru: "MinerU", paddleocr_vl_cloud: "PaddleOCR-VL Cloud", opendataloader: "OpenDataLoader", asr: "语音识别"};

async function desktopStatus(signal: AbortSignal): Promise<ParserStatus> {
  const { extensions } = await desktopJson<{ extensions: string[] }>("/api/desktop/knowledge/capabilities", { signal });
  const available = { status: "available" as const, message: "可使用 Suna 内置解析器" };
  const unavailable = { status: "unavailable" as const, message: "尚未接入 Suna 桌面端" };
  const file_types = Object.fromEntries(extensions.map(ext => [`.${ext}`, { ...available, engine: "builtin" }]));
  return { engines: { builtin: available }, file_types, xlsx_builtin: available, xls_builtin: available,
    xlsb_builtin: unavailable, libreoffice: unavailable, remote_checked: false };
}

export function parserFeedback(data: ParserStatus, filenames?: string[]) {
  if (!filenames) return [...Object.entries(data.engines).map(([engine, state]) => ({label: labels[engine] || engine, ...state})), {label: "Excel 内置解析", ...data.xlsx_builtin}, {label: "旧版 Excel 内置解析", ...data.xls_builtin}, {label: "Excel 二进制内置解析", ...data.xlsb_builtin}, {label: "旧版 Word / PPT 转换", ...data.libreoffice}];
  return [...new Set(filenames.map(name => name.includes(".") ? name.slice(name.lastIndexOf(".")).toLowerCase() : ""))].map(suffix => {
    const state = data.file_types[suffix];
    return {label: suffix || "无扩展名", ...(state || {status: "unavailable" as const, message: "不支持此文件类型，请转换格式"})};
  });
}

export default function KnowledgeParserStatus({kbId, filenames, settings, onResult}: {kbId?: string; filenames?: string[]; settings?: object; onResult?: (data: ParserStatus | null) => void}) {
  const [result, setResult] = useState<{key: string; data: ParserStatus} | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const body = settings ? JSON.stringify(settings) : undefined;
  const key = `${kbId || ""}:${refresh}:${body || ""}`;
  useEffect(() => {
    const controller = new AbortController();
    setError(""); setResult(null);
    const request = isSteelDesktop() ? desktopStatus(controller.signal) : fetchJson<ParserStatus>(`/api/knowledge-parsers/status${kbId ? `?kb_id=${encodeURIComponent(kbId)}` : ""}`, {signal: controller.signal, ...(body ? {method: "POST", body} : {})});
    request
      .then(data => {if (!controller.signal.aborted) setResult({key, data});})
      .catch(() => {if (!controller.signal.aborted) setError("解析器状态检测失败，请检查登录或网络后重试；当前可用性未知。");});
    return () => controller.abort();
  }, [kbId, key, body]);
  const data = result?.key === key ? result.data : null;
  useEffect(() => {onResult?.(data);}, [data, onResult]);
  return <section aria-label="解析器可用性" className="space-y-2 rounded-lg border border-slate-200 p-3 text-xs">
    <div className="flex items-center justify-between gap-2"><h4 className="font-medium">解析器可用性</h4><button type="button" className="underline" onClick={() => setRefresh(value => value + 1)}>重新检测解析器</button></div>
    <p className="text-slate-500">仅检查本地依赖和已保存配置，不发送文件或计费请求；配置就绪不代表远端服务可用。</p>
    <div role="status" aria-live="polite">{error || (!data ? "正在检测解析器配置…" : <ul className="space-y-1">{parserFeedback(data, filenames).map(item => <li key={item.label} className={item.status === "unavailable" ? "text-red-700" : item.status === "available" ? "text-emerald-700" : "text-amber-700"}>{item.label}：{item.message}</li>)}</ul>)}</div>
  </section>;
}
