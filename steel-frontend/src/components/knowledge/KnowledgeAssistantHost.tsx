import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Send, Square} from 'lucide-react';
import {API_BASE, fetchJson} from '../../services/api';
import {deleteAgentConversationRemote, normalizeAgentConversation, saveAgentConversationRemote} from '../../services/agentConversations';
import {useAgentStream} from '../../agent/useAgentStream';
import {buildAgentProgress} from '../../agent/AgentProgressBar';
import type {AgentMessage, AgentPageContext, AgentPendingConfirmation, AgentResponse} from '../../agent/types';
import AgentAnswerRenderer from '../agent/AgentAnswerRenderer';
import KnowledgeDialog from './KnowledgeDialog';
import {buttonClass, inputClass, primaryClass} from './KnowledgeSettingsForm';
import AppSelect from '../ui/AppSelect';
import useKnowledgePageBridge from './useKnowledgePageBridge';
import {createClientRequestId} from '../../services/requestId';
import {useAuth} from '../../context/AuthContext';
import {knowledgeRequest, kbPath, type KnowledgeBase} from '../../services/knowledgeWorkspace';
import {X} from 'lucide-react';
import useKnowledgeInteraction from './useKnowledgeInteraction';

type Launch = {context: AgentPageContext; title: string; anchor?: HTMLElement; prompt?: string; modal?: boolean};
type ConversationSummary = {session_id: string; title: string; updated_at: string; summary?: string};
export default function KnowledgeAssistantHost({context, title}: {context?: AgentPageContext; title: string}) {
  const {authUser} = useAuth();
  return <PageAssistant key={authUser?.username || 'local'} current={context} currentTitle={title} owner={authUser?.username || 'local'}/>;
}

