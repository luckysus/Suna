import {useEffect, useMemo, useRef, useState} from 'react';
import {ChevronDown, ChevronRight, RefreshCw, X} from 'lucide-react';
import {knowledgeRequest} from '../../services/knowledgeWorkspace';
import useKnowledgeProcessingTrace, {type ProcessingSpan, type ProcessingSpanDetail} from './useKnowledgeProcessingTrace';
import AppSelect from '../ui/AppSelect';
import { formatBeijingTime } from '../../utils/date';

const active = (status: string) => ['pending', 'running', 'processing', 'finalizing'].includes(status);
const failed = (status: string) => ['failed', 'cancelled'].includes(status);
const time = (value: number) => value < 1000 ? `${Math.round(value)}ms` : value < 60000 ? `${(value / 1000).toFixed(1)}s` : `${Math.floor(value / 60000)}m${Math.round(value / 1000) % 60}s`;
const color = (span: ProcessingSpan) => failed(span.status) ? 'bg-red-500' : active(span.status) ? 'bg-amber-500' : 'bg-emerald-500';
const labels: Record<string, string> = {
  uploaded: '已接收', parsing: '文档解析', parsed: '解析完成', docreader: '文档解析', chunking: '分块', embedding: '向量化', indexing: '建立索引',
  'indexing.persist': '写入索引', multimodal: '图片理解', postprocess: '知识增强', completed: '处理完成',
  'postprocess.extract': '知识抽取', 'postprocess.wiki': 'Wiki 生成', 'postprocess.auto_tag': '自动标签',
  'postprocess.question': '问题生成', 'postprocess.question.embedding': '问题向量化', 'postprocess.review': '审阅跨文档条目',
  'postprocess.finalize': '整理链接与索引', 'postprocess.generate': '生成页面', 'postprocess.publish': '发布页面',
  'postprocess.queued': '等待可用批次', 'postprocess.failed': '失败位置', retry_wait: '等待自动重试',
};
const GROUP_ORDER = ['parsing', 'chunking', 'embedding', 'multimodal', 'postprocess', 'other'] as const;
const GROUP_TITLES: Record<string, string> = {
  parsing: '文档解析', docreader: '文档解析', chunking: '分块', embedding: '向量化与索引', multimodal: '图片理解', postprocess: '知识增强', other: '其他任务',
};
const stageOf = (span: ProcessingSpan) => {
  const name = span.name;
  if (name === 'parsing' || name === 'parsed' || name === 'docreader') return 'parsing';
  if (name === 'chunking' || name.startsWith('chunking.')) return 'chunking';
  if (name === 'embedding' || name.startsWith('embedding.') || name === 'indexing' || name === 'indexing.persist') return 'embedding';
  if (name === 'multimodal' || name.startsWith('multimodal.')) return 'multimodal';
  if (name === 'postprocess' || name.startsWith('postprocess.')) return 'postprocess';
  return 'other';
};
const taskBase = (name: string): {key: string; label: string} | null => {
  const patterns: Array<[string, string, string]> = [
    ['multimodal.caption[', 'caption', '图片描述'],
    ['multimodal.ocr[', 'ocr', 'OCR 识别'],
    ['multimodal.observe[', 'observe', '图片理解'],
    ['postprocess.publish.page[', 'publish', '发布 Wiki 页面'],
    ['postprocess.page[', 'page', '生成 Wiki 页面'],
    ['postprocess.extract.chunk[', 'extract', '知识抽取'],
    ['postprocess.reduce[', 'reduce', '跨文档归纳'],
  ];
  const found = patterns.find(([prefix]) => name.startsWith(prefix));
  return found ? {key: found[1], label: found[2]} : null;
};
const groupTitle = (stage: string) => GROUP_TITLES[stage] || GROUP_TITLES.other;
type Row = {type: 'group'; key: string; title: string; count: number; failedCount: number; runningCount: number} | {type: 'span'; span: ProcessingSpan; depth: number; hasChildren: boolean};

