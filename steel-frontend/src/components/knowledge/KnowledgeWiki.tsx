import useKnowledgeInteraction from './useKnowledgeInteraction';
import { useCallback, useEffect, useRef, useState } from "react";
import KnowledgeContent from './KnowledgeContent';
import remarkWikiLinks from "../../utils/remarkWikiLinks";
import { API_BASE } from "../../services/api";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgeWikiEditor, {type WikiPage, wikiTypes} from "./KnowledgeWikiEditor";
import KnowledgeWikiFolderTree from "./KnowledgeWikiFolderTree";
import useKnowledgeWikiCatalog from "./useKnowledgeWikiCatalog";
import KnowledgeWikiArchive from "./KnowledgeWikiArchive";
import KnowledgeDialog from "./KnowledgeDialog";
import KnowledgeTransfers from "./KnowledgeTransfers";
import KnowledgeWikiBatch from "./KnowledgeWikiBatch";
import KnowledgeWikiFixAssistant from "./KnowledgeWikiFixAssistant";
import KnowledgeWikiIndex from "./KnowledgeWikiIndex";
import KnowledgeParsedDocument from "./KnowledgeParsedDocument";
import KnowledgePopover from "./KnowledgePopover";
import { SourceLocationLink } from "./SourceDocumentPreview";
import { buttonClass, inputClass } from "./KnowledgeSettingsForm";
import { formatBeijingTime } from "../../utils/date";
import AppSelect from "../ui/AppSelect";
import { BookOpen, List, ListTree, MoreHorizontal, Plus, RefreshCw, Search } from "lucide-react";
import KnowledgeWikiPageList from './KnowledgeWikiPageList';
import KnowledgeWikiRevisions from "./KnowledgeWikiRevisions";
import KnowledgePageAssistant from './KnowledgePageAssistant';
import useKnowledgeChanges from './useKnowledgeChanges';

type Issue = {id: string; page_id: string; title: string; message: string; issue_type?: "mixed_entities" | "contradictory_facts" | "out_of_date" | "other"; status: "open" | "ignored" | "resolved"};

