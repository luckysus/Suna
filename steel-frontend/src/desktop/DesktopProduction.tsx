import { useEffect, useState, type FormEvent } from "react";
import { Database, Plus, Search, X } from "lucide-react";
import { ProductionRecordsTable } from "../components/search/SearchResultsPanel";
import { desktopJson } from "./api";

const productionPath = "/api/desktop/production";
const inputClass = "w-full min-w-0 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm";
const buttonClass = "inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--app-border)] px-3 py-2 text-sm hover:bg-[var(--app-surface-hover)] disabled:opacity-50";

type Material = "nb_microalloy" | "wear_resistant";
type Settings = { configured: boolean; production_schema: string; compute_schema: string };
type Column = { name: string; numeric: boolean };
type Draft = { id: string; column: string; kind: "exact" | "range"; value: string; min: string; max: string };
type Query = {
  material: Material;
  steel_grade: string;
  steel_mark: string;
  page: number;
  filters: ({ kind: "exact"; column: string; value: string }
    | { kind: "range"; column: string; min: number | null; max: number | null })[];
};
type Results = {
  production_columns: string[];
  production_records: Record<string, unknown>[];
  has_more: boolean;
};

export default function DesktopProduction() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [editing, setEditing] = useState(false);
  const [material, setMaterial] = useState<Material>("nb_microalloy");
  const [columns, setColumns] = useState<Column[]>([]);
  const [loadingColumns, setLoadingColumns] = useState(false);
  const [steelGrade, setSteelGrade] = useState("");
  const [steelMark, setSteelMark] = useState("");
  const [filters, setFilters] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ query: Query; data: Results } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void desktopJson<Settings>(productionPath + "/settings", { signal: controller.signal }).then(setSettings)
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!settings?.configured || editing) return;
    const controller = new AbortController();
    setLoadingColumns(true);
    const path = productionPath + "/columns?" + new URLSearchParams({ material });
    void desktopJson<{ columns: Column[] }>(path, { signal: controller.signal })
      .then(data => setColumns(data.columns))
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoadingColumns(false); });
    return () => controller.abort();
  }, [settings, material, editing]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = Object.fromEntries(new FormData(event.currentTarget));
    try {
      setSettings(await desktopJson<Settings>(productionPath + "/settings", {
        method: "PUT", body: JSON.stringify(form),
      }));
      setColumns([]);
      setFilters([]);
      setResult(null);
      setEditing(false);
    } catch (failure) {
      if (failure instanceof Error) setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function run(query: Query) {
    setBusy(true);
    setError("");
    try {
      const data = await desktopJson<Results>(productionPath + "/query", {
        method: "POST", body: JSON.stringify(query),
      });
      setResult({ query, data });
    } catch (failure) {
      if (failure instanceof Error) setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function changeFilter(id: string, change: Partial<Draft>) {
    setFilters(current => current.map(filter => filter.id === id ? { ...filter, ...change } : filter));
  }

  return (
    <section aria-label="生产查询" className="min-h-0 flex-1 overflow-y-auto px-5 py-6 md:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">生产查询</h1>
          {settings?.configured && !editing && <button type="button" className={buttonClass}
            disabled={busy} onClick={() => { setError(""); setEditing(true); }}>
            <Database size={16} aria-hidden="true" />数据源配置
          </button>}
        </header>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {!settings && !error && <p role="status" className="text-sm text-[var(--app-text-muted)]">正在读取数据源配置…</p>}
        {settings && (!settings.configured || editing) && (
          <form className="max-w-2xl space-y-4 rounded-xl border border-[var(--app-border)] p-4" onSubmit={event => void save(event)}>
            <p className="text-sm text-[var(--app-text-muted)]">填写原钢铁智能体的 PostgreSQL 只读连接。</p>
            <label className="block space-y-1 text-sm">
              <span>PostgreSQL 连接地址</span>
              <input type="password" name="url" autoComplete="off" required maxLength={2048} className={inputClass}
                placeholder="postgresql://user:password@host:5432/database" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm"><span>生产表 Schema</span>
                <input name="production_schema" required maxLength={63} defaultValue={settings.production_schema} className={inputClass} />
              </label>
              <label className="space-y-1 text-sm"><span>耐磨钢 Schema</span>
                <input name="compute_schema" required maxLength={63} defaultValue={settings.compute_schema} className={inputClass} />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              {editing && <button type="button" className={buttonClass} disabled={busy}
                onClick={() => { setError(""); setEditing(false); }}>取消</button>}
              <button className={buttonClass} disabled={busy}>{busy ? "正在连接…" : "连接并保存"}</button>
            </div>
          </form>
        )}
        {settings?.configured && !editing && <>
          <form onSubmit={event => {
            event.preventDefault();
            void run({
              material, steel_grade: material === "nb_microalloy" ? steelGrade : "",
              steel_mark: material === "nb_microalloy" ? steelMark : "", page: 0,
              filters: filters.map(filter => filter.kind === "exact"
                ? { kind: "exact", column: filter.column, value: filter.value }
                : { kind: "range", column: filter.column,
                    min: filter.min === "" ? null : Number(filter.min), max: filter.max === "" ? null : Number(filter.max) }),
            });
          }}>
            <fieldset disabled={busy} className="space-y-3 rounded-xl border border-[var(--app-border)] p-4">
              <div className="grid gap-3 md:grid-cols-3">
                <label className="space-y-1 text-sm"><span>材料</span>
                  <select value={material} className={inputClass} onChange={event => {
                    setMaterial(event.target.value as Material);
                    setColumns([]);
                    setFilters([]);
                    setResult(null);
                    setError("");
                  }}>
                    <option value="nb_microalloy">Nb 微合金钢</option>
                    <option value="wear_resistant">耐磨钢</option>
                  </select>
                </label>
                {material === "nb_microalloy" && <>
                  <label className="space-y-1 text-sm"><span>钢级代码或板坯钢种</span>
                    <input value={steelGrade} maxLength={128} onChange={event => setSteelGrade(event.target.value)} className={inputClass} />
                  </label>
                  <label className="space-y-1 text-sm"><span>出钢记号</span>
                    <input value={steelMark} maxLength={128} onChange={event => setSteelMark(event.target.value)} className={inputClass} />
                  </label>
                </>}
              </div>
              {filters.map((filter, index) => (
                <div className="flex flex-wrap items-center gap-2" key={filter.id}>
                  <select aria-label={`条件 ${index + 1} 字段`} className={`${inputClass} max-w-60`} value={filter.column}
                    onChange={event => changeFilter(filter.id, { column: event.target.value, kind: "exact" })}>
                    {columns.map(column => <option key={column.name}>{column.name}</option>)}
                  </select>
                  <select aria-label={`条件 ${index + 1} 匹配方式`} className={`${inputClass} max-w-32`} value={filter.kind}
                    onChange={event => changeFilter(filter.id, { kind: event.target.value as Draft["kind"] })}>
                    <option value="exact">等于</option>
                    {columns.find(column => column.name === filter.column)?.numeric && <option value="range">数值范围</option>}
                  </select>
                  {filter.kind === "exact"
                    ? <input className={`${inputClass} max-w-52`} aria-label={`条件 ${index + 1} 值`} required maxLength={128}
                        value={filter.value} onChange={event => changeFilter(filter.id, { value: event.target.value })} />
                    : <>
                      <input className={`${inputClass} max-w-32`} type="number" step="any" placeholder="最小值" aria-label={`条件 ${index + 1} 最小值`}
                        value={filter.min} onChange={event => changeFilter(filter.id, { min: event.target.value })} />
                      <input className={`${inputClass} max-w-32`} type="number" step="any" placeholder="最大值" aria-label={`条件 ${index + 1} 最大值`}
                        value={filter.max} onChange={event => changeFilter(filter.id, { max: event.target.value })} />
                    </>}
                  <button type="button" className={buttonClass} aria-label={`移除条件 ${index + 1}`}
                    onClick={() => setFilters(current => current.filter(item => item.id !== filter.id))}><X size={16} aria-hidden="true" /></button>
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" className={buttonClass} disabled={!columns.length || filters.length >= 12}
                  onClick={() => setFilters(current => [...current, { id: crypto.randomUUID(),
                    column: columns[0].name, kind: "exact", value: "", min: "", max: "" }])}>
                  <Plus size={16} aria-hidden="true" />添加筛选
                </button>
                <button className={buttonClass} disabled={loadingColumns || !columns.length}>
                  <Search size={16} aria-hidden="true" />查询
                </button>
              </div>
              {(loadingColumns || busy) && <p role="status" className="text-sm text-[var(--app-text-muted)]">
                {loadingColumns ? "正在读取数据字段…" : "正在查询…"}
              </p>}
            </fieldset>
          </form>
          {result && <section aria-label="生产记录" className="space-y-2">
            {result.data.production_records.length
              ? <div className="max-h-[55vh] overflow-auto rounded-xl border border-[var(--app-border)]">
                  <ProductionRecordsTable columns={result.data.production_columns} rows={result.data.production_records} />
                </div>
              : <p className="text-sm text-[var(--app-text-muted)]">未找到符合条件的生产数据。</p>}
            <nav aria-label="生产记录分页" className="flex items-center justify-end gap-2 text-sm">
              <button type="button" className={buttonClass} disabled={busy || result.query.page === 0}
                onClick={() => void run({ ...result.query, page: result.query.page - 1 })}>上一页</button>
              <span>第 {result.query.page + 1} 页</span>
              <button type="button" className={buttonClass} disabled={busy || !result.data.has_more}
                onClick={() => void run({ ...result.query, page: result.query.page + 1 })}>下一页</button>
            </nav>
          </section>}
        </>}
      </div>
    </section>
  );
}
