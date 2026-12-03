import {useCallback, useEffect, useRef, useState} from 'react';
import {kbPath, knowledgeRequest} from '../../services/knowledgeWorkspace';
import {wikiTypes, type WikiPage} from './KnowledgeWikiEditor';
import {buttonClass} from './KnowledgeSettingsForm';

type Group = {type: keyof typeof wikiTypes; total: number; items: Omit<WikiPage,'content'>[]; next_offset: number | null};

const chip = (active: boolean) => `inline-flex h-7 cursor-pointer items-center rounded-full border px-2.5 text-xs transition-colors ${
  active
    ? "border-[var(--app-border)] bg-[var(--app-surface-muted)] font-medium text-[var(--app-text)]"
    : "border-transparent text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]"
}`;

function Category({group, kbId, onOpen}: {group: Group; kbId: string; onOpen: (id: string)=>void}) {
  const [data,setData]=useState(group), [busy,setBusy]=useState(false), [error,setError]=useState('');
  const sentinel=useRef<HTMLDivElement>(null), loading=useRef(false), generation=useRef(0);
  useEffect(()=>{generation.current++;loading.current=false;setData(group);return ()=>{generation.current++;};},[group]);
  const load=useCallback(async()=>{
    if(loading.current||data.next_offset===null)return;
    loading.current=true;setBusy(true);const token=generation.current;
    try {const response=await knowledgeRequest<{groups:Group[]}>(`${kbPath(kbId)}/wiki-index?types=${data.type}&offset=${data.next_offset}&limit=20`);
      const next=response.groups.find(row=>row.type===data.type);
      if(next&&token===generation.current){setData(current=>({...next,items:[...current.items,...next.items.filter(row=>!current.items.some(item=>item.id===row.id))]}));setError('');}
    }catch(reason){if(token===generation.current)setError(reason instanceof Error?reason.message:String(reason));}
    finally{if(token===generation.current){loading.current=false;setBusy(false);}}
  },[kbId,data.type,data.next_offset]);
  useEffect(()=>{if(!sentinel.current||data.next_offset===null||error)return;const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))void load();},{rootMargin:'100px'});observer.observe(sentinel.current);return ()=>observer.disconnect();},[load,data.next_offset,error]);
  return <section aria-label={`${wikiTypes[data.type]}分类`} className="flex min-w-0 flex-col rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
    <header className="mb-2 flex items-center justify-between gap-2">
      <h3 className="font-medium text-[var(--app-text)]">{wikiTypes[data.type]}</h3>
      <span className="shrink-0 rounded-full bg-[var(--app-surface-muted)] px-2 py-0.5 text-xs text-[var(--app-text-muted)]">{data.total} 篇</span>
    </header>
    {!data.total && <p className="text-sm text-[var(--app-text-muted)]">暂无页面</p>}
    <ul className="space-y-0.5">
      {data.items.map(item=><li key={item.id}>
        <button aria-label={`从索引打开 ${item.title}`} className="w-full cursor-pointer rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--app-surface-hover)]" onClick={()=>onOpen(item.id)}>
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-medium text-[var(--app-text)]">{item.title}</span>
            {item.folder && <small className="shrink-0 truncate text-[11px] text-[var(--app-text-muted)]">{item.folder}</small>}
          </span>
          {item.summary && <p className="mt-0.5 line-clamp-2 text-xs text-[var(--app-text-muted)]">{item.summary}</p>}
        </button>
      </li>)}
    </ul>
    {data.next_offset!==null&&<div ref={sentinel} className="mt-3"><button className={buttonClass} disabled={busy} onClick={()=>void load()}>{busy?'加载中…':'加载更多'}</button></div>}
    {error&&<p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
  </section>;
}

export default function KnowledgeWikiIndex({kbId,onOpen}: {kbId:string;onOpen:(id:string)=>void}) {
  const [kind,setKind]=useState(''),[groups,setGroups]=useState<Group[]>([]),[error,setError]=useState('');
  useEffect(()=>{const controller=new AbortController();setGroups([]);setError('');
    knowledgeRequest<{groups:Group[]}>(`${kbPath(kbId)}/wiki-index?limit=20${kind?'&types='+kind:''}`,'GET',undefined,{signal:controller.signal}).then(result=>{if(!controller.signal.aborted)setGroups(result.groups);}).catch(reason=>{if(!controller.signal.aborted)setError(reason.message);});return ()=>controller.abort();
  },[kbId,kind]);
  return <section aria-label="Wiki系统索引" className="space-y-4">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-xl font-semibold tracking-tight">系统索引</h2><p className="mt-1 text-sm text-[var(--app-text-muted)]">按类型浏览知识库中的全部 Wiki 页面。</p></div>
      <nav aria-label="Wiki索引分类" className="flex flex-wrap gap-1">{[['','全部分类'],...Object.entries(wikiTypes)].map(([value,label])=><button key={value} className={chip(kind===value)} aria-pressed={kind===value} onClick={()=>setKind(value)}>{label}</button>)}</nav>
    </header>
    {error&&<p role="alert" className="text-red-600">{error}</p>}
    {!groups.length&&!error&&<p className="text-sm text-[var(--app-text-muted)]">暂无 Wiki 页面。</p>}
    <div className="grid gap-4 xl:grid-cols-2">{groups.map(group=><Category key={group.type} group={group} kbId={kbId} onOpen={onOpen}/>)}</div>
  </section>;
}