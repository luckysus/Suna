import KnowledgeGalleryPolicy from "./KnowledgeGalleryPolicy";
import { useEffect, useState, type ReactNode } from "react";
import { Database, HardDrive, RefreshCw } from "lucide-react";
import useKnowledgeInteraction from "../knowledge/useKnowledgeInteraction";
import { knowledgeInfrastructureRequest } from "../../services/knowledgeWorkspace";
import AppSelect from "../ui/AppSelect";

type Storage = { id: string; name: string; provider: string; status: string; revision: number; is_default?: boolean; config?: Record<string, unknown> };
type StorageType = { type: string; display_name: string; requires_bucket: boolean; supports_signed_url: boolean };
type Vector = { id: string; name: string; engine_type: string; status: string; revision: number; connection_config?: Record<string, unknown>; index_config?: Record<string, number | string> };
type StorageDraft = { name: string; provider: string; root: string; endpoint: string; bucket: string; access_key_id: string; secret_access_key: string; path_prefix: string; region: string; use_ssl: boolean; force_path_style: boolean; temporary_bucket_name: string; temporary_region: string; temporary_endpoint: string; temporary_root: string };
type VectorDraft = { name: string; engine_type: string; addr: string; username: string; password: string; api_key: string; database: string; index_name: string; dimension: string; shards_num: string; replica_number: string; http_port: string; hnsw_m: string; hnsw_ef_construction: string; hnsw_ef_search: string; knn_engine: string };
const indexFields: Record<string, [string, string]> = { qdrant: ["shard_number", "replication_factor"], elasticsearch: ["number_of_shards", "number_of_replicas"], opensearch: ["number_of_shards", "number_of_replicas"], milvus: ["shards_num", "replica_number"], weaviate: ["desired_shard_count", "replication_factor"], doris: ["buckets_num", "replication_num"], tencent_vectordb: ["shards_num", "replica_number"] };

const field = "mt-1.5 h-10 w-full rounded-xl border border-[var(--app-border)] bg-transparent px-3 text-sm text-[var(--app-text)] outline-none transition focus:border-[var(--app-accent)] focus:ring-2 focus:ring-[var(--app-border)]";
const ghostBtn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--app-border)] bg-transparent px-3 text-sm font-medium text-[var(--app-text-muted)] transition hover:bg-[var(--app-surface-hover)] disabled:opacity-50";
const primaryBtn = "inline-flex h-10 items-center justify-center rounded-xl bg-[var(--app-accent)] px-4 text-sm font-semibold text-[var(--app-bg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const dangerBtn = "inline-flex h-9 items-center justify-center rounded-xl border border-red-200 bg-transparent px-3 text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50";
const emptyStorage = (): StorageDraft => ({ name: "", provider: "local", root: "", endpoint: "", bucket: "", access_key_id: "", secret_access_key: "", path_prefix: "", region: "", use_ssl: true, force_path_style: false, temporary_bucket_name: "", temporary_region: "", temporary_endpoint: "", temporary_root: "" });
const emptyVector = (): VectorDraft => ({ name: "", engine_type: "qdrant", addr: "", username: "", password: "", api_key: "", database: "", index_name: "steel_embeddings", dimension: "1024", shards_num: "1", replica_number: "1", http_port: "8030", hnsw_m: "16", hnsw_ef_construction: "100", hnsw_ef_search: "100", knn_engine: "lucene" });

