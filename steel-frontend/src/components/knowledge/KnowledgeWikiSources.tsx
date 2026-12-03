import {useEffect, useRef, useState} from 'react';
import {kbPath, knowledgeRequest, KnowledgeRequestError, type KnowledgeDocument} from '../../services/knowledgeWorkspace';
import {buttonClass, inputClass} from './KnowledgeSettingsForm';

export default function KnowledgeWikiSources({kbId, value, onChange, initial = [], limit = 20, onAvailabilityChange}: {
  kbId: string; value: string[]; onChange: (ids: string[]) => void; initial?: {document_id: string; title: string}[];
  limit?: number; onAvailabilityChange?: (ready: boolean, unavailable: string[]) => void;
}) {
  const [query, setQuery] = useState(''), [page, setPage] = useState(1);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]), [total, setTotal] = useState(0);
  const [known, setKnown] = useState<Record<string, KnowledgeDocument | null>>({});
  const [loading, setLoading] = useState(false), [error, setError] = useState('');
  const callback = useRef(onAvailabilityChange);callback.current = onAvailabilityChange;
  const selection = value.join('\n');
  useEffect(() => {setQuery('');setPage(1);setKnown({});}, [kbId]);
  useEffect(() => {
    let active = true;setLoading(true);setError('');
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({page: String(page), page_size: '50', keyword: query.trim(), parse_status: 'completed', include_facets: 'false'});
      void knowledgeRequest<{documents: KnowledgeDocument[]; total: number}>(`${kbPath(kbId)}/documents?${params}`).then(result => {
        if (!active) return;
        setDocuments(result.documents);setTotal(result.total);
        setKnown(previous => ({...previous, ...Object.fromEntries(result.documents.map(doc => [doc.id, doc]))}));
      }).catch(e => {if (active) setError(e.message);}).finally(() => {if (active) setLoading(false);});
    }, query.trim() ? 250 : 0);
    return () => {active = false;window.clearTimeout(timer);};
  }, [kbId, page, query]);
  useEffect(() => {
    let active = true;
    const ids = selection ? selection.split('\n') : [];
    callback.current?.(false, []);
    void Promise.all(ids.map(async id => {
      try {return [id, (await knowledgeRequest<{document: KnowledgeDocument}>(`${kbPath(kbId)}/documents/${encodeURIComponent(id)}`)).document] as const;}
      catch (e) {if (e instanceof KnowledgeRequestError && [403, 404].includes(e.status)) return [id, null] as const;throw e;}
    })).then(rows => {if (active) {setKnown(previous => ({...previous, ...Object.fromEntries(rows)}));callback.current?.(true, rows.filter(([, doc]) => !doc || doc.status !== 'completed').map(([id]) => id));}})
      .catch(e => {if (active) {setError(e.message);callback.current?.(false, []);}});
    return () => {active = false;};
  }, [kbId, selection]);
  const title = (id: string) => known[id]?.paper_name || known[id]?.source_file || initial.find(row => row.document_id === id)?.title || id;
  const unavailable = value.some(id => known[id] === null || known[id] && known[id]?.status !== 'completed');
  return <div className="space-y-3">
    <input className={inputClass} aria-label="搜索来源文档" placeholder="搜索已入库文档" value={query} onChange={event => {setQuery(event.target.value);setPage(1);}}/>
    {value.length > 0 && <div aria-label="已选来源" className="max-h-40 space-y-1 overflow-auto">{value.map(id => <button key={id} type="button" className={`block text-left text-xs underline ${known[id] === null || known[id] && known[id]?.status !== 'completed' ? 'text-red-600' : 'text-emerald-700'}`} onClick={() => onChange(value.filter(item => item !== id))}>移除来源：{title(id)}{known[id] === null ? '（不可用）' : ''}</button>)}</div>}
    <div className="flex flex-wrap items-center gap-2 text-xs"><button type="button" className={buttonClass} disabled={loading} onClick={() => onChange([...new Set([...value, ...documents.map(doc => doc.id)])].slice(0, limit))}>选择本页</button><button type="button" className={buttonClass} onClick={() => onChange([])}>清空</button><span>已选 {value.length} / {limit} 篇</span></div>
    <div className="max-h-64 space-y-2 overflow-auto">{!loading && documents.map(doc => <label className="flex gap-2 text-sm" key={doc.id}><input type="checkbox" checked={value.includes(doc.id)} disabled={!value.includes(doc.id) && value.length >= limit} onChange={event => onChange(event.target.checked ? [...value, doc.id] : value.filter(id => id !== doc.id))}/>{doc.paper_name || doc.source_file}</label>)}</div>
    {loading && <p role="status" className="text-xs">正在读取文档…</p>}{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {unavailable && <p role="alert" className="text-sm text-red-600">所选来源不可用或尚未完成入库，请移除后继续。</p>}
    <div className="flex items-center gap-2 text-xs"><button type="button" className={buttonClass} disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>上一页</button><span>第 {page} / {Math.max(1, Math.ceil(total / 50))} 页 · 共 {total} 篇</span><button type="button" className={buttonClass} disabled={loading || page * 50 >= total} onClick={() => setPage(page + 1)}>下一页</button></div>
  </div>;
}