function PageAssistant({current, currentTitle, owner}: {current?: AgentPageContext; currentTitle: string; owner: string}) {
  const [active, setActive] = useState<Launch | null>(null);
  const context = active?.context || current || {knowledge_base_id: ''};
  const title = active?.title || currentTitle;
  const bridge = useKnowledgePageBridge(context);
  const [open, setOpen] = useState(false), [query, setQuery] = useState(''), [messages, setMessages] = useState<AgentMessage[]>([]);
  const [session, setSession] = useState<string>(createClientRequestId), [response, setResponse] = useState<AgentResponse | null>(null);
  const activeSession = useRef(session);activeSession.current = session;
  const [error, setError] = useState(''), [loading, setLoading] = useState(false), [progress, setProgress] = useState(() => buildAgentProgress('analysis', '', 'direct'));
  const [sending, setSending] = useState(false);
  const [history, setHistory] = useState<ConversationSummary[]>([]), [ready, setReady] = useState(false);
  const [historyOffset, setHistoryOffset] = useState(0), [hasMore, setHasMore] = useState(false), [historyBusy, setHistoryBusy] = useState(false);
  const interactions = useKnowledgeInteraction();
  const [historyRetry, setHistoryRetry] = useState(0);
  const [wide, setWide] = useState(() => window.innerWidth >= 768);
  const preferenceKey = `knowledge.assistant.preferences:${owner}`;
  const [preferences] = useState(() => {try {return JSON.parse(localStorage.getItem(preferenceKey) || '{}') || {};} catch {return {};}});
  const [pageAccess, setPageAccess] = useState(preferences.pageAccess !== false), [model, setModel] = useState(typeof preferences.model === 'string' ? preferences.model : '');
  const [mode, setMode] = useState<'read_only' | 'confirm' | 'auto_write'>(['read_only', 'auto_write'].includes(preferences.mode) ? preferences.mode : 'confirm');
  const [dockWidth, setDockWidth] = useState(Math.max(320, Math.min(900, Number(preferences.dockWidth) || 420)));
  const dockLimit = () => Math.max(320, Math.min(900, window.innerWidth - 320));
  const resizeDock = (width: number) => setDockWidth(Math.max(320, Math.min(dockLimit(), width)));
  const dragCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => dragCleanup.current?.(), []);
  useEffect(() => {try {localStorage.setItem(preferenceKey, JSON.stringify({pageAccess, model, mode, dockWidth}));} catch {/* optional preference */}}, [preferenceKey, pageAccess, model, mode, dockWidth]);
  const [layout, setLayout] = useState<'dock' | 'floating'>(() => {try {return localStorage.getItem('knowledge.assistant.layout') === 'dock' ? 'dock' : 'floating';} catch {return 'floating';}});
  const [models, setModels] = useState<{id: string; name: string; kind: string}[]>([]);
  const [ceiling, setCeiling] = useState('auto_write');
  const storageKey = `knowledge.assistant.session:${owner}`;
  const savedState = useRef<{session: string; messages: AgentMessage[]; response: AgentResponse | null} | null>(null);
  const choose = async (id?: string) => {
    if (sending || stream.isStreaming) return;
    setHistoryBusy(true);
    try {
      const conversation = id ? normalizeAgentConversation(await fetchJson(`/api/agent/conversations/${encodeURIComponent(id)}`)) : null;
      if (id && !conversation) throw new Error('会话内容无效，请重试');
      if (conversation) savedState.current = {session: conversation.sessionId, messages: conversation.messages, response: conversation.response};
      setSession(conversation?.sessionId || createClientRequestId());setMessages(conversation?.messages || []);setResponse(conversation?.response || null);setError('');
    } catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));}
    finally {setHistoryBusy(false);}
  };
  const loadHistory = async (offset = 0) => {
    const result = await fetchJson<{items: ConversationSummary[]; has_more: boolean; next_offset: number}>(`/api/agent/conversations/knowledge-summaries?limit=30&offset=${offset}`);
    setHistory(previous => offset ? [...previous, ...result.items.filter(row => !previous.some(item => item.session_id === row.session_id))] : result.items);
    setHasMore(result.has_more);setHistoryOffset(result.next_offset);return result.items;
  };
  useEffect(() => {
    if (!open || ready) return;
    let active = true;
    loadHistory().then(async values => {
      if (!active) return;
      let saved = '';try {saved = localStorage.getItem(storageKey) || '';} catch { /* optional preference */ }
      if (saved) {
        const result = await fetch(`${API_BASE}/api/agent/conversations/${encodeURIComponent(saved)}`, {credentials: 'include'});
        if (!result.ok && result.status !== 404) throw new Error(await result.text());
        const selected = result.ok ? normalizeAgentConversation(await result.json()) : null;
        if (!active) return;
        if (selected?.messages.some(message => message.context?.pageContext?.knowledge_base_id)) {
          savedState.current = {session: selected.sessionId, messages: selected.messages, response: selected.response};
          setSession(selected.sessionId);setMessages(selected.messages);setResponse(selected.response);
          if (!values.some(item => item.session_id === saved)) setHistory(previous => [{session_id: selected.sessionId, title: selected.title, updated_at: selected.updatedAt}, ...previous]);
        }
      }
      setReady(true);setError('');
    }).catch(reason => {if (active) setError(`历史读取失败：${reason.message}`);});
    return () => {active = false;};
  }, [open, ready, storageKey, historyRetry]);
  useEffect(() => {if (ready) {try {localStorage.setItem(storageKey, session);} catch { /* optional preference */ }}}, [session, ready, storageKey]);
  useLayoutEffect(() => {
    const launch = (event: Event) => {
      const value = (event as CustomEvent<Launch>).detail;
      setActive(value);setOpen(true);if (value.prompt) setQuery(value.prompt);
      if (value.anchor) bridge.anchor.current = value.anchor;
    };
    const changed = (event: Event) => {const value = (event as CustomEvent<Launch>).detail;setActive(value);if (value.anchor) bridge.anchor.current = value.anchor;};
    window.addEventListener('knowledge-assistant:open', launch);window.addEventListener('knowledge-assistant:write', launch);
    window.addEventListener('knowledge-assistant:context', changed);
    window.dispatchEvent(new Event('knowledge-assistant:ready'));
    return () => {window.removeEventListener('knowledge-assistant:open', launch);window.removeEventListener('knowledge-assistant:write', launch);window.removeEventListener('knowledge-assistant:context', changed);};
  }, []);
  useEffect(() => {if (current) setActive({context: current, title: currentTitle});}, [current?.knowledge_base_id, current?.document_id, current?.wiki_page_id, currentTitle]);
  useEffect(() => {
    const element = active?.anchor;
    if (!element) return;
    const check = () => {if (!element.isConnected) {bridge.anchor.current = null;bridge.clearSelection();setActive(previous => previous?.anchor === element ? {...previous, anchor: undefined, modal: false} : previous);window.dispatchEvent(new Event('knowledge-assistant:ready'));}};
    const observer = new MutationObserver(check);observer.observe(document.body, {childList: true, subtree: true});check();
    return () => observer.disconnect();
  }, [active?.anchor]);
  useEffect(() => {const resize = () => {setWide(window.innerWidth >= 768);setDockWidth(value => Math.min(value, dockLimit()));};resize();window.addEventListener('resize', resize);return () => window.removeEventListener('resize', resize);}, []);
  useEffect(() => {
    if (!open || !context.knowledge_base_id) return;
    let active = true;
    knowledgeRequest<{models: {id: string; name: string; kind: string}[]}>('/model-profiles').then(value => {if (active) setModels(value.models.filter(item => item.kind === 'chat'));}).catch(reason => {if (active) setError(reason.message);});
    knowledgeRequest<{knowledge_base: KnowledgeBase}>(kbPath(context.knowledge_base_id)).then(value => {if (active) {const ceiling = value.knowledge_base.assistant_max_mode || 'auto_write';setCeiling(ceiling);setMode(previous => ceiling === 'read_only' ? 'read_only' : ceiling === 'confirm' && previous === 'auto_write' ? 'confirm' : previous);}}).catch(reason => {if (active) setError(reason.message);});
    return () => {active = false;};
  }, [open, context.knowledge_base_id]);
  useEffect(() => {
    const docked = open && layout === 'dock' && wide && !active?.modal;
    document.documentElement.style.setProperty('--knowledge-assistant-dock-width', docked ? `${dockWidth}px` : '0px');
    return () => {document.documentElement.style.removeProperty('--knowledge-assistant-dock-width');};
  }, [layout, open, wide, active?.modal, dockWidth]);
  const bottom = useRef<HTMLDivElement>(null), abort = useRef<() => void>(() => {});
  const stream = useAgentStream({onProgressChange: setProgress, onResponseChange: setResponse, onMessagesChange: setMessages,
    onLoadingChange: setLoading, onSessionIdChange: setSession, onError: setError, onFinalResponse: () => {}});
  abort.current = () => {if (stream.isStreaming) void stream.cancelRun();};
  useEffect(() => () => abort.current(), []);
  useEffect(() => {if (open) bottom.current?.scrollIntoView({block: 'end'});}, [messages, open]);
  const save = async (values: AgentMessage[], currentResponse: AgentResponse | null = null) => {
    const conversationTitle = `随页 · ${title} · ${values.find(item => item.role === 'user')?.content || '随页助手'}`.slice(0, 120);
    const updatedAt = new Date().toISOString();
    await saveAgentConversationRemote({sessionId: session, title: conversationTitle, updatedAt, messages: values, response: currentResponse});
    if (activeSession.current === session) savedState.current = {session, messages: values, response: currentResponse};
    setHistory(previous => [{session_id: session, title: conversationTitle, updated_at: updatedAt}, ...previous.filter(item => item.session_id !== session)]);
  };
  useEffect(() => {
    const saved = savedState.current;
    if (ready && messages.length && !stream.isStreaming && !sending && !(saved?.session === session && saved.messages === messages && saved.response === response)) void save(messages, response).catch(reason => setError(reason.message));
  }, [messages, response, stream.isStreaming, sending, ready]);
  const send = async (confirmation?: {item: AgentPendingConfirmation; approved: boolean; allow_in_session?: boolean}) => {
    const text = confirmation ? `${confirmation.approved ? '确认执行' : '拒绝执行'}：${confirmation.item.title}` : query.trim();
    if (!text || sending || stream.isStreaming) return;
    setSending(true);setError('');
    const message: AgentMessage = {role: 'user', content: text, context: {knowledgeBases: [title], pageContext: context}};
    try {
      await save([...messages, message]);setQuery('');
      const stop = pageAccess ? bridge.connect(session) : () => {};
      try {
        if (confirmation) {
          const result = await fetchJson<AgentResponse | {status: 'cancelled'}>('/api/agent/confirm', {method: 'POST', body: JSON.stringify({session_id: session, action_id: confirmation.item.action_id, approved: confirmation.approved, allow_in_session: confirmation.allow_in_session || false, assistant: {page_access: pageAccess, model_id: model || null, mode}})});
          if ('answer' in result) {
            setResponse(result);
            setMessages(previous => [...previous, message, {role: 'assistant', content: result.answer || result.follow_up_questions.join("\n"),
              response: result, answerReveal: {text: ''}}]);
          }
          else setResponse(previous => previous ? {...previous, pending_confirmations: previous.pending_confirmations.filter(item => item.action_id !== confirmation.item.action_id)} : previous);
        } else await stream.sendStream(API_BASE, {session_id: session, message: text, context: {}, page_context: pageAccess ? bridge.capture() : context, assistant: {page_access: pageAccess, model_id: model || null, mode}}, messages, message);
      } finally {stop();}
    } catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));}
    finally {setSending(false);}
  };
  const contents = <div data-page-assistant className="flex min-h-0 flex-1 flex-col overflow-auto p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className={buttonClass} disabled={!ready || historyBusy || sending || stream.isStreaming} onClick={() => void choose()}>新会话</button>
        <AppSelect aria-label="助手历史会话" className="min-w-0 flex-1" triggerClassName="rounded-lg py-2.5 text-base" value={history.some(item => item.session_id === session) ? session : ''} disabled={historyBusy || sending || stream.isStreaming} onChange={value => void choose(value || undefined)} options={[{ value: '', label: '当前会话' }, ...history.map(item => ({ value: item.session_id, label: `${new Date(item.updated_at).toLocaleString()} · ${item.title}${item.summary ? ` · ${item.summary}` : ''}` }))]}/>
        {hasMore && <button type="button" className={buttonClass} disabled={historyBusy} onClick={async () => {setHistoryBusy(true);try {await loadHistory(historyOffset);} catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));} finally {setHistoryBusy(false);}}}>更早会话</button>}
        <button type="button" className={buttonClass} disabled={!messages.length || sending || stream.isStreaming || historyBusy} onClick={async () => {
          if (!await interactions.confirm('删除当前助手会话及历史记录？此操作不可撤销。')) return;
          setHistoryBusy(true);
          try {await deleteAgentConversationRemote(session);await choose();await loadHistory();}
          catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));} finally {setHistoryBusy(false);}
        }}>删除会话</button>
        <button type="button" className={buttonClass} onClick={() => {const value = layout === 'dock' ? 'floating' : 'dock';setLayout(value);try {localStorage.setItem('knowledge.assistant.layout', value);} catch { /* optional preference */ }}}>{layout === 'dock' ? '悬浮' : '停靠'}</button>
      </div>
      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        <label className="flex items-center gap-1"><input type="checkbox" checked={pageAccess} disabled={sending || stream.isStreaming} onChange={event => setPageAccess(event.target.checked)}/>允许访问页面</label>
        <AppSelect aria-label="助手当前模型" className="w-56 max-w-full" triggerClassName="h-10 rounded-lg px-3.5 text-base font-medium" value={model} disabled={sending || stream.isStreaming} onChange={setModel} options={[{ value: '', label: '当前知识库生成模型 / 个人默认' }, ...models.map(item => ({ value: item.id, label: item.name }))]}/>
        <AppSelect aria-label="助手操作模式" className="w-44" triggerClassName="h-10 rounded-lg px-3.5 text-base font-medium" value={mode} disabled={sending || stream.isStreaming} onChange={value => setMode(value as typeof mode)} options={[{ value: 'read_only', label: '只读' }, { value: 'confirm', label: '逐次确认', disabled: ceiling === 'read_only' }, { value: 'auto_write', label: '自动可恢复写入', disabled: ceiling !== 'auto_write' }]}/>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3"><p className="shrink-0 truncate rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800" title={title}>当前上下文：{title}</p>
        <div className="min-h-40 flex-1 space-y-4 overflow-auto" aria-label="随页助手对话">{messages.map((message, index) => <article key={index} className={message.role === 'user' ? 'ml-8 whitespace-pre-wrap rounded-lg bg-slate-100 p-3 text-sm' : 'min-w-0 text-sm'}>{message.role === 'user' ? <div>{message.content}</div> : <AgentAnswerRenderer message={message} streaming={stream.isStreaming && index === messages.length - 1}/>}<button type="button" className="mt-1 text-xs text-slate-500 underline" aria-label={`复制${message.role === 'user' ? '问题' : '回答'}`} onClick={() => void navigator.clipboard.writeText(message.content).then(() => setError('已复制')).catch(() => setError('复制失败，请检查剪贴板权限'))}>复制</button></article>)}
          {(loading || stream.activeTool) && <p role="status" className="text-xs text-slate-500">{stream.activeTool?.name || progress.statusText || '正在处理…'}</p>}
          {response?.pending_confirmations?.map(item => <div key={item.action_id} className="rounded border border-amber-200 bg-amber-50 p-3 text-sm"><p>{item.title}</p><div className="mt-2 flex gap-2"><button className={primaryClass} disabled={sending || stream.isStreaming || mode === 'read_only'} onClick={() => void send({item, approved: true})}>确认执行</button>{item.permission === "confirm" && <button className={buttonClass} disabled={sending || stream.isStreaming || mode === 'read_only'} onClick={() => void send({item, approved: true, allow_in_session: true})}>本会话允许此资源的同类操作</button>}<button className={buttonClass} disabled={sending || stream.isStreaming} onClick={() => void send({item, approved: false})}>拒绝</button></div></div>)}
          <div ref={bottom}/>
        </div>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {!ready && error && <button type="button" className={buttonClass} onClick={() => setHistoryRetry(value => value + 1)}>重试读取历史</button>}
        {!ready && error && <button type="button" className={buttonClass} onClick={() => {setReady(true);choose();}}>新建会话</button>}
        {bridge.changeCount > 0 && <div role="status" className="flex items-center gap-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800"><span>助手已修改 {bridge.changeCount} 个字段</span><button type="button" className="underline" onClick={bridge.undo}>撤销上次修改</button></div>}
        {bridge.editError && <p role="alert" className="text-sm text-red-600">{bridge.editError}</p>}
        {pageAccess && bridge.selectedText && <div className="flex items-center gap-2 rounded border border-emerald-200 p-2 text-xs" aria-label="已选页面文字"><span className="min-w-0 flex-1 truncate" title={bridge.selectedText}>选区：{bridge.selectedText}</span><button type="button" aria-label="移除选区上下文" onClick={bridge.clearSelection}><X size={14}/></button></div>}
        <button type="button" className="self-start text-xs text-slate-500 underline" disabled={sending || stream.isStreaming} onClick={() => void fetchJson(`/api/agent/page-actions/session-approvals?session_id=${encodeURIComponent(session)}`, {method: 'DELETE'}).then(() => setError('本会话的同类操作授权已撤销')).catch(reason => setError(reason.message))}>撤销本会话操作授权</button>
        <form className="flex shrink-0 items-end gap-2 border-t pt-3" onSubmit={event => {event.preventDefault();void send();}}><textarea aria-label="询问当前页面" className={`${inputClass} min-h-20 resize-y`} value={query} placeholder="围绕当前内容提问…" onChange={event => setQuery(event.target.value)} onKeyDown={event => {if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {event.preventDefault();void send();}}}/>{stream.isStreaming ? <button type="button" className={buttonClass} aria-label="停止助手回答" onClick={() => void stream.cancelRun()}><Square size={16}/></button> : <button type="submit" className={primaryClass} aria-label="发送给随页助手" disabled={!ready || sending || !query.trim()}><Send size={16}/></button>}</form>
      </div>
    </div>;
  const bubble = pageAccess && bridge.selectedText && bridge.selectionRect && <div data-page-assistant role="toolbar" aria-label="选区写作助手" className="fixed z-[100] flex gap-2 rounded-lg border bg-white p-2 text-xs shadow-lg" style={bridge.selectionRect} onMouseDown={event => event.preventDefault()}>{['询问', '润色', '改写', '翻译', '续写'].map(action => <button type="button" key={action} onClick={() => {
    if (bridge.selectionHost instanceof HTMLDialogElement) {bridge.anchor.current = bridge.selectionHost;setActive({context, title, anchor: bridge.selectionHost, modal: true});}
    bridge.hideSelectionBubble();setOpen(true);setQuery(action === '询问' ? '请解释选中内容' : `请${action}选中内容，将结果作为建议返回`);
  }}>{action}</button>)}<button type="button" aria-label="取消页面选区" onClick={bridge.clearSelection}>×</button></div>;
  const panel = !open ? null : layout === 'dock' && wide && !active?.modal ? <aside data-page-assistant aria-label="随页助手" style={{width: Math.min(dockWidth, dockLimit())}} className="relative flex h-full shrink-0 flex-col border-l bg-white">
    <div role="separator" tabIndex={0} aria-label="调整助手停靠宽度" aria-orientation="vertical" aria-valuemin={320} aria-valuemax={dockLimit()} aria-valuenow={dockWidth} className="absolute inset-y-0 left-0 z-30 w-2 cursor-col-resize touch-none focus:bg-emerald-200" onKeyDown={event => {if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {event.preventDefault();resizeDock(event.key === 'Home' ? 320 : event.key === 'End' ? dockLimit() : dockWidth + (event.key === 'ArrowLeft' ? 32 : -32));}}} onPointerDown={event => {event.preventDefault();dragCleanup.current?.();const start = event.clientX, width = dockWidth;const move = (event: PointerEvent) => resizeDock(width + start - event.clientX);const stop = () => {window.removeEventListener('pointermove', move);window.removeEventListener('pointerup', stop);window.removeEventListener('pointercancel', stop);};dragCleanup.current = stop;window.addEventListener('pointermove', move);window.addEventListener('pointerup', stop);window.addEventListener('pointercancel', stop);}}/>
    <header className="flex items-center justify-between border-b p-3"><h2>随页助手</h2><button type="button" aria-label="关闭随页助手" onClick={() => setOpen(false)}><X size={18}/></button></header>{contents}</aside> : <KnowledgeDialog title="随页助手" drawer floating modal={active?.modal} resizable widthKey={`knowledge.assistant.width:${owner}`} onClose={() => setOpen(false)}>{contents}</KnowledgeDialog>;
  return <>{bubble && createPortal(bubble, bridge.selectionHost?.isConnected ? bridge.selectionHost : document.body)}{panel}{interactions.dialog}</>;
}