const configText = (value: unknown) => (value == null ? "" : String(value));
const storageDraftFor = (item: Storage): StorageDraft => {
  const config = item.config || {};
  return { ...emptyStorage(), name: item.name, provider: item.provider, root: configText(config.root), endpoint: configText(config.endpoint), bucket: configText(config.bucket_name), access_key_id: "", secret_access_key: "", path_prefix: configText(config.path_prefix), region: configText(config.region), use_ssl: config.use_ssl !== false, force_path_style: config.force_path_style === true, temporary_bucket_name: configText(config.temporary_bucket_name), temporary_region: configText(config.temporary_region), temporary_endpoint: configText(config.temporary_endpoint), temporary_root: configText(config.temporary_root) };
};
const vectorDraftFor = (item: Vector): VectorDraft => {
  const config = item.connection_config || {}, index = item.index_config || {};
  const fields = indexFields[item.engine_type];
  return { ...emptyVector(), name: item.name, engine_type: item.engine_type, addr: configText(config.addr ?? config.host), username: configText(config.username), password: "", api_key: "", database: configText(config.database), index_name: String(index.index_name ?? "steel_embeddings"), dimension: String(index.dimension ?? 1024), shards_num: String(fields ? index[fields[0]] ?? 1 : 1), replica_number: String(fields ? index[fields[1]] ?? 1 : 1), http_port: String(config.http_port ?? "8030"), hnsw_m: String(index.hnsw_m ?? 16), hnsw_ef_construction: String(index.hnsw_ef_construction ?? 100), hnsw_ef_search: String(index.hnsw_ef_search ?? 100), knn_engine: String(index.knn_engine ?? "lucene") };
};

function editedConfig<T extends object>(original: Record<string, unknown> | undefined, initial: T, draft: T, fields: Partial<Record<keyof T, string>>, secrets: (keyof T)[]) {
  const config = { ...original };
  for (const fieldKey of Object.keys(fields) as (keyof T)[]) {
    const value = draft[fieldKey];
    if (secrets.includes(fieldKey) && (!value || value === "***")) continue;
    if (value !== initial[fieldKey]) config[fields[fieldKey]!] = value;
  }
  return config;
}

function PanelCard({ title, description, icon, children, action }: { title: string; description: string; icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--app-border)] bg-[var(--app-surface)] px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-base font-bold text-[var(--app-text)]">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-accent)]">{icon}</span>
            {title}
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--app-text-muted)]">{description}</p>
        </div>
        {action}
      </div>
      <div className="space-y-4 p-5">{children}</div>
    </section>
  );
}

