import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import useKnowledgeWikiCatalog from './useKnowledgeWikiCatalog';
import KnowledgeWikiPageList from './KnowledgeWikiPageList';
import { ChevronDown, ChevronRight, Folder, FolderPlus, Pencil, Trash2 } from "lucide-react";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import { translateInterfaceText, useAppSettings } from "../../context/AppSettingsContext";
import {readWikiDrag, startWikiDrag, wikiDragType} from "./wikiDrag";
import KnowledgeDialog from './KnowledgeDialog';
import {buttonClass, inputClass, primaryClass} from './KnowledgeSettingsForm';

type FolderNode = {
  id: string;
  parent_id: string;
  name: string;
  path: string;
  page_count: number;
  has_children: boolean;
};

export default function KnowledgeWikiFolderTree({
  kb,
  value,
  onChange,
  onUpdated,
  pageType,
  onPageMoved,
  revision = 0,
  onOpen,
  scrollRoot,
}: {
  kb: KnowledgeBase;
  value: string | null;
  onChange: (path: string | null) => void;
  onUpdated: () => Promise<void>;
  pageType: string;
  onPageMoved?: (id: string) => Promise<void>;
  revision?: number;
  onOpen?: (id: string) => void;
  scrollRoot?: RefObject<HTMLElement>;
}) {
  const { language } = useAppSettings();
  const uiText = (value: string) => language === "en" ? translateInterfaceText(value) : value;
  const [children, setChildren] = useState<Record<string, FolderNode[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [dropping, setDropping] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [counts, setCounts] = useState({total: 0, unclassified: 0});
  const [editor, setEditor] = useState<{kind: 'create' | 'rename' | 'delete'; parentId: string; node?: FolderNode} | null>(null);
  const [name, setName] = useState(''), [saving, setSaving] = useState(false);
  const nav = useRef<HTMLElement>(null), expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const path = `${kbPath(kb.id)}/wiki/folders`;
  const requestKey = `${path}:${pageType}:${revision}`;
  const currentPath = useRef(requestKey);
  currentPath.current = requestKey;

  const load = useCallback(async (parentId = "") => {
    const result = await knowledgeRequest<{ folders: FolderNode[]; total: number; unclassified: number }>(
      `${path}?parent_id=${encodeURIComponent(parentId)}&page_types=${encodeURIComponent(pageType)}`,
    );
    if (currentPath.current !== requestKey) return [];
    setChildren((previous) => ({ ...previous, [parentId]: result.folders }));
    setCounts({total: result.total, unclassified: result.unclassified});
    return result.folders;
  }, [path, pageType, requestKey]);

  useEffect(() => {
    let active = true;
    const position = nav.current?.scrollTop ?? 0;
    setError('');
    void (async () => {
      const pending = [...await load()];
      while (active && pending.length) {
        const node = pending.shift()!;
        if (expandedRef.current.has(node.id)) pending.push(...await load(node.id));
      }
      if (active && nav.current) nav.current.scrollTop = position;
    })().catch((e) => {if (active) setError(e instanceof Error ? e.message : String(e));});
    return () => {active = false;};
  }, [load, revision]);

  const refresh = async () => {
    setError("");
    await onUpdated();
  };

  const create = (parentId: string) => {setName('');setError('');setEditor({kind: 'create', parentId});};
  const rename = (node: FolderNode) => {setName(node.name);setError('');setEditor({kind: 'rename', parentId: node.parent_id, node});};
  const remove = (node: FolderNode) => {setError('');setEditor({kind: 'delete', parentId: node.parent_id, node});};
  const save = async () => {
    if (!editor || saving || (editor.kind !== 'delete' && !name.trim())) return;
    setSaving(true);setError('');
    try {
      const node = editor.node;
      if (editor.kind === 'create') {
        await knowledgeRequest(path, 'POST', {parent_id: editor.parentId, name: name.trim()});
        if (editor.parentId) setExpanded(previous => new Set(previous).add(editor.parentId));
      } else if (node && editor.kind === 'rename') {
        await knowledgeRequest(`${path}/${encodeURIComponent(node.id)}`, 'PUT', {name: name.trim()});
        if (value === node.path || value?.startsWith(node.path + '/')) onChange(node.path.split('/').slice(0, -1).concat(name.trim()).join('/') + value.slice(node.path.length));
      } else if (node) {
        await knowledgeRequest(`${path}/${encodeURIComponent(node.id)}`, 'DELETE');
        if (value === node.path || value?.startsWith(node.path + '/')) onChange(null);
        setExpanded(previous => {const next = new Set(previous);next.delete(node.id);return next;});
      }
      await refresh();setEditor(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {setSaving(false);}
  };
  const dropTarget = (node: Pick<FolderNode, "id" | "path">) => ({
    onDragOver: (event: React.DragEvent) => {if (kb.can_write && !moving && event.dataTransfer.types.includes(wikiDragType)) {event.preventDefault();event.dataTransfer.dropEffect = "move";setDropping(node.id);}},
    onDragLeave: (event: React.DragEvent) => {if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropping(null);},
    onDrop: async (event: React.DragEvent) => {
      event.preventDefault();setDropping(null);
      if (!kb.can_write || moving) return;
      const item = readWikiDrag(event.dataTransfer, kb.id);
      if (!item) return;
      if (item.kind === "folder" && (item.id === node.id || node.path.startsWith(item.path + "/"))) {setError("不能将目录移动到自身或子目录");return;}
      setMoving(true);setError("");
      try {
        let movedPage: string | null = null;
        if (item.kind === "page") {
          const result = await knowledgeRequest<{id: string}>(`${kbPath(kb.id)}/wiki/move-page`, "PUT", {slug: item.slug, expected_revision: item.revision, folder_id: node.id});
          movedPage = result.id;
        } else await knowledgeRequest(`${path}/${encodeURIComponent(item.id)}`, "PUT", {parent_id: node.id, move_parent: true});
        onChange(node.path);await refresh();
        if (movedPage) await onPageMoved?.(movedPage);
      } catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));}
      finally {setMoving(false);}
    },
  });

  const render = (parentId: string, depth = 0): ReactNode => (
    <ul className={depth ? "ml-3 border-l border-[var(--app-border)] pl-2" : "space-y-1"}>
      {(children[parentId] || []).map((node) => {
        const isExpanded = expanded.has(node.id);
        return <li key={node.id}>
          <div draggable={kb.can_write && !moving} onDragStart={event => startWikiDrag(event.dataTransfer, {kbId: kb.id, kind: "folder", id: node.id, path: node.path})} {...dropTarget(node)} className={`group flex min-w-0 items-center rounded-lg transition-colors hover:bg-[var(--app-surface-hover)] ${dropping === node.id ? "outline outline-2 outline-emerald-500" : ""} ${value === node.path ? "bg-[var(--app-surface-muted)] font-medium text-[var(--app-text)]" : "text-[var(--app-text-muted)]"}`}>
            {node.has_children || node.page_count ? <button type="button" className="shrink-0 rounded p-1" aria-label={`${isExpanded ? "折叠" : "展开"}目录${node.path}`} onClick={async () => {
              const next = new Set(expanded);
              try {
                if (isExpanded) next.delete(node.id); else { next.add(node.id); if (!children[node.id]) await load(node.id); }
                setExpanded(next);setError('');
              } catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));}
            }}>{isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button> : <span className="w-6 shrink-0" />}
            <button type="button" className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-2 text-left text-sm" title={node.path} aria-label={`打开目录${node.path}`} aria-current={value === node.path ? "page" : undefined} onClick={() => {onChange(node.path);setExpanded(previous => new Set(previous).add(node.id));if (!children[node.id]) void load(node.id).catch(reason => setError(reason.message));}}>
              <Folder size={14} className="shrink-0" /><span className="truncate">{node.name}</span><span className="ml-auto text-xs text-[var(--app-text-muted)]">{node.page_count}</span>
            </button>
            {kb.can_write && <span className="hidden gap-1 pr-1 group-hover:flex group-focus-within:flex">
              <button type="button" className="rounded p-1 hover:bg-[var(--app-surface)]" title="新建子目录" aria-label={`在${node.name}下新建目录`} onClick={() => void create(node.id)}><FolderPlus size={13} /></button>
              <button type="button" className="rounded p-1 hover:bg-[var(--app-surface)]" title="重命名目录" aria-label={`重命名${node.name}`} onClick={() => void rename(node)}><Pencil size={13} /></button>
              <button type="button" className="rounded p-1 text-red-600 hover:bg-[var(--app-surface)]" title="删除目录" aria-label={`删除${node.name}`} onClick={() => void remove(node)}><Trash2 size={13} /></button>
            </span>}
          </div>
          {isExpanded && render(node.id, depth + 1)}
          {isExpanded && onOpen && <div className="ml-6"><FolderPages kb={kb} folder={node.path} pageType={pageType} revision={revision} onOpen={onOpen} scrollRoot={scrollRoot}/></div>}
        </li>;
      })}
    </ul>
  );

  return <div className="space-y-2">
    <div className="flex items-center justify-between">
      <span className="text-xs text-[var(--app-text-muted)]">Wiki目录</span>
      {kb.can_write && <button type="button" className="rounded p-1 text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]" title="新建根目录" aria-label="新建根目录" onClick={() => void create("")}><FolderPlus size={15} /></button>}
    </div>
    {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    <nav ref={nav} aria-label="Wiki目录树">
      <button type="button" className={`block w-full rounded-lg p-2 text-left text-sm transition-colors hover:bg-[var(--app-surface-hover)] ${value === null ? "bg-[var(--app-surface-muted)] font-medium text-[var(--app-text)]" : "text-[var(--app-text-muted)]"}`} aria-current={value === null ? "page" : undefined} onClick={() => onChange(null)}>全部页面 <span className="text-xs text-[var(--app-text-muted)]">{counts.total}</span></button>
      <button type="button" {...dropTarget({id: "", path: ""})} className={`block w-full rounded-lg p-2 text-left text-sm transition-colors hover:bg-[var(--app-surface-hover)] ${dropping === "" ? "outline outline-2 outline-emerald-500" : ""} ${value === "" ? "bg-[var(--app-surface-muted)] font-medium text-[var(--app-text)]" : "text-[var(--app-text-muted)]"}`} aria-current={value === "" ? "page" : undefined} onClick={() => onChange("")}>未分类 / 根目录 <span className="text-xs text-[var(--app-text-muted)]">{counts.unclassified}</span></button>
      {render("")}
    </nav>
    {moving && <p role="status" className="text-xs text-emerald-700">正在移动…</p>}
    {editor && <KnowledgeDialog title={uiText(editor.kind === 'create' ? '新建Wiki目录' : editor.kind === 'rename' ? '重命名Wiki目录' : '删除Wiki目录')} onClose={() => {if (!saving) setEditor(null);}}>
      <form className="space-y-4" onSubmit={event => {event.preventDefault();void save();}}>
        {editor.kind === 'delete' ? <p>删除目录“{editor.node?.name}”？目录必须为空。</p> : <label className="block text-sm">目录名称<input autoFocus required maxLength={100} className={inputClass} value={name} onChange={event => setName(event.target.value)}/></label>}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2"><button className={primaryClass} disabled={saving || (editor.kind !== 'delete' && !name.trim())}>{saving ? '保存中…' : editor.kind === 'delete' ? '确认删除' : '保存目录'}</button><button type="button" className={buttonClass} disabled={saving} onClick={() => setEditor(null)}>取消</button></div>
      </form>
    </KnowledgeDialog>}
  </div>;
}

function FolderPages({kb, folder, pageType, revision, onOpen, scrollRoot}: {kb: KnowledgeBase; folder: string; pageType: string; revision: number; onOpen: (id: string) => void; scrollRoot?: RefObject<HTMLElement>}) {
  const catalog = useKnowledgeWikiCatalog(kb.id, {folder, pageType}), previous = useRef(revision);
  useEffect(() => {if (previous.current !== revision) {previous.current = revision;void catalog.reload();}}, [revision, catalog.reload]);
  return <KnowledgeWikiPageList kbId={kb.id} pages={catalog.pages} total={catalog.total} resetKey={`${kb.id}:${folder}:${pageType}`} canDrag={kb.can_write} busy={false} loading={catalog.loading} error={catalog.error} hasMore={catalog.next_offset !== null} onMore={catalog.error ? catalog.reload : catalog.loadMore} onOpen={onOpen} scrollRoot={scrollRoot}/>;
}
