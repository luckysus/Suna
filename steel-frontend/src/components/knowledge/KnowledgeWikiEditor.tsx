import KnowledgeWikiSources from './KnowledgeWikiSources';
import { useEffect, useRef, useState } from "react";
import { kbPath, knowledgeRequest, KnowledgeRequestError, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import AppSelect from "../ui/AppSelect";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";
import type { SourceLocator } from "../../types/sourceLocations";

export const wikiTypes = {summary: "摘要", entity: "实体", concept: "概念", index: "索引", synthesis: "综合", comparison: "对比"};
export type WikiPage = {updated_at?: string; created_at?: string; edit_source?: string; status: "draft" | "published" | "archived"; id: string; slug: string; folder?: string; title: string; summary: string; content: string; page_type: keyof typeof wikiTypes; revision: number; aliases?: string[]; chunk_refs?: {document_id: string; chunk_id: string; ordinal: number; quote: string; fingerprint: string; source_locators?: SourceLocator[]}[]; sources: {document_id: string; title: string}[]; backlinks?: {id: string; slug: string; title: string}[]};
export default function KnowledgeWikiEditor({kb, page, onClose, onSaved, onGenerated, inline = false}: {
  kb: KnowledgeBase; page: WikiPage | null; onClose: () => void; onSaved: (id: string) => Promise<void>; onGenerated: () => void; inline?: boolean;
}) {
  const [title, setTitle] = useState(page?.title || ""), [slug, setSlug] = useState(page?.slug || ""), [content, setContent] = useState(page?.content || "");
  const [sources, setSources] = useState(page?.sources.map(source => source.document_id) || []);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [pageType, setPageType] = useState<keyof typeof wikiTypes>(page?.page_type || "concept");
  const [folder, setFolder] = useState(page?.folder || "");
  const [summary, setSummary] = useState(page?.summary || "");
  const [status, setStatus] = useState<"draft" | "published">(page?.status === "draft" ? "draft" : "published");
  const [aliases, setAliases] = useState((page?.aliases || []).join("、"));
  const [baseline, setBaseline] = useState(page);
  const [conflict, setConflict] = useState<WikiPage | null>(null);
  const [rebased, setRebased] = useState(false);
  const initial = useRef({
    title: page?.title || "", slug: page?.slug || "", content: page?.content || "", summary: page?.summary || "",
    folder: page?.folder || "", aliases: (page?.aliases || []).join("、"),
    pageType: page?.page_type || "concept", status: page?.status === "draft" ? "draft" : "published",
    sources: page?.sources.map(source => source.document_id) || [],
  });
  const dirty = JSON.stringify([title, slug, content, summary, folder, aliases, pageType, status, sources]) !== JSON.stringify([
    initial.current.title, initial.current.slug, initial.current.content, initial.current.summary,
    initial.current.folder, initial.current.aliases, initial.current.pageType, initial.current.status, initial.current.sources,
  ]);
  const requestClose = () => {
    if (busy) return;
    if (dirty && !window.confirm("当前修改尚未保存，确定放弃？")) return;
    onClose();
  };
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  const submit = async (generate: boolean) => {
    setBusy(true);setError("");
    try {
      const values = {title, slug, folder, page_type: pageType, aliases: aliases.split(/[、,，]/).map(value => value.trim()).filter(Boolean), document_ids: sources, expected_revision: baseline?.revision || 0};
      if (generate) {
        await knowledgeRequest(`${kbPath(kb.id)}/wiki-generate`, "POST", {...values, page_status: status, page_id: page?.id || null});
        onGenerated();
      } else {
        const result = await knowledgeRequest<{page_id: string}>(`${kbPath(kb.id)}/wiki${page ? `/${encodeURIComponent(page.id)}` : ""}`, page ? "PUT" : "POST", {...values, status, content, summary});
        await onSaved(result.page_id);
      }
    } catch(e) {
      if (page && e instanceof KnowledgeRequestError && e.status === 409) {
        try {
          const latest = await knowledgeRequest<WikiPage>(`${kbPath(kb.id)}/wiki/${encodeURIComponent(page.id)}`);
          if (latest.revision === baseline?.revision) {setError(e.message);return;}
          setConflict(latest);setRebased(false);setError("页面已被其他操作更新。你的草稿已保留，请对照最新版后继续编辑。");
        }
        catch (reason) {setError(`无法读取最新版，草稿仍保留：${reason instanceof Error ? reason.message : String(reason)}`);}
      } else setError(e instanceof Error ? e.message : String(e));
    } finally {setBusy(false);}
  };
  const form = <form aria-label="Wiki页面编辑器" className="space-y-4" onSubmit={event => {event.preventDefault();if (!conflict || rebased) void submit(false);}}>
      <header className="flex items-center justify-between"><h3 className="font-semibold">{page ? "编辑 Wiki 页面" : "新建 Wiki 页面"}{baseline ? ` · 基于版本 ${baseline.revision}` : ""}</h3><button type="button" className={buttonClass} disabled={busy} onClick={requestClose}>取消编辑</button></header>
      {conflict && <section aria-label="Wiki编辑冲突" className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
        <p className="text-sm font-medium">{rebased ? "已采用最新版本作为保存基线，可合并正文后保存。" : "发现新版本，请选择如何继续。"}</p>
        <div className="grid gap-3 md:grid-cols-2">
          <div><h4 className="text-sm font-medium">我的草稿</h4><p className="text-sm">{title} · {folder || "未分类"}</p><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded border bg-white p-3 text-xs">{summary}{summary ? "\n\n" : ""}{content}</pre></div>
          <div><h4 className="text-sm font-medium">最新版本 {conflict.revision}</h4><p className="text-sm">{conflict.title} · {conflict.folder || "未分类"}</p><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded border bg-white p-3 text-xs">{conflict.summary}{conflict.summary ? "\n\n" : ""}{conflict.content}</pre></div>
        </div>
        <div className="flex flex-wrap gap-2"><button type="button" className={buttonClass} disabled={busy || rebased || conflict.status === "archived"} onClick={() => {setBaseline(conflict);setRebased(true);setError("");}}>保留草稿，基于最新版继续编辑</button><button type="button" className={buttonClass} disabled={busy || conflict.status === "archived"} onClick={() => {
          setTitle(conflict.title);setSlug(conflict.slug);setContent(conflict.content);setSummary(conflict.summary);setFolder(conflict.folder || "");setPageType(conflict.page_type);setStatus(conflict.status === "draft" ? "draft" : "published");setAliases((conflict.aliases || []).join("、"));setSources(conflict.sources.map(source => source.document_id));setBaseline(conflict);setConflict(null);setError("");
        }}>放弃草稿，载入最新版</button></div>
      </section>}
      <fieldset disabled={busy} className="space-y-4">
        <label className="block text-sm">发布状态<AppSelect className="w-full" triggerClassName={inputClass} value={status} onChange={v => setStatus(v as "draft" | "published")} options={[{ value: "draft", label: "草稿（不参与问答检索）" }, { value: "published", label: "已发布" }]} /></label>
        <label className="block text-sm">页面类型<AppSelect className="w-full" triggerClassName={inputClass} value={pageType} onChange={v => setPageType(v as keyof typeof wikiTypes)} options={Object.entries(wikiTypes).map(([key, label]) => ({ value: key, label }))} /></label>
        <label className="block text-sm">页面标题<input className={inputClass} required maxLength={200} value={title} onChange={event => setTitle(event.target.value)}/></label>
        <label className="block text-sm">页面别名<input className={inputClass} maxLength={1000} value={aliases} placeholder="多个别名用顿号分隔" onChange={event => setAliases(event.target.value)}/></label>
        <label className="block text-sm">页面路径<input className={inputClass} required maxLength={500} value={slug} placeholder="例如：热处理/回火工艺" onChange={event => setSlug(event.target.value)}/></label>
        <label className="block text-sm">所属目录<input className={inputClass} maxLength={500} value={folder} placeholder="例如：热处理/试验；留空放入未分类" onChange={event => setFolder(event.target.value)}/></label>
        <label className="block text-sm">页面摘要<textarea className={inputClass} rows={3} maxLength={10000} value={summary} onChange={event => setSummary(event.target.value)}/></label>
        <label className="block text-sm">Markdown正文<textarea aria-label="Markdown正文" className={inputClass} rows={12} maxLength={100000} required value={content} onChange={event => setContent(event.target.value)}/></label>
        <fieldset className="rounded-lg border p-3"><legend className="px-1 text-sm">来源文档</legend>
          <p className="mb-2 text-xs text-slate-500">生成时使用所选文档的正文片段，最多20篇；使用知识库指定的生成模型，未指定时使用当前用户默认模型。生成成功后更新页面；当前未保存的正文不会作为生成输入。</p>
          <KnowledgeWikiSources kbId={kb.id} value={sources} onChange={setSources} initial={page?.sources}/>
        </fieldset>
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-3"><button type="button" className={buttonClass} disabled={busy || Boolean(conflict && !rebased) || !title.trim() || !slug.trim() || !sources.length} onClick={() => void submit(true)}>根据来源生成 / 更新</button><button className={primaryClass} disabled={busy || Boolean(conflict && !rebased)}>{busy ? "提交中…" : "保存页面"}</button></div>
    </form>;
  return inline ? <section className="rounded-lg border p-4">{form}</section> : <KnowledgeDialog title={page ? "编辑Wiki页面" : "新建Wiki页面"} wide onClose={requestClose}>{form}</KnowledgeDialog>;
}