function StatusChip({ active }: { active: boolean }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${active ? "bg-[var(--app-surface)] text-[var(--app-text)] ring-[var(--app-border)]" : "bg-[var(--app-surface)] text-[var(--app-text-muted)] ring-[var(--app-border)]"}`}>
      {active ? "启用" : "停用"}
    </span>
  );
}

function FieldLabel({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm font-medium text-[#5d4939]">{label}{children}</label>;
}

export default function KnowledgeInfrastructurePanel() {
  const [tab, setTab] = useState<"storage" | "vector">("storage");
  const [storages, setStorages] = useState<Storage[]>([]), [vectors, setVectors] = useState<Vector[]>([]);
  const [storageTypes, setStorageTypes] = useState<StorageType[]>([]);
  const [error, setError] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const [storageDraft, setStorageDraft] = useState<StorageDraft>(emptyStorage()), [vectorDraft, setVectorDraft] = useState<VectorDraft>(emptyVector());

  const load = async () => {
    const [storage, storageTypeResponse, vector] = await Promise.all([
      knowledgeInfrastructureRequest<{ storage_backends: Storage[] }>("/knowledge-storage"),
      knowledgeInfrastructureRequest<{ types: StorageType[] }>("/knowledge-storage/types"),
      knowledgeInfrastructureRequest<{ vector_stores: Vector[] }>("/knowledge-vectors"),
    ]);
    setStorages(storage.storage_backends); setStorageTypes(storageTypeResponse.types); setVectors(vector.vector_stores);
  };
  const showError = (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason));
  useEffect(() => { void load().catch(showError); }, []);
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(""); setMessage(""); try { await fn(); await load(); } catch (reason) { showError(reason); } finally { setBusy(false); } };
  const storageConfig = (draft: StorageDraft) => draft.provider === "local" ? Object.fromEntries(Object.entries({ root: draft.root, temporary_root: draft.temporary_root }).filter(([, value]) => value)) : { ...Object.fromEntries(Object.entries({ endpoint: draft.endpoint, bucket_name: draft.bucket, access_key_id: draft.access_key_id, secret_access_key: draft.secret_access_key, path_prefix: draft.path_prefix, temporary_bucket_name: draft.temporary_bucket_name, temporary_endpoint: draft.temporary_endpoint, ...(draft.provider === "oss" ? {} : { region: draft.region, temporary_region: draft.temporary_region }) }).filter(([, value]) => value)), use_ssl: draft.use_ssl, ...(draft.provider === "oss" ? {} : { force_path_style: draft.force_path_style }) };
  const vectorConfig = (draft: VectorDraft) => draft.engine_type === "sqlite" ? {} : Object.fromEntries(Object.entries(draft.engine_type === "pgvector" ? { addr: draft.addr, username: draft.username, password: draft.password, database: draft.database } : { addr: draft.addr, username: draft.username, password: draft.password, api_key: draft.api_key, database: draft.database, http_port: draft.http_port }).filter(([, value]) => value));
  const vectorIndex = (draft: VectorDraft) => {
    const fields = indexFields[draft.engine_type];
    return { dimension: Number(draft.dimension), ...(draft.engine_type === "sqlite" ? {} : { index_name: draft.index_name }), ...(fields ? { [fields[0]]: Number(draft.shards_num), [fields[1]]: Number(draft.replica_number) } : {}), ...(["pgvector", "opensearch"].includes(draft.engine_type) ? { hnsw_m: Number(draft.hnsw_m), hnsw_ef_construction: Number(draft.hnsw_ef_construction), hnsw_ef_search: Number(draft.hnsw_ef_search) } : {}), ...(draft.engine_type === "opensearch" ? { knn_engine: draft.knn_engine } : {}) };
  };
  const createStorage = () => run(async () => { await knowledgeInfrastructureRequest("/knowledge-storage", "POST", { name: storageDraft.name, provider: storageDraft.provider, config: storageConfig(storageDraft) }); setMessage("存储实例已创建"); setStorageDraft(emptyStorage()); });
  const createVector = () => run(async () => { await knowledgeInfrastructureRequest("/knowledge-vectors", "POST", { name: vectorDraft.name, engine_type: vectorDraft.engine_type, connection_config: vectorConfig(vectorDraft), index_config: vectorIndex(vectorDraft) }); setMessage("向量存储实例已创建"); setVectorDraft(emptyVector()); });

  return (
    <section className="settings-content space-y-5">
      <header>
        <h2 className="text-xl font-bold text-[#2b2118]">知识库基础设施</h2>
        <p className="mt-1 text-sm text-[#7d7065]">管理知识库原文存储和向量索引实例。密钥只在配置时输入，列表只显示掩码。</p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-1" role="tablist" aria-label="存储类型">
          {([["storage", "原文存储", HardDrive], ["vector", "向量存储", Database]] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold transition ${tab === key ? "bg-[var(--app-accent)] text-[var(--app-bg)]" : "text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)]"}`}
              onClick={() => setTab(key)}
            >
              <Icon size={15} strokeWidth={1.8} />
              {label}
            </button>
          ))}
        </div>
        <button type="button" className={`${ghostBtn} ml-auto`} disabled={busy} onClick={() => void run(load)}>
          <RefreshCw size={14} className={busy ? "animate-spin" : undefined} />
          刷新
        </button>
      </div>

      {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p> : null}
      {message ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-700">{message}</p> : null}

      {tab === "storage"
        ? <StorageManager items={storages} types={storageTypes} draft={storageDraft} setDraft={setStorageDraft} busy={busy} run={run} onCreate={createStorage} setMessage={setMessage} />
        : <VectorManager items={vectors} draft={vectorDraft} setDraft={setVectorDraft} busy={busy} run={run} onCreate={createVector} setMessage={setMessage} />}
      <KnowledgeGalleryPolicy />
    </section>
  );
}