// Compact sidebar chrome, matching the knowledge workspace tokens.
const iconButton = "inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-text)] disabled:cursor-not-allowed disabled:opacity-40";
const iconButtonOn = "inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[var(--app-surface-muted)] text-[var(--app-text)]";
export default function KnowledgeWiki({kb, pageId, onPageChange, onOpenGraph}: {kb: KnowledgeBase; pageId?: string | null; onPageChange?: (id: string | null, replace?: boolean) => void; onOpenGraph?: (page: WikiPage) => void}) {
  const interactions = useKnowledgeInteraction();
  const path = `${kbPath(kb.id)}/wiki`;
  const [page, setPage] = useState<WikiPage | null>(null);
  const [query, setQuery] = useState(""), [selected, setSelected] = useState<string | null>(null);
  const [regexSearch, setRegexSearch] = useState(true);
  const [image, setImage] = useState<{src: string; alt: string} | null>(null);
  const pageRequest = useRef(0);
  const currentPath = useRef(path);
  currentPath.current = path;
  const navigation = useRef(onPageChange);
  navigation.current = onPageChange;
  // Keep previous article painted while the next page loads (avoids empty-flash).
  const shownPageId = useRef<string | null>(null);
  const loadingPageId = useRef<string | null>(null);
  const [pagePending, setPagePending] = useState(false);
  const [editor, setEditor] = useState<WikiPage | "new" | null>(null), [error, setError] = useState("");
  const [jobs, setJobs] = useState(false), [issues, setIssues] = useState<Issue[] | null>(null), [message, setMessage] = useState("");
  const [showIgnored, setShowIgnored] = useState(false);
  const [history, setHistory] = useState(false);
  const [deleting, setDeleting] = useState(false), [busy, setBusy] = useState(false);
  const [source, setSource] = useState<{id: string; title: string; content: string; summary?: string} | null>(null);
  const [chunkRefs, setChunkRefs] = useState<WikiPage["chunk_refs"] | null>(null);
  const [pageType, setPageType] = useState("");
  const [browseMode, setBrowseMode] = useState<'tree' | 'list'>(() => {try {return localStorage.getItem('knowledge.wiki.browse-mode') === 'list' ? 'list' : 'tree';} catch {return 'tree';}});
  const [group, setGroup] = useState<'knowledge' | 'summary'>('knowledge');
  const sidebar = useRef<HTMLElement>(null);
  useEffect(() => {try {localStorage.setItem('knowledge.wiki.browse-mode', browseMode);} catch {/* Browser storage can be disabled. */}}, [browseMode]);
  const [archived, setArchived] = useState(false);
  const [indexOpen, setIndexOpen] = useState(false);
  const [batch, setBatch] = useState(false);
  const [stats, setStats] = useState<{total: number; active: number; issues: number; by_type: Record<string, number>} | null>(null);
  const [fixPage, setFixPage] = useState<WikiPage | null>(null);
  useEffect(() => {setFixPage(null);}, [kb.id]);
  const effectiveTypes = pageType || (group === 'summary' ? 'summary' : 'entity,concept,synthesis,comparison');
  const catalog = useKnowledgeWikiCatalog(kb.id, {query, regex: regexSearch, pageType: effectiveTypes, folder: browseMode === 'tree' && !query.trim() ? '' : null});
  const {pages, reload} = catalog;
  useEffect(() => {
    pageRequest.current++;
    shownPageId.current = null;
    loadingPageId.current = null;
    setPage(null);setPagePending(false);setQuery("");setSelected(null);setPageType("");
    setImage(null);setHistory(false);setChunkRefs(null);setError("");setIndexOpen(false);
  }, [path]);
  useEffect(() => {shownPageId.current = page?.id ?? null;}, [page?.id]);
  useKnowledgeChanges(kb.id, async change => {
    try {
      if (change.resource === 'wiki' && change.resource_id === page?.id) {
        if (change.action === 'deleted') close();
        else {
          const request = ++pageRequest.current;
          const updated = await knowledgeRequest<WikiPage>(`${path}/${encodeURIComponent(page.id)}`);
          if (request === pageRequest.current && currentPath.current === path) setPage(updated);
        }
      }
      await reload();setIssues(null);
      if (stats) setStats(await knowledgeRequest(`${path}/stats`));
    } catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));}
  });
  const act = async (operation: () => Promise<unknown>) => {
    setBusy(true);setError("");setMessage("");
    try {await operation();} catch(e) {setError(e instanceof Error ? e.message : String(e));} finally {setBusy(false);}
  };
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const close = () => {
    pageRequest.current++;
    shownPageId.current = null;
    loadingPageId.current = null;
    setPage(null);setPagePending(false);setImage(null);setHistory(false);onPageChange?.(null);
  };
  const open = useCallback(async (id: string, notify = true) => {
    if (editorRef.current && !window.confirm("编辑器中有未保存内容，切换页面将丢失，继续？")) return null;
    const request = ++pageRequest.current;
    loadingPageId.current = id;
    setPagePending(true);
    setEditor(null);setImage(null);setHistory(false);setChunkRefs(null);setIndexOpen(false);
    try {
      const value = await knowledgeRequest<WikiPage>(`${path}/${encodeURIComponent(id)}`);
      if (request !== pageRequest.current || currentPath.current !== path) return null;
      shownPageId.current = value.id;
      loadingPageId.current = value.id;
      setPage(value);
      setPagePending(false);
      if (notify) navigation.current?.(id);
      return value;
    } catch (e) {
      if (request === pageRequest.current) {
        loadingPageId.current = null;
        setPagePending(false);
        navigation.current?.(null, true);
      }
      throw e;
    }
  }, [path]);
  useEffect(() => {
    if (pageId === undefined) return;
    if (pageId === null) {
      pageRequest.current++;
      shownPageId.current = null;
      loadingPageId.current = null;
      setPage(null);setPagePending(false);setImage(null);setHistory(false);
      return;
    }
    // Click path already started/finished this id — don't clear + refetch (that was the flicker).
    if (shownPageId.current === pageId || loadingPageId.current === pageId) return;
    void open(pageId, false).catch(e => setError(e instanceof Error ? e.message : String(e)));
  }, [pageId, path, open]);
  const editorView = editor && <KnowledgeWikiEditor key={editor === "new" ? "new" : editor.id} kb={kb} inline={editor !== "new"} page={editor === "new" ? null : editor} onClose={() => setEditor(null)} onSaved={async id => {await reload();await open(id);setEditor(null);setIssues(null);}} onGenerated={() => {setEditor(null);setJobs(true);}}/>;
  return <section className="flex min-h-0 flex-1 flex-col gap-3">
    {(error || catalog.error) && <p role="alert" className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error || catalog.error}</p>}
    {message && <p role="status" className="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>}
    {stats && <div className="shrink-0 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-3 text-sm"><div className="flex items-center justify-between gap-3"><span>Wiki 共 {stats.total} 页 · 待处理问题 {stats.issues} 项</span><button className="underline" onClick={() => setStats(null)}>收起</button></div><p className="mt-1 text-xs text-[var(--app-text-muted)]">{Object.entries(stats.by_type).map(([type, count]) => `${wikiTypes[type as keyof typeof wikiTypes] || type} ${count} 页`).join(" · ") || "暂无分类"}</p></div>}
    {issues && <div className="max-h-44 shrink-0 space-y-2 overflow-y-auto rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-sm">
      <div className="flex justify-between"><span>{issues.filter(issue => issue.status === "open").length} 项待处理来源问题</span><button className="underline" onClick={() => setIssues(null)}>收起</button></div>
      <label className="flex items-center gap-2"><input type="checkbox" checked={showIgnored} onChange={event => setShowIgnored(event.target.checked)}/>显示已忽略和已解决的问题</label>
      {issues.filter(issue => showIgnored || issue.status === "open").map((issue, index) => <div key={issue.id || index} className="flex items-center justify-between gap-3">
        <button className="block text-left text-amber-700 underline" disabled={busy} onClick={() => void act(async () => {const value = await open(issue.page_id);if (value && kb.can_write) setEditor(value);})}>{issue.title}：{issue.issue_type && issue.issue_type !== "other" ? `[${issue.issue_type}] ` : ""}{issue.message}{issue.status === "ignored" ? "（已忽略）" : issue.status === "resolved" ? "（已解决）" : ""} · 查看{kb.can_write ? "并修复" : ""}</button>
        {kb.can_write && <button className={buttonClass} disabled={busy} onClick={() => void act(async () => {const value = await open(issue.page_id);if (value) setFixPage(value);})}>修复助手</button>}
        {kb.can_write && issue.status === "open" && <button className={buttonClass} disabled={busy} onClick={() => void act(async () => {
          await knowledgeRequest(`${kbPath(kb.id)}/wiki-issues/${encodeURIComponent(issue.id)}?status=resolved`, "PATCH");
          setIssues(issues.map(item => item.id === issue.id ? {...item, status: "resolved"} : item));
        })}>标记已解决</button>}
        {kb.can_write && <button className={buttonClass} disabled={busy} onClick={() => void act(async () => {
          const status = issue.status !== "open" ? "open" : "ignored";
          await knowledgeRequest(`${kbPath(kb.id)}/wiki-issues/${encodeURIComponent(issue.id)}?status=${status}`, "PATCH");
          setIssues(issues.map(item => item.id === issue.id ? {...item, status} : item));
        })}>{issue.status !== "open" ? "重新打开" : "忽略"}</button>}
      </div>)}
    </div>}
    <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
      <aside className="flex max-h-[42vh] min-h-0 shrink-0 flex-col overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] lg:max-h-none lg:w-72">
        <div className="shrink-0 space-y-2 border-b border-[var(--app-border)] p-2.5">
          <label className="relative block"><span className="sr-only">搜索Wiki</span><Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--app-text-muted)]"/><input className={`${inputClass} !py-2 pl-8 !text-sm`} placeholder="搜索 Wiki 页面..." aria-label="搜索Wiki" maxLength={500} value={query} onChange={event => setQuery(event.target.value)}/></label>
          <div className="flex items-center gap-2">
            <AppSelect aria-label="筛选Wiki类型" className="min-w-0 flex-1" triggerClassName="!h-8 !rounded-lg !px-2.5 !py-0 !text-xs" value={pageType} onChange={value => {setPageType(value);close();setSelected(null);}} options={[{ value: "", label: "全部类型" }, ...Object.entries(wikiTypes).map(([value, label]) => ({ value, label }))]}/>
            <label className="flex shrink-0 items-center gap-1 text-xs text-[var(--app-text-muted)]"><input type="checkbox" className="accent-[var(--app-accent)]" checked={regexSearch} onChange={event => setRegexSearch(event.target.checked)}/>正则</label>
          </div>
          <div className="flex items-center gap-1">
            <div className="inline-flex rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-0.5" role="group" aria-label="Wiki内容分组">
              {(['knowledge', 'summary'] as const).map(value => <button key={value} type="button" aria-pressed={group === value} className={`inline-flex h-6 cursor-pointer items-center rounded-md px-2 text-xs font-medium transition-colors ${group === value ? "bg-[var(--app-surface)] text-[var(--app-text)] shadow-sm" : "text-[var(--app-text-muted)] hover:text-[var(--app-text)]"}`} onClick={() => {setGroup(value);setPageType('');setSelected(null);}}>{value === 'knowledge' ? '知识' : '摘要'}</button>)}
            </div>
            <div className="ml-auto flex items-center">
              <button type="button" className={browseMode === 'tree' ? iconButtonOn : iconButton} aria-pressed={browseMode === 'tree'} aria-label="目录树" title="目录树" onClick={() => setBrowseMode('tree')}><ListTree size={15}/></button>
              <button type="button" className={browseMode === 'list' ? iconButtonOn : iconButton} aria-pressed={browseMode === 'list'} aria-label="页面列表" title="页面列表" onClick={() => {setBrowseMode('list');setSelected(null);}}><List size={15}/></button>
              <button type="button" className={iconButton} aria-label="系统索引" title="系统索引 / 分类总览" onClick={() => {close();setIndexOpen(true);}}><BookOpen size={15}/></button>
              <button type="button" className={iconButton} disabled={busy} onClick={() => void act(reload)} aria-label="刷新Wiki" title="刷新Wiki"><RefreshCw size={15}/></button>
              {kb.can_write && <button type="button" className={iconButton} disabled={busy} onClick={() => setEditor("new")} aria-label="新建Wiki" title="新建 Wiki 页面"><Plus size={15}/></button>}
              <KnowledgePopover closeOnAction><summary className={`${iconButton} list-none`} aria-label="Wiki更多操作" title="更多操作"><MoreHorizontal size={15}/><span className="sr-only">Wiki更多操作</span></summary><div className="absolute right-0 z-30 mt-2 w-52 rounded-lg border border-slate-200 bg-white p-1 shadow-xl">
        <button className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-50" disabled={busy} onClick={() => void act(async () => {const result = await knowledgeRequest<{issues: Issue[]}>(`${kbPath(kb.id)}/wiki-issues?include_ignored=true`);setIssues(result.issues);})}>检查来源问题</button>
        <button className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-50" disabled={busy} onClick={() => void act(async () => {const result = await knowledgeRequest<{total: number; active: number; issues: number; by_type: Record<string, number>}>(`${kbPath(kb.id)}/wiki/stats`);setStats(result);})}>Wiki统计</button>
        <button className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-50" disabled={busy} onClick={() => void act(async () => {const result = await knowledgeRequest<{issues: Issue[]}>(`${kbPath(kb.id)}/wiki/lint`);setIssues(result.issues);})}>Lint检查</button>
        {kb.can_write && <>
          <button className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-50" disabled={busy} onClick={() => void act(async () => {const result = await knowledgeRequest<{nodes: number; edges: number}>(`${kbPath(kb.id)}/wiki/rebuild-links`, "POST");setMessage(`Wiki链接已重建：${result.nodes} 个节点，${result.edges} 条关系。`);})}>重建链接</button>
          <button className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-50" disabled={busy} onClick={() => void act(async () => {const result = await knowledgeRequest<{fixed_page_ids: string[]; failed_page_ids: string[]; skipped: number}>(`${kbPath(kb.id)}/wiki/auto-fix`, "POST", {});setMessage(`自动修复完成：成功 ${result.fixed_page_ids.length} 页，失败 ${result.failed_page_ids.length} 页，跳过 ${result.skipped} 项。`);await reload();})}>自动修复来源问题</button>
          <button className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => setJobs(true)}>生成任务</button>
          <button className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-50" disabled={busy} onClick={() => setArchived(true)}>已归档页面</button>
          <button className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-50" disabled={busy} onClick={() => setBatch(true)}>批量生成摘要</button>
          <button className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-50" disabled={busy} onClick={() => void act(async () => {const result = await knowledgeRequest<{job: {id: string} | null; skipped: number}>(`${kbPath(kb.id)}/compile`, "POST", {}); if (result.job) setJobs(true); else {await reload(); setMessage(`当前没有需要编译的文档，已跳过 ${result.skipped} 篇未变化的文档。`);}})}>增量编译知识</button>
        </>}
      </div></KnowledgePopover>
            </div>
          </div>
        </div>
        <nav ref={sidebar} aria-label="Wiki目录" className="min-h-0 flex-1 overflow-y-auto p-2">
          {browseMode === 'tree' && !query.trim() && <KnowledgeWikiFolderTree key={kb.id} revision={catalog.revision} kb={kb} pageType={effectiveTypes} value={selected} onChange={value => {setSelected(value);close();if (value === null) setBrowseMode('list');}} onUpdated={reload} onPageMoved={async id => {if (page?.id === id) await open(id);}} onOpen={id => void act(() => open(id))} scrollRoot={sidebar}/>}
          <KnowledgeWikiPageList kbId={kb.id} pages={pages} total={catalog.total} resetKey={`${kb.id}:${query}:${effectiveTypes}:${browseMode}`} activeId={page?.id} canDrag={kb.can_write} busy={busy} loading={catalog.loading} error={catalog.error} hasMore={catalog.next_offset !== null} onMore={catalog.next_offset === null ? reload : catalog.loadMore} onOpen={id => void act(() => open(id))} scrollRoot={sidebar}/>
        </nav>
      </aside>
      <article className={`min-h-0 min-w-0 flex-1 overflow-y-auto px-1 pb-10 lg:px-2 ${pagePending && page ? "opacity-60 transition-opacity duration-150" : ""}`} aria-busy={pagePending || undefined}>
        {editor && editor !== "new" ? editorView : page ? <>
          <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="wiki-reader-title">{page.title}</h2>
              <p className="kb-doc-meta mt-2">{page.status === "draft" ? "草稿 · " : ""}{wikiTypes[page.page_type]} · {page.slug} · 版本 {page.revision}{page.updated_at && <> · 更新于 <time dateTime={page.updated_at}>{formatBeijingTime(page.updated_at)}</time></>}{page.edit_source && <> · {({manual:"人工编辑",auto:"自动生成",agent:"智能体",rollback:"回滚"} as Record<string,string>)[page.edit_source] || page.edit_source}</>}{page.chunk_refs?.length ? ` · ${page.chunk_refs.length} 个分块来源` : ""}</p>
              {page.aliases?.length ? <p className="kb-doc-meta mt-1">别名：{page.aliases.join("、")}</p> : null}
            </div>
            <div className="flex flex-wrap gap-2"><KnowledgePageAssistant key={page.id} context={{knowledge_base_id: kb.id, wiki_page_id: page.id}} title={`${kb.name} / ${page.title}`}/>{onOpenGraph && <button className={buttonClass} onClick={() => onOpenGraph(page)}>在图谱中查看</button>}<button className={buttonClass} onClick={close}>关闭页面</button><button className={buttonClass} disabled={busy} onClick={() => setHistory(true)}>版本历史</button>
              {kb.can_write && <><button className={buttonClass} disabled={busy} onClick={async () => {const message = await interactions.prompt("说明这个页面需要核实或修复的问题");if (message?.trim()) void act(async () => {await knowledgeRequest(`${path}/${page.id}/issues`, "POST", {message});setMessage("问题已记录，可在问题列表中查看。");});}}>报告问题</button><button className={buttonClass} disabled={busy} onClick={() => setFixPage(page)}>修复助手</button><button className={buttonClass} disabled={busy} onClick={() => setEditor(page)}>编辑 / 移动</button><button className={buttonClass} disabled={busy} onClick={() => setDeleting(true)}>归档</button></>}
            </div>
          </header>
          {page.summary && <p aria-label="页面摘要" className="wiki-reader-lead mb-6">{page.summary}</p>}
          <div className="wiki-reader-body"><KnowledgeContent content={page.content} remarkPlugins={[remarkWikiLinks]} components={{img: ({src, alt}) => {
            if (!src) return <span>{alt}</span>;
            // Relative images can only be attributed safely to a single source document.
            const url = /^https?:\/\//i.test(src) ? src : page.sources.length === 1 && !/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(src)
              ? `${API_BASE}/api/knowledge-workspace${kbPath(kb.id)}/documents/${encodeURIComponent(page.sources[0].document_id)}/image?path=${encodeURIComponent(src)}` : "";
            return url ? <button type="button" aria-label={`放大图片：${alt || "Wiki图片"}`} className="block w-full cursor-zoom-in border-0 bg-transparent p-0" onClick={() => setImage({src: url, alt: alt || "Wiki图片"})}><img src={url} alt={alt || "Wiki图片"} loading="lazy" referrerPolicy="no-referrer"/></button> : <span title="无法确定图片来源，请从引用来源查看">{alt || "图片"}</span>;
          }, a: ({href, children}) => {
            if (!href?.startsWith("#wiki=")) return <a href={href} rel="noopener noreferrer">{children}</a>;
            let slug = "";
            try {slug = decodeURIComponent(href.slice(6));} catch {return <span>{children}</span>;}
            return <button type="button" className="wiki-link" disabled={busy} onClick={() => void act(async () => {const target = await knowledgeRequest<WikiPage>(`${kbPath(kb.id)}/wiki-by-slug/${slug.split("/").map(encodeURIComponent).join("/")}`);await open(target.id);setSelected(target.folder || "");})}>{children}</button>;
          }}}/></div>
          <section className="wiki-reader-footer" aria-label="反向引用"><h3 className="wiki-reader-footer-label">引用此页面</h3>
            {page.backlinks?.length ? page.backlinks.map(link => <button key={link.id} type="button" className="wiki-link mb-2 block text-left" disabled={busy} onClick={() => void act(async () => {const value = await open(link.id);if (value) setSelected(value.folder || "");})}>{link.title}</button>) : <p className="text-sm text-[var(--app-text-muted)]">暂无可访问的引用页面</p>}
          </section>
          <section className="wiki-reader-footer" aria-label="引用来源">
            <h3 className="wiki-reader-footer-label">引用来源</h3>
            {page.sources.map((item, index) => <button key={item.document_id} type="button" className="wiki-link mb-2 block text-left" disabled={busy} onClick={() => void act(async () => {
              const result = await knowledgeRequest<{content: string}>(`${kbPath(kb.id)}/documents/${item.document_id}/preview`);
              setSource({id: item.document_id, title: item.title, content: result.content});
            })}>[{index + 1}] {item.title}</button>)}
            {page.chunk_refs?.length ? <button type="button" className="wiki-link text-left" disabled={busy} onClick={() => void act(async () => {
              const result = await knowledgeRequest<{chunks: NonNullable<WikiPage["chunk_refs"]>}>(`${path}/${page.id}/source-chunks`);
              setChunkRefs(result.chunks);
            })}>查看来源分块证据</button> : null}
            {chunkRefs?.length ? <div className="mt-3 space-y-2">{chunkRefs.map((ref, index) => <blockquote key={`${ref.chunk_id}-${index}`} className="rounded border-l-2 border-[var(--app-border-strong)] bg-[var(--app-surface-muted)] p-2 text-xs text-[var(--app-text-muted)]">
              <p>分块 {ref.chunk_id || index + 1}：{ref.quote}</p>
              <SourceLocationLink reference={{knowledge_base_id: kb.id, document_id: ref.document_id, source_locators: ref.source_locators}}/>
            </blockquote>)}</div> : null}
          </section>
        </> : indexOpen ? <KnowledgeWikiIndex key={kb.id + ':' + catalog.revision} kbId={kb.id} onOpen={id => void act(() => open(id))}/> : <div className="flex h-full min-h-72 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--app-border)] bg-[var(--app-surface-muted)]/40 p-10 text-center">
          <BookOpen size={40} strokeWidth={1.5} className="text-[var(--app-text-muted)] opacity-60"/>
          <div><p className="text-base font-medium text-[var(--app-text)]">选择一个 Wiki 页面</p><p className="mt-1 text-sm text-[var(--app-text-muted)]">从左侧目录选择页面，或打开系统索引浏览全部页面。</p></div>
          <button type="button" className={buttonClass} onClick={() => setIndexOpen(true)}>打开系统索引</button>
        </div>}
      </article>
    </div>
    {editor === "new" && editorView}
    {fixPage && kb.can_write && <KnowledgeWikiFixAssistant key={`${kb.id}/${fixPage.id}`} kb={kb} page={fixPage} onClose={() => setFixPage(null)} onApplied={async id => {await reload();await open(id);setFixPage(null);setIssues(null);}}/>}
    {batch && <KnowledgeWikiBatch kb={kb} onClose={() => setBatch(false)} onQueued={() => {setBatch(false);setJobs(true);}}/>}
    {archived && <KnowledgeWikiArchive kb={kb} onClose={() => setArchived(false)} onUpdated={reload}/>}
    {jobs && <KnowledgeDialog title="Wiki生成任务" onClose={() => {setJobs(false);void act(reload);}}><KnowledgeTransfers kb={kb} panel jobsOnly onUpdated={reload}/></KnowledgeDialog>}
    {source && <KnowledgeDialog title={source.title} wide onClose={() => setSource(null)}>{source.summary && <p aria-label="页面摘要" className="mb-4 whitespace-pre-wrap break-words rounded border p-3 text-sm">{source.summary}</p>}<KnowledgeParsedDocument content={source.content} path={`${kbPath(kb.id)}/documents/${source.id}`}/></KnowledgeDialog>}
    {image && <KnowledgeDialog title="Wiki图片预览" wide onClose={() => setImage(null)}><img src={image.src} alt={image.alt} referrerPolicy="no-referrer" className="mx-auto max-h-[75vh] max-w-full object-contain"/></KnowledgeDialog>}
    {history && page && <KnowledgeWikiRevisions kb={kb} page={page} onClose={() => setHistory(false)} onRestored={async () => {await reload();await open(page.id);}}/>}
    {deleting && page && <KnowledgeDialog title="归档Wiki页面" onClose={() => {if (!busy) setDeleting(false);}}><p className="text-sm">确定归档“{page.title}”？历史版本将保留。</p>{error && <p role="alert" className="mt-2 text-red-600">{error}</p>}<button className={`${buttonClass} mt-4`} disabled={busy} onClick={() => void act(async () => {await knowledgeRequest(`${path}/${page.id}?expected_revision=${page.revision}`, "DELETE");close();setDeleting(false);await reload();})}>确认归档</button></KnowledgeDialog>}
  {interactions.dialog}</section>;
}
