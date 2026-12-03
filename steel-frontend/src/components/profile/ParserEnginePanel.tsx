import { useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { CheckCircle2, FileSearch, Loader2, Pencil, Save, X, XCircle } from "lucide-react";
import type { ParserEngineConfigInfo, ParserEngineId } from "../../types/rag";
import AppSelect from "../ui/AppSelect";

type Draft = Partial<ParserEngineConfigInfo>;
type ConnectionState = "idle" | "testing" | "success" | "failure";

interface ParserEnginePanelProps {
  engines: ParserEngineConfigInfo[];
  apiKeys: Record<ParserEngineId, string>;
  setApiKeys: Dispatch<SetStateAction<Record<ParserEngineId, string>>>;
  saveConfig: (engine: ParserEngineId, next?: Partial<ParserEngineConfigInfo>) => Promise<void>;
  checkConfig: (engine: ParserEngineId, next?: Partial<ParserEngineConfigInfo>) => Promise<void>;
  saving: boolean;
}

const CONTROL_CLASS = "mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-slate-900 outline-none focus:border-emerald-400 focus:ring-4 focus:ring-emerald-50";

const FALLBACK_ENGINES: ParserEngineConfigInfo[] = [
  {
    id: "mineru_cloud",
    name: "MinerU Cloud",
    description: "MinerU Cloud API",
    status: "unavailable",
    api_base: "https://mineru.net",
    model: "pipeline",
    api_key_configured: false,
    api_key_preview: "",
    batch_size: 200,
    file_is_ocr: true,
    enable_formula: true,
    enable_table: true,
    recognize_seal: false,
    recognize_table: true,
  },
  {
    id: "paddleocr_vl_cloud",
    name: "PaddleOCR-VL Cloud",
    description: "PaddleOCR-VL 云 API",
    status: "unavailable",
    api_base: "https://paddleocr.aistudio-app.com/api/v2/ocr/jobs",
    model: "PaddleOCR-VL-1.6",
    api_key_configured: false,
    api_key_preview: "",
    batch_size: 200,
    file_is_ocr: true,
    enable_formula: true,
    enable_table: true,
    recognize_seal: false,
    recognize_table: true,
  },
];

export default function ParserEnginePanel({ engines, apiKeys, setApiKeys, saveConfig, checkConfig, saving }: ParserEnginePanelProps) {
  const items = useMemo(() => FALLBACK_ENGINES.map(fallback => engines.find(item => item.id === fallback.id) || fallback), [engines]);
  const [selected, setSelected] = useState<ParserEngineId | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [testState, setTestState] = useState<ConnectionState>("idle");

  useEffect(() => {
    if (!selected) return;
    const current = items.find(item => item.id === selected);
    if (current) setDraft({ ...current });
  }, [items, selected]);

  const closeEditor = () => {
    setSelected(null);
    setTestState("idle");
  };

  const openEditor = (engine: ParserEngineConfigInfo) => {
    setSelected(engine.id);
    setDraft({ ...engine, ...(engine.id === "mineru_cloud" ? { model: engine.model || "pipeline" } : {}) });
    setError("");
    setNotice("");
    setTestState("idle");
  };

  const update = (patch: Draft) => {
    setDraft(prev => ({ ...prev, ...patch }));
    setTestState("idle");
  };

  const testConnection = async () => {
    if (!selected) return;
    setTestState("testing");
    setError("");
    setNotice("");
    try {
      await checkConfig(selected, draft);
      setTestState("success");
    } catch (err) {
      setTestState("failure");
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const save = async () => {
    if (!selected) return;
    setError("");
    setNotice("");
    try {
      await saveConfig(selected, draft);
      setNotice("解析引擎配置已保存");
      closeEditor();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">解析引擎</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-500">配置文档解析服务。凭证会加密保存，只返回脱敏状态。</p>
      </div>
      {(error || notice) && !selected && (
        <div className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${error ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"}`}>
          {error ? <XCircle size={16} /> : <CheckCircle2 size={16} />}
          <span>{error || notice}</span>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {items.map(engine => (
          <article key={engine.id} className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-emerald-300">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-600">
                <FileSearch size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-sm font-bold text-slate-900">{engine.name}</h3>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${engine.status === "available" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${engine.status === "available" ? "bg-emerald-500" : "bg-red-500"}`} />
                    {engine.status === "available" ? "可用" : "不可用"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{engine.description}</p>
                <p className="mt-3 truncate text-xs text-slate-400">{engine.model} · {engine.api_base}</p>
              </div>
              <button type="button" onClick={() => openEditor(engine)} className="shrink-0 rounded-lg border border-slate-200 p-2 text-slate-500 transition-colors hover:border-emerald-300 hover:text-emerald-600" aria-label={`配置${engine.name}`}>
                <Pencil size={16} />
              </button>
            </div>
          </article>
        ))}
      </div>
      {selected && (
        <div className="fixed inset-0 z-[90] bg-slate-950/30" onPointerDown={closeEditor}>
          <aside className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col overflow-y-auto bg-white shadow-2xl" onPointerDown={event => event.stopPropagation()}>
            <header className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="flex items-center gap-2 font-bold text-slate-900"><FileSearch size={18} className="text-emerald-600" />{items.find(item => item.id === selected)?.name}</h3>
                <p className="mt-1 text-xs text-slate-500">配置文档解析服务</p>
              </div>
              <button type="button" onClick={closeEditor} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100" aria-label="关闭"><X size={18} /></button>
            </header>
            <div className="flex-1 space-y-5 p-5">
              <Field label="Base URL"><input value={String(draft.api_base || "")} onChange={event => update({ api_base: event.target.value })} className={CONTROL_CLASS} placeholder="https://..." /></Field>
              <Field label="模型">
                {selected === "mineru_cloud" ? (
                  <AppSelect className="w-full" triggerClassName={CONTROL_CLASS} value={String(draft.model || "pipeline")} onChange={v => update({ model: v })} options={[{ value: "pipeline", label: "pipeline" }, { value: "vlm", label: "vlm" }, { value: "MinerU-HTML", label: "MinerU-HTML" }]} />
                ) : (
                  <input value={String(draft.model || "PaddleOCR-VL-1.6")} onChange={event => update({ model: event.target.value })} className={CONTROL_CLASS} placeholder="PaddleOCR-VL-1.6" />
                )}
              </Field>
              <Field label={selected === "mineru_cloud" ? "API Key" : "Token"}>
                <input type="password" autoComplete="new-password" value={apiKeys[selected]} onChange={event => { setApiKeys(prev => ({ ...prev, [selected]: event.target.value })); setTestState("idle"); }} className={CONTROL_CLASS} placeholder={draft.api_key_configured ? `已配置：${draft.api_key_preview}，留空保留` : "请输入凭证"} />
              </Field>
              {selected === "mineru_cloud" ? (
                <>
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">批量文件会由服务端自动分批处理，无需设置批量文件数。</p>
                  <Toggle label="文件已是 OCR 文本" checked={draft.file_is_ocr !== false} onChange={checked => update({ file_is_ocr: checked })} />
                  <Toggle label="公式识别" checked={draft.enable_formula !== false} onChange={checked => update({ enable_formula: checked })} />
                  <Toggle label="表格识别" checked={draft.enable_table !== false} onChange={checked => update({ enable_table: checked })} />
                </>
              ) : (
                <>
                  <Toggle label="印章识别" checked={draft.recognize_seal === true} onChange={checked => update({ recognize_seal: checked })} />
                  <Toggle label="表格识别" checked={draft.recognize_table !== false} onChange={checked => update({ recognize_table: checked })} />
                </>
              )}
            </div>
            <footer className="flex items-center gap-2 border-t border-slate-200 p-5">
              <button type="button" onClick={() => void testConnection()} disabled={saving || testState === "testing" || !String(draft.api_base || "").trim() || (!apiKeys[selected]?.trim() && !draft.api_key_configured)} className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-600 disabled:opacity-50">
                {testState === "testing" ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                测试连接
              </button>
              {testState !== "idle" && <span className={`min-w-0 truncate text-xs font-medium ${testState === "success" ? "text-emerald-600" : testState === "failure" ? "text-red-600" : "text-slate-500"}`}>{testState === "testing" ? "测试中..." : testState === "success" ? "测试连接成功" : "测试连接失败"}</span>}
              <div className="ml-auto flex shrink-0 items-center gap-2">
                <button type="button" onClick={closeEditor} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-600">取消</button>
                <button type="button" onClick={() => void save()} disabled={saving || !String(draft.api_base || "").trim() || !String(draft.model || "").trim()} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
                  {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  保存
                </button>
              </div>
            </footer>
          </aside>
        </div>
      )}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1.5 text-sm font-semibold text-slate-700"><span>{label}</span>{children}</label>;
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700"><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} />{label}</label>;
}