function StorageFields({ draft, setDraft, types, editing = false }: { draft: StorageDraft; setDraft: (value: StorageDraft) => void; types: StorageType[]; editing?: boolean }) {
  const textField = (key: keyof StorageDraft, label: string, secret = false) => (
    <FieldLabel key={key} label={label}>
      <input className={field} type={secret ? "password" : "text"} value={String(draft[key])} placeholder={editing && secret ? "留空则保留当前密钥" : ""} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />
    </FieldLabel>
  );
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {textField("name", "名称")}
      <FieldLabel label="类型">
        <AppSelect aria-label="类型" className="w-full" triggerClassName={field} disabled={editing} value={draft.provider} onChange={v => setDraft({ ...draft, provider: v, force_path_style: v === "minio" })} options={types.map(type => ({ value: type.type, label: type.display_name }))} />
      </FieldLabel>
      {draft.provider === "local" ? <>{textField("root", "本地根目录")}{textField("temporary_root", "临时对象根目录")}</> : <>
        {textField("endpoint", "Endpoint")}{textField("bucket", "Bucket")}{textField("path_prefix", "路径前缀")}
        {draft.provider !== "oss" && textField("region", "区域")}
        {textField("access_key_id", "Access Key ID", true)}{textField("secret_access_key", "Secret Access Key", true)}
        <label className="flex items-center gap-2 text-sm text-[var(--app-text-muted)]"><input type="checkbox" className="h-4 w-4 accent-[var(--app-accent)]" checked={draft.use_ssl} onChange={e => setDraft({ ...draft, use_ssl: e.target.checked })} />使用 SSL</label>
        {draft.provider !== "oss" && <label className="flex items-center gap-2 text-sm text-[var(--app-text-muted)]"><input type="checkbox" className="h-4 w-4 accent-[var(--app-accent)]" checked={draft.force_path_style} onChange={e => setDraft({ ...draft, force_path_style: e.target.checked })} />路径式寻址</label>}
        {textField("temporary_bucket_name", "临时 Bucket")}{textField("temporary_endpoint", "临时 Endpoint")}
        {draft.provider !== "oss" && textField("temporary_region", "临时区域")}
      </>}
    </div>
  );
}

