import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { kbPath, knowledgeRequest } from "../../services/knowledgeWorkspace";
import {buttonClass} from "./KnowledgeSettingsForm";

type Resource = {id: string; name: string; type: string; has_children?: boolean};
const key = (space: string, parent: string) => JSON.stringify([space, parent]);
const branch = (node: Resource, space: string) => node.type === "wiki_space" ? {space: node.id, parent: ""} : {space, parent: node.id};
export default function KnowledgeSourceResources({kbId, sourceId, connector, config, selected, onChange, disabled}: {
  kbId: string; sourceId?: string; connector: string; config: Record<string, unknown>;
  selected: string[]; onChange: (ids: string[]) => void; disabled: boolean;
}) {
  const [children, setChildren] = useState<Record<string, Resource[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const selectedRef = useRef(selected);selectedRef.current = selected;
  const requestRef = useRef<AbortController | null>(null);
  const configKey = JSON.stringify(Object.fromEntries(Object.entries(config).filter(([field]) => field !== "resource_ids")));
  const path = `${kbPath(kbId)}/data-sources`;
  const fetchChildren = async (space: string, parent: string, signal: AbortSignal, values: Record<string, unknown>) => {
    if (sourceId) return (await knowledgeRequest<{resources: Resource[]}>(`${path}/${encodeURIComponent(sourceId)}/browse`, "POST", {config: values, space_id: space, parent_id: parent}, {signal})).resources;
    if (connector === "gitlab") {
      const result = await knowledgeRequest<{projects: {id: string; path: string; name: string}[]}>(`${path}/gitlab/projects`, "POST", {base_url: values.base_url || "https://gitlab.com", token: values.token}, {signal});
      return result.projects.map(project => ({id: project.id, name: project.path || project.name, type: "project"}));
    }
    return (await knowledgeRequest<{resources: Resource[]}>(`${path}/${connector}/resources`, "POST", {config: values, space_id: space, parent_id: parent}, {signal})).resources;
  };
  useEffect(() => {
    const controller = new AbortController();requestRef.current = controller;
    setChildren({});setExpanded(new Set());setPending(new Set([key("", "")]));setError("");
    const values = JSON.parse(configKey) as Record<string, unknown>;
    const restore = async () => {
      const root = await fetchChildren("", "", controller.signal, values);
      if (controller.signal.aborted) return;
      const loaded: Record<string, Resource[]> = {[key("", "")]: root};
      setChildren({...loaded});
      if (!sourceId || !selectedRef.current.length) return;
      const ancestors = await knowledgeRequest<Record<string, string[]>>(`${path}/${encodeURIComponent(sourceId)}/resource-ancestors`, "POST", {resource_ids: selectedRef.current}, {signal: controller.signal});
      const wanted = new Set(Object.values(ancestors).flat());
      const open = new Set<string>();
      const visit = async (nodes: Resource[], space: string, trail: string[]) => {
        for (const node of nodes) {
          if (!wanted.has(node.id) || trail.includes(node.id)) continue;
          const next = branch(node, space), context = key(next.space, next.parent);
          loaded[context] = await fetchChildren(next.space, next.parent, controller.signal, values);
          open.add(context);
          await visit(loaded[context], next.space, [...trail, node.id]);
        }
      };
      await visit(root, "", []);
      if (!controller.signal.aborted) {setChildren(loaded);setExpanded(open);}
    };
    void restore().catch(reason => {if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));})
      .finally(() => {if (!controller.signal.aborted) setPending(new Set());});
    return () => {controller.abort();};
  }, [kbId, sourceId, connector, configKey, revision]);
  const toggle = async (node: Resource, space: string) => {
    const controller = requestRef.current;
    if (!controller || controller.signal.aborted) return;
    const next = branch(node, space), context = key(next.space, next.parent);
    if (expanded.has(context)) {setExpanded(previous => {const value = new Set(previous);value.delete(context);return value;});return;}
    try {
      if (!children[context]) {
        setPending(previous => new Set(previous).add(context));
        const result = await fetchChildren(next.space, next.parent, controller.signal, JSON.parse(configKey));
        if (controller.signal.aborted || requestRef.current !== controller) return;
        setChildren(previous => ({...previous, [context]: result}));
      }
      setExpanded(previous => new Set(previous).add(context));
    } catch (reason) {if (!controller.signal.aborted && requestRef.current === controller) setError(reason instanceof Error ? reason.message : String(reason));}
    finally {if (requestRef.current === controller) setPending(previous => {const value = new Set(previous);value.delete(context);return value;});}
  };
  const render = (space: string, parent: string, trail: string[] = []): ReactNode => <ul className={trail.length ? "ml-4 border-l pl-3" : ""}>
    {(children[key(space, parent)] || []).filter(node => !trail.includes(node.id)).map(node => {
      const next = branch(node, space), context = key(next.space, next.parent), opened = expanded.has(context);
      return <li key={node.id}><div className="flex items-center gap-1 py-1">
        {node.has_children || node.type === "wiki_space" ? <button type="button" aria-label={`${opened ? "折叠" : "展开"}资源 ${node.name}`} disabled={disabled || pending.has(context)} onClick={() => void toggle(node, space)} className="rounded p-1 hover:bg-slate-100">{opened ? <ChevronDown size={15}/> : <ChevronRight size={15}/>}</button> : <span className="w-6"/>}
        <label className="flex min-w-0 flex-1 items-center gap-2 text-sm"><input type="checkbox" disabled={disabled || (connector !== "gitlab" && selected.length >= 100 && !selected.includes(node.id))} checked={selected.includes(node.id)} onChange={event => onChange(event.target.checked ? connector === "gitlab" ? [node.id] : [...new Set([...selected, node.id])] : selected.filter(id => id !== node.id))}/><span className="truncate" title={node.name}>{node.name}</span></label>
      </div>{opened && render(next.space, next.parent, [...trail, node.id])}</li>;
    })}
  </ul>;
  const loaded = new Map(Object.values(children).flat().map(node => [node.id, node.name]));
  return <section aria-label="选择同步资源" className="space-y-3">
    <div className="flex items-center justify-between"><h3 className="text-sm font-medium">同步范围 · 已选 {selected.length} 项</h3><button type="button" className={buttonClass} disabled={disabled || pending.size > 0} onClick={() => setRevision(value => value + 1)}>重新读取资源</button></div>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {pending.size > 0 && <p role="status" className="text-xs text-slate-500">正在读取资源并展开已选目录…</p>}
    <div className="max-h-80 overflow-auto rounded-lg border p-3">{render("", "")}{!pending.size && !children[key("", "")]?.length && <p className="text-sm text-slate-400">暂无可访问资源</p>}</div>
    {selected.length > 0 && <div className="flex flex-wrap gap-2">{selected.map(id => <button key={id} type="button" disabled={disabled} className="max-w-full truncate rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-800" title="移除此资源" onClick={() => onChange(selected.filter(value => value !== id))}>{loaded.get(id) || id} ×</button>)}</div>}
  </section>;
}