export default function KnowledgeProcessingTrace({kbId, documentId}: {kbId: string; documentId: string}) {
  const [attempt, setAttempt] = useState<number | null>(null);
  const {result, error, refresh, path} = useKnowledgeProcessingTrace(kbId, documentId, attempt);
  const viewport = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(new Set<string>()), [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<ProcessingSpanDetail | null>(null), [detailError, setDetailError] = useState('');
  const [tab, setTab] = useState<'overview' | 'input' | 'output' | 'metadata' | 'json'>('overview'), [filter, setFilter] = useState('all');
  const [copyMessage, setCopyMessage] = useState('');
  const detailValue = detail ? tab === 'input' ? detail.input_payload : tab === 'output' ? detail.output_payload : tab === 'metadata' ? detail.metadata : detail : null;
  const copy = async () => {try {await navigator.clipboard.writeText(JSON.stringify(detailValue, null, 2));setCopyMessage('已复制');} catch {setCopyMessage('复制失败，请重试');}};
  useEffect(() => setCopyMessage(''), [tab, selected]);
  const [zoom, setZoom] = useState(1), [top, setTop] = useState(0), [now, setNow] = useState(Date.now());
  const [collapsedGroups, setCollapsedGroups] = useState(new Set<string>());
  useEffect(() => {if (viewport.current) viewport.current.scrollTop = 0;setTop(0);}, [path, attempt, filter]);
  useEffect(() => {setSelected(null);setDetail(null);setCollapsed(new Set());setAttempt(null);setTop(0);setCollapsedGroups(new Set());}, [path]);
  useEffect(() => {setSelected(null);setDetail(null);}, [attempt]);
  useEffect(() => {const timer = setInterval(() => setNow(Date.now()), 1000);return () => clearInterval(timer);}, []);
  const selectedSpan = result?.spans.find(span => span.span_id === selected);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();setDetailError('');
    knowledgeRequest<ProcessingSpanDetail>(`${path}/${encodeURIComponent(selected)}`, 'GET', undefined, {signal: controller.signal})
      .then(value => {if (!controller.signal.aborted) setDetail(value);})
      .catch(reason => {if (!controller.signal.aborted) setDetailError(reason.message);});
    return () => controller.abort();
  }, [path, selected, selectedSpan?.status, result?.watermark]);
  const spans = useMemo(() => result?.spans || [], [result?.spans]);
  const displayLabels = useMemo(() => {
    const counts = new Map<string, number>(), labelsBySpan = new Map<string, string>();
    [...spans].sort((a, b) => a.started_at.localeCompare(b.started_at) || a.span_id.localeCompare(b.span_id)).forEach(span => {
      const base = taskBase(span.name);
      if (!base) return;
      const index = (counts.get(base.key) || 0) + 1;
      counts.set(base.key, index);
      labelsBySpan.set(span.span_id, `${base.label} #${index}`);
    });
    return labelsBySpan;
  }, [spans]);
  const spanLabel = (span: ProcessingSpan) => displayLabels.get(span.span_id) || labels[span.name] || labels[span.name.replace(/\[.*$/, '')] || span.name.replace(/\[.*$/, '');
  const failedSpans = useMemo(() => spans.filter(span => failed(span.status)), [spans]);
  const collapseKey = useRef('');
  useEffect(() => {
    if (!result) return;
    const key = `${path}:${attempt ?? 'latest'}:${result.selected_attempt}:${spans.length ? 'loaded' : 'empty'}`;
    if (collapseKey.current === key) return;
    collapseKey.current = key;
    if (!spans.length) return;
    const parents = new Set(spans.map(span => span.parent_span_id).filter((id): id is string => !!id));
    const byId = new Map(spans.map(span => [span.span_id, span]));
    for (const span of failedSpans) {
      parents.delete(span.span_id);
      let parent = span.parent_span_id;
      while (parent) {
        parents.delete(parent);
        parent = byId.get(parent)?.parent_span_id ?? null;
      }
    }
    setCollapsed(parents);
  }, [path, attempt, result, spans, failedSpans]);
  const rows = useMemo(() => {
    const children = new Map<string, ProcessingSpan[]>();
    const sorted = [...spans].sort((a, b) => a.started_at.localeCompare(b.started_at) || a.span_id.localeCompare(b.span_id));
    const ids = new Set(sorted.map(span => span.span_id));
    for (const span of sorted) {const parent = span.parent_span_id && ids.has(span.parent_span_id) ? span.parent_span_id : '';children.set(parent, [...(children.get(parent) || []), span]);}
    const stats = new Map<string, {count: number; failed: number; running: number}>();
    for (const span of sorted) {
      const stage = stageOf(span);
      const stat = stats.get(stage) || {count: 0, failed: 0, running: 0};
      stat.count += 1;
      if (failed(span.status)) stat.failed += 1;
      if (active(span.status)) stat.running += 1;
      stats.set(stage, stat);
    }
    const match = (span: ProcessingSpan) => filter === 'all' || (filter === 'failed' ? failed(span.status) : active(span.status));
    const grouped = new Map<string, Row[]>(), visited = new Set<string>();
    const walk = (span: ProcessingSpan, depth: number, output: Row[]) => {
      if (visited.has(span.span_id)) return;
      visited.add(span.span_id);
      const shown = match(span);
      if (shown) output.push({type: 'span', span, depth, hasChildren: children.has(span.span_id)});
      if (!collapsed.has(span.span_id) || !shown) for (const child of children.get(span.span_id) || []) walk(child, depth + (shown ? 1 : 0), output);
    };
    for (const root of children.get('') || []) {
      const stage = stageOf(root), output = grouped.get(stage) || [];
      walk(root, 0, output);
      grouped.set(stage, output);
    }
    const output: Row[] = [];
    for (const stage of GROUP_ORDER) {
      const items = grouped.get(stage);
      if (!items?.length) continue;
      const stat = stats.get(stage) || {count: items.length, failed: 0, running: 0};
      output.push({type: 'group', key: stage, title: groupTitle(stage), count: stat.count, failedCount: stat.failed, runningCount: stat.running});
      if (!collapsedGroups.has(stage)) output.push(...items);
    }
    return output;
  }, [spans, collapsed, collapsedGroups, filter]);
  const start = result?.started_at ? Date.parse(result.started_at) : now;
  const end = result?.finished_at ? Date.parse(result.finished_at) : now;
  const duration = Math.max(1, end - start), first = Math.max(0, Math.floor(top / 32) - 5), shown = rows.slice(first, first + 32);
  const running = Object.entries(result?.counts || {}).reduce((sum, [status, count]) => sum + (active(status) ? count : 0), 0);
  return <section aria-label="处理流水线" className="space-y-3">
    {result?.lifecycle && <p className="text-xs text-slate-500" aria-label="处理总生命周期">总任务：{result.lifecycle.status==='pending'?'排队 / 等待重试':result.lifecycle.status==='running'?'运行中':result.lifecycle.status==='completed'?'已完成':result.lifecycle.status==='failed'?'失败':'已停止'} · 总耗时 {time(result.lifecycle.finished_at ? result.lifecycle.duration_ms : now-Date.parse(result.lifecycle.started_at))} · 尝试 #{result.lifecycle.attempt}</p>}
    <header className="space-y-2"><div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
      <strong className="text-slate-700">{result?.attempt_status === 'completed' ? '本次处理已完成' : result?.attempt_status === 'failed' ? '本次处理失败' : result?.attempt_status === 'cancelled' ? '本次处理已停止' : '处理中'}</strong>
      <span>耗时 {time(duration)}</span><span>主流程 {result?.main_stages_completed ?? 0}/5</span><span>运行中 {running} · 失败 {result?.counts?.failed || 0} · 已完成步骤 {result?.counts?.completed || 0}</span><span>{result?.selected_attempt === 0 ? '全部尝试' : `尝试 #${result?.selected_attempt ?? 1}`}</span>
      <button aria-label="刷新处理流水线" title="刷新" onClick={refresh}><RefreshCw size={14}/></button>
    </div><div aria-label="处理阶段" className="flex flex-wrap gap-3 text-xs">{result?.stages.map(stage => <span key={stage.name} data-stage={stage.name} data-status={stage.status}>{groupTitle(stage.name)}：{{completed: '完成', skipped: '跳过', not_started: '未开始', failed: '失败', cancelled: '已停止', running: '处理中'}[stage.status] || stage.status}</span>)}</div><div className="flex flex-wrap items-center gap-3 text-xs">
      <label className="inline-flex items-center gap-1.5">任务状态 <AppSelect aria-label="流水线任务筛选" value={filter} onChange={value => {setFilter(value);setTop(0);}} options={[{ value: "all", label: "全部" }, { value: "running", label: "运行中" }, { value: "failed", label: "失败 / 已停止" }]}/></label>
      <label className="inline-flex items-center gap-1.5">尝试 <AppSelect aria-label="流水线尝试筛选" className="w-32" value={attempt === null ? "latest" : String(attempt)} onChange={value => {setAttempt(value === "latest" ? null : Number(value));setTop(0);}} options={[{ value: "latest", label: "最新一次" }, { value: "0", label: "全部" }, ...Array.from({length: result?.current_attempt || 1}, (_, i) => ({ value: String(i + 1), label: `#${i + 1}` }))]}/></label>
      <label>缩放 <input aria-label="时间轴缩放" className="w-24 align-middle" type="range" min={1} max={8} step={0.5} value={zoom} onChange={event => setZoom(Number(event.target.value))}/></label><button className="underline" onClick={() => setZoom(1)}>适应时间轴</button>
      <button className="underline" onClick={() => {setCollapsed(new Set());setTop(0);}}>展开全部</button><button className="underline" onClick={() => {setCollapsed(new Set(spans.map(span => span.span_id)));setTop(0);}}>折叠子任务</button>
    </div></header>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {failedSpans.length > 0 && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-xs">
      <p className="font-medium text-red-700">失败 / 已停止 {failedSpans.length} 项，已置顶</p>
      <div className="mt-2 flex flex-wrap gap-1.5">{failedSpans.slice(0, 8).map(span => <button key={span.span_id} type="button" className="max-w-full truncate rounded border border-red-200 bg-white px-2 py-1 text-left text-red-700 hover:bg-red-100" title={span.name} onClick={() => {setSelected(span.span_id);setTab('overview');}}>{spanLabel(span)}</button>)}{failedSpans.length > 8 && <span className="py-1 text-red-600">还有 {failedSpans.length - 8} 项</span>}</div>
    </div>}
    {!result && !error && <p role="status">正在加载处理流水线…</p>}
    <div ref={viewport} role="region" aria-label="处理瀑布时间轴" className="h-[42vh] min-h-64 overflow-auto rounded border" onScroll={event => setTop(event.currentTarget.scrollTop)}>
      <div style={{minWidth: `${Math.max(640, 640 * zoom)}px`}}>
        <div className="sticky top-0 z-20 flex h-8 border-b bg-slate-50 text-[10px] text-slate-500"><span className="sticky left-0 w-72 shrink-0 bg-slate-50 p-2">任务 · 耗时</span><div className="flex flex-1 justify-between px-1">{Array.from({length: 6}, (_, i) => <span key={i}>{time(duration * i / 5)}</span>)}</div></div>
        <div style={{height: rows.length * 32, position: 'relative'}}>
          {shown.map((row, offset) => row.type === 'group' ? <div key={`group-${row.key}`} className="absolute flex h-8 w-full items-center border-b bg-slate-100 text-[11px] font-medium text-slate-700" style={{top: (first + offset) * 32}}>
            <button type="button" aria-expanded={!collapsedGroups.has(row.key)} className="flex min-w-0 flex-1 items-center gap-1 px-2 text-left" onClick={() => {setTop(0);setCollapsedGroups(previous => {const next = new Set(previous);if (next.has(row.key)) next.delete(row.key);else next.add(row.key);return next;});}}>
              {collapsedGroups.has(row.key) ? <ChevronRight size={12}/> : <ChevronDown size={12}/>}<span>{row.title}</span><span className="font-normal text-slate-500">{row.count} 项</span>{row.runningCount > 0 && <span className="text-amber-600">运行中 {row.runningCount}</span>}{row.failedCount > 0 && <span className="font-semibold text-red-600">失败 {row.failedCount}</span>}
            </button>
          </div> : <div key={row.span.span_id} className={`absolute flex h-8 w-full items-center border-b text-xs ${selected === row.span.span_id ? 'bg-emerald-50' : 'bg-white hover:bg-slate-50'}`} style={{top: (first + offset) * 32}}>
            <div className="sticky left-0 z-10 flex h-full w-72 shrink-0 items-center bg-inherit pr-2" style={{paddingLeft: Math.min(8 + row.depth * 14, 120)}}>
              {row.hasChildren ? <button aria-label={`${collapsed.has(row.span.span_id) ? '展开' : '折叠'}${spanLabel(row.span)}`} onClick={() => setCollapsed(previous => {const next = new Set(previous);if (next.has(row.span.span_id)) next.delete(row.span.span_id);else next.add(row.span.span_id);return next;})}>{collapsed.has(row.span.span_id) ? <ChevronRight size={12}/> : <ChevronDown size={12}/>}</button> : <span className="w-3 shrink-0"/>}
              <span className={`mx-1 h-1.5 w-1.5 shrink-0 rounded-full ${color(row.span)}`}/><button title={row.span.name} className={`min-w-0 flex-1 truncate text-left font-mono text-[11px] ${failed(row.span.status) ? 'font-semibold text-red-700' : ''}`} onClick={() => {setSelected(row.span.span_id);setTab('overview');}}>{spanLabel(row.span)}</button><span className="ml-1 text-[10px] text-slate-500">{time(row.span.finished_at ? row.span.duration_ms : now - Date.parse(row.span.started_at))}</span>
            </div><button aria-label={`查看任务${row.span.name}`} className="relative h-full flex-1" onClick={() => {setSelected(row.span.span_id);setTab('overview');}} style={{backgroundImage: 'linear-gradient(to right,#e2e8f0 1px,transparent 1px)', backgroundSize: '20% 100%'}}>
              {row.span.finished_at && row.span.downstream_finished_at && Date.parse(row.span.downstream_finished_at) > Date.parse(row.span.finished_at) && <span aria-label="下游任务耗时" className="absolute top-[15px] h-px border-t border-dashed border-slate-400" style={{left: `${(Date.parse(row.span.finished_at) - start) / duration * 100}%`, width: `${(Date.parse(row.span.downstream_finished_at) - Date.parse(row.span.finished_at)) / duration * 100}%`}}/>}
              <span className={`absolute top-3 h-2 min-w-1 rounded-sm ${color(row.span)} ${active(row.span.status) ? 'animate-pulse' : ''}`} style={{left: `${Math.max(0, Date.parse(row.span.started_at) - start) / duration * 100}%`, width: `${Math.min(100, (row.span.finished_at ? row.span.duration_ms : now - Date.parse(row.span.started_at)) / duration * 100)}%`}}/>
            </button>
          </div>)}
        </div>
      </div>
      {result && !rows.length && <p className="p-4 text-sm text-slate-500">{spans.length ? '没有匹配任务' : '暂无处理记录；后续解析和 Wiki 任务会记录流水线。'}</p>}
    </div>
    {selected && <section aria-label="流水线任务详情" className="space-y-3 rounded border p-3">
      <header className="flex items-center justify-between gap-2"><strong className="truncate text-xs" title={selectedSpan?.name}>{selectedSpan ? spanLabel(selectedSpan) : ''}</strong><button aria-label="关闭任务详情" onClick={() => setSelected(null)}><X size={14}/></button></header>
      <nav className="flex gap-4 border-b pb-2" aria-label="流水线详情标签">{(['overview', 'input', 'output', 'metadata', 'json'] as const).map(value => <button key={value} className={`text-xs ${tab === value ? 'text-emerald-700 underline' : 'text-slate-500'}`} aria-pressed={tab === value} onClick={() => setTab(value)}>{{overview: '概览', input: '输入', output: '输出', metadata: '元数据', json: '原始 JSON'}[value]}</button>)}</nav>
      <div className="flex items-center gap-2 text-xs"><button disabled={!detail} onClick={() => void copy()}>复制{tab === 'json' || tab === 'overview' ? '任务 JSON' : '当前内容'}</button><span role="status">{copyMessage}</span></div>
      {detailError && <p role="alert" className="text-red-600">{detailError}</p>}
      {!detail && !detailError ? <p role="status">加载任务详情…</p> : detail && (tab === 'overview' ? <div className="space-y-2 text-xs text-slate-600"><p>状态：{active(detail.status) ? '运行中' : failed(detail.status) ? '失败 / 已停止' : '已完成'} · 类型：{detail.kind} · 尝试 #{detail.attempt}</p><p>开始：{formatBeijingTime(detail.started_at)} · 结束：{detail.finished_at ? formatBeijingTime(detail.finished_at) : '进行中'}</p><p>耗时：{time(detail.duration_ms)} · 起点偏移：+{time(Date.parse(detail.started_at) - start)}</p>{detail.error_message && <p role="alert" className="whitespace-pre-wrap rounded bg-red-50 p-2 text-red-700">{detail.error_code}：{detail.error_message}</p>}</div> : <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(detailValue, null, 2)}</pre>)}
    </section>}
  </section>;
}