function StorageManager({ items, types, draft: createDraft, setDraft: setCreateDraft, busy, run, onCreate, setMessage }: { items: Storage[]; types: StorageType[]; draft: StorageDraft; setDraft: (value: StorageDraft) => void; busy: boolean; run: (fn: () => Promise<void>) => Promise<void>; onCreate: () => void; setMessage: (value: string) => void }) {
  const interactions = useKnowledgeInteraction();
  const [editing, setEditing] = useState<Storage | null>(null);
  const [draft, setDraft] = useState<StorageDraft>(emptyStorage);
  const beginEdit = (item: Storage) => { setDraft(storageDraftFor(item)); setEditing(item); };
  const save = () => run(async () => {
    if (!editing) return;
    const item = editing;
    await knowledgeInfrastructureRequest(`/knowledge-storage/${item.id}`, "PUT", {
      name: draft.name,
      config: editedConfig(item.config, storageDraftFor(item), draft, { root: "root", endpoint: "endpoint", bucket: "bucket_name", access_key_id: "access_key_id", secret_access_key: "secret_access_key", path_prefix: "path_prefix", region: "region", use_ssl: "use_ssl", force_path_style: "force_path_style", temporary_bucket_name: "temporary_bucket_name", temporary_region: "temporary_region", temporary_endpoint: "temporary_endpoint", temporary_root: "temporary_root" }, ["access_key_id", "secret_access_key"]),
      expected_revision: item.revision,
    });
    setEditing(null); setMessage("存储配置已更新");
  });
  return (
    <div className="space-y-4">
      {interactions.dialog}
      <PanelCard title="新建原文存储" description="创建一个可供知识库绑定的原文存储实例。" icon={<HardDrive size={16} />}>
        <StorageFields draft={createDraft} setDraft={setCreateDraft} types={types} />
        <div className="flex justify-end pt-1">
          <button type="button" className={primaryBtn} disabled={busy || !createDraft.name.trim() || !types.length} onClick={onCreate}>创建存储实例</button>
        </div>
      </PanelCard>

      <PanelCard title="已配置实例" description={items.length ? `共 ${items.length} 个存储实例` : "尚未创建存储实例"} icon={<HardDrive size={16} />}>
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#eadfd2] bg-[var(--app-surface)] px-4 py-8 text-center text-sm text-[#7d7065]">还没有原文存储实例</p>
        ) : (
          <ul className="space-y-3">
            {items.map(item => (
              <li key={item.id} className="rounded-xl border border-[#eadfd2] bg-[var(--app-surface)] p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#2b2118]">{item.name}</span>
                      <StatusChip active={item.status === "active"} />
                      {item.is_default ? <span className="rounded-full bg-[#f3e9df] px-2 py-0.5 text-xs font-semibold text-[#9c593f] ring-1 ring-[#eadfd2]">默认</span> : null}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#7d7065]">
                      <span className="rounded-md bg-white px-1.5 py-0.5 ring-1 ring-[#eadfd2]">{item.provider}</span>
                      <span className="font-mono" title={item.id}>{item.id.length > 20 ? `${item.id.slice(0, 8)}…${item.id.slice(-6)}` : item.id}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={ghostBtn} disabled={busy} onClick={() => beginEdit(item)}>编辑</button>
                    <button type="button" className={ghostBtn} disabled={busy} onClick={() => void run(async () => { await knowledgeInfrastructureRequest(`/knowledge-storage/${item.id}`, "PUT", { name: item.name, status: item.status === "active" ? "disabled" : "active", expected_revision: item.revision }); })}>{item.status === "active" ? "停用" : "启用"}</button>
                    <button type="button" className={ghostBtn} disabled={busy} onClick={() => void run(async () => { const result = await knowledgeInfrastructureRequest<{ success?: boolean; error?: string }>(`/knowledge-storage/${item.id}/test`, "POST"); if (!result.success) throw new Error(result.error || "存储连接测试失败"); setMessage("存储连接正常"); })}>测试连接</button>
                    <button type="button" className={ghostBtn} disabled={busy || item.is_default} onClick={() => void run(async () => { await knowledgeInfrastructureRequest(`/knowledge-storage/${item.id}/default`, "PUT"); })}>设为默认</button>
                    <button type="button" className={dangerBtn} disabled={busy} onClick={async () => { if (await interactions.confirm(`删除存储实例“${item.name}”？`)) void run(async () => { await knowledgeInfrastructureRequest(`/knowledge-storage/${item.id}?revision=${item.revision}`, "DELETE"); }); }}>删除</button>
                  </div>
                </div>
                {editing?.id === item.id ? (
                  <div className="mt-4 rounded-xl border border-[#eadfd2] bg-white p-4">
                    <StorageFields draft={draft} setDraft={setDraft} types={types} editing />
                    <div className="mt-3 flex gap-2">
                      <button type="button" className={primaryBtn} disabled={busy || !draft.name.trim()} onClick={() => void save()}>保存修改</button>
                      <button type="button" className={ghostBtn} disabled={busy} onClick={() => setEditing(null)}>取消</button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </PanelCard>
    </div>
  );
}

function VectorFields({ draft, setDraft, editing }: { draft: VectorDraft; setDraft: (value: VectorDraft) => void; editing: boolean }) {
  const set = (key: keyof VectorDraft, value: string) => setDraft({ ...draft, [key]: value });
  const sqlite = draft.engine_type === "sqlite";
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <FieldLabel label="名称"><input className={field} value={draft.name} onChange={e => set("name", e.target.value)} /></FieldLabel>
      <FieldLabel label="引擎">
        <AppSelect className="w-full" triggerClassName={field} value={draft.engine_type} disabled={editing} onChange={v => set("engine_type", v)} options={[{ value: "qdrant", label: "Qdrant" }, { value: "elasticsearch", label: "Elasticsearch" }, { value: "opensearch", label: "OpenSearch" }, { value: "milvus", label: "Milvus" }, { value: "weaviate", label: "Weaviate" }, { value: "doris", label: "Apache Doris" }, { value: "tencent_vectordb", label: "Tencent VectorDB" }, { value: "pgvector", label: "PostgreSQL pgvector" }, { value: "sqlite", label: "SQLite (sqlite-vec + FTS5)" }]} />
      </FieldLabel>
      {sqlite ? (
        <p className="rounded-xl border border-[#eadfd2] bg-[var(--app-surface)] p-3 text-xs leading-5 text-[#7d7065] md:col-span-2">数据库文件由服务端保存在 KNOWLEDGE_VECTOR_DATA_PATH 配置目录中，每个向量实例独立保存向量与全文索引。</p>
      ) : (
        <>
          <FieldLabel label="地址"><input className={field} placeholder="127.0.0.1:6333" value={draft.addr} onChange={e => set("addr", e.target.value)} /></FieldLabel>
          <FieldLabel label="用户名"><input className={field} value={draft.username} onChange={e => set("username", e.target.value)} /></FieldLabel>
          <FieldLabel label="数据库"><input className={field} placeholder={draft.engine_type === "doris" || draft.engine_type === "tencent_vectordb" ? "weknora" : "可选"} value={draft.database} onChange={e => set("database", e.target.value)} /></FieldLabel>
          <FieldLabel label="密码"><input type="password" className={field} value={draft.password} placeholder={editing ? "留空则保留当前密钥" : ""} onChange={e => set("password", e.target.value)} /></FieldLabel>
          {draft.engine_type !== "pgvector" && <FieldLabel label="API Key"><input type="password" className={field} value={draft.api_key} placeholder={editing ? "留空则保留当前密钥" : ""} onChange={e => set("api_key", e.target.value)} /></FieldLabel>}
          <FieldLabel label="索引/集合/表前缀"><input className={field} value={draft.index_name} onChange={e => set("index_name", e.target.value)} disabled={editing} /></FieldLabel>
        </>
      )}
      <FieldLabel label="向量维度"><input type="number" min={1} className={field} value={draft.dimension} onChange={e => set("dimension", e.target.value)} disabled={editing} /></FieldLabel>
      {!sqlite && draft.engine_type !== "pgvector" && (
        <>
          <FieldLabel label="分片数"><input type="number" min={1} className={field} disabled={editing} value={draft.shards_num} onChange={e => set("shards_num", e.target.value)} /></FieldLabel>
          <FieldLabel label="副本数"><input type="number" min={draft.engine_type.includes("search") ? 0 : 1} disabled={editing} className={field} value={draft.replica_number} onChange={e => set("replica_number", e.target.value)} /></FieldLabel>
          {draft.engine_type === "doris" && <FieldLabel label="FE HTTP 端口"><input type="number" min={1} className={field} value={draft.http_port} onChange={e => set("http_port", e.target.value)} /></FieldLabel>}
        </>
      )}
      {["pgvector", "opensearch"].includes(draft.engine_type) && (
        <>
          {(["hnsw_m", "hnsw_ef_construction", "hnsw_ef_search"] as const).map(key => (
            <FieldLabel label={key} key={key}>
              <input className={field} type="number" min={key === "hnsw_m" ? 2 : key === "hnsw_ef_construction" ? 4 : 1} max={key === "hnsw_m" ? 100 : draft.engine_type === "pgvector" ? 1000 : key === "hnsw_ef_construction" ? 4096 : 10000} disabled={editing} value={draft[key]} onChange={e => set(key, e.target.value)} />
            </FieldLabel>
          ))}
          {draft.engine_type === "opensearch" && (
            <FieldLabel label="k-NN 引擎">
              <AppSelect className="w-full" triggerClassName={field} value={draft.knn_engine} disabled={editing} onChange={v => set("knn_engine", v)} options={[{ value: "lucene", label: "Lucene" }, { value: "faiss", label: "Faiss" }]} />
            </FieldLabel>
          )}
        </>
      )}
      {editing ? <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 md:col-span-2">索引名称和向量维度创建后不可修改；如需更换，请新建实例并重新索引。</p> : null}
    </div>
  );
}

function VectorManager({ items, draft: createDraft, setDraft: setCreateDraft, busy, run, onCreate, setMessage }: { items: Vector[]; draft: VectorDraft; setDraft: (value: VectorDraft) => void; busy: boolean; run: (fn: () => Promise<void>) => Promise<void>; onCreate: () => void; setMessage: (value: string) => void }) {
  const interactions = useKnowledgeInteraction();
  const [editing, setEditing] = useState<Vector | null>(null);
  const [draft, setDraft] = useState<VectorDraft>(emptyVector);
  const beginEdit = (item: Vector) => { setDraft(vectorDraftFor(item)); setEditing(item); };
  const save = () => run(async () => {
    if (!editing) return;
    const item = editing;
    await knowledgeInfrastructureRequest(`/knowledge-vectors/${item.id}`, "PUT", {
      name: draft.name,
      connection_config: editedConfig(item.connection_config, vectorDraftFor(item), draft, { addr: item.connection_config?.addr == null && item.connection_config?.host != null ? "host" : "addr", username: "username", password: "password", api_key: "api_key", database: "database", http_port: "http_port" }, ["password", "api_key"]),
      expected_revision: item.revision,
    });
    setEditing(null); setMessage("向量存储配置已更新");
  });
  return (
    <div className="space-y-4">
      {interactions.dialog}
      <PanelCard title="新建向量存储" description="创建一个可供知识库绑定的向量索引实例。" icon={<Database size={16} />}>
        <VectorFields draft={createDraft} setDraft={setCreateDraft} editing={false} />
        <div className="flex justify-end pt-1">
          <button type="button" className={primaryBtn} disabled={busy || !createDraft.name.trim()} onClick={onCreate}>创建向量实例</button>
        </div>
      </PanelCard>

      <PanelCard title="已配置实例" description={items.length ? `共 ${items.length} 个向量实例` : "尚未创建向量实例"} icon={<Database size={16} />}>
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#eadfd2] bg-[var(--app-surface)] px-4 py-8 text-center text-sm text-[#7d7065]">还没有向量存储实例</p>
        ) : (
          <ul className="space-y-3">
            {items.map(item => (
              <li key={item.id} className="rounded-xl border border-[#eadfd2] bg-[var(--app-surface)] p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#2b2118]">{item.name}</span>
                      <StatusChip active={item.status === "active"} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#7d7065]">
                      <span className="rounded-md bg-white px-1.5 py-0.5 ring-1 ring-[#eadfd2]">{item.engine_type}</span>
                      <span>{item.index_config?.dimension || "—"} 维</span>
                      <span className="font-mono" title={item.id}>{item.id.length > 20 ? `${item.id.slice(0, 8)}…${item.id.slice(-6)}` : item.id}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={ghostBtn} disabled={busy} onClick={() => beginEdit(item)}>编辑</button>
                    <button type="button" className={ghostBtn} disabled={busy} onClick={() => void run(async () => { await knowledgeInfrastructureRequest(`/knowledge-vectors/${item.id}`, "PUT", { name: item.name, status: item.status === "active" ? "disabled" : "active", expected_revision: item.revision }); })}>{item.status === "active" ? "停用" : "启用"}</button>
                    <button type="button" className={ghostBtn} disabled={busy} onClick={() => void run(async () => { const result = await knowledgeInfrastructureRequest<{ ok?: boolean; error?: string }>(`/knowledge-vectors/${item.id}/test`, "POST"); if (result.ok === false) throw new Error(result.error || "连接失败"); setMessage("向量存储连接正常"); })}>测试连接</button>
                    <button type="button" className={dangerBtn} disabled={busy} onClick={async () => { if (await interactions.confirm(`删除向量实例“${item.name}”？`)) void run(async () => { await knowledgeInfrastructureRequest(`/knowledge-vectors/${item.id}?expected_revision=${item.revision}`, "DELETE"); }); }}>删除</button>
                  </div>
                </div>
                {editing?.id === item.id ? (
                  <div className="mt-4 rounded-xl border border-[#eadfd2] bg-white p-4">
                    <VectorFields draft={draft} setDraft={setDraft} editing />
                    <div className="mt-3 flex gap-2">
                      <button type="button" className={primaryBtn} disabled={busy || !draft.name.trim()} onClick={() => void save()}>保存修改</button>
                      <button type="button" className={ghostBtn} disabled={busy} onClick={() => setEditing(null)}>取消</button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </PanelCard>
    </div>
  );
}
