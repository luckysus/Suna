import {useEffect, useRef, useState} from 'react';
import {fetchJson} from '../../services/api';
import {createClientRequestId} from '../../services/requestId';
import type {AgentPageContext} from '../../agent/types';
import {readKnowledgeLocation, writeKnowledgeLocation} from './useKnowledgeLocation';
import {commitChanges, planEdits, valueOf, type Control, type FieldState, type PageEdit, type Change} from './knowledgePageEdits';

type Field = {ref: string; label: string; kind: 'text' | 'textarea' | 'select' | 'number' | 'checkbox'; value: string; editable: boolean; options: string[]; total_chars: number; total_lines: number; offset: number; has_more: boolean};
type Snapshot = {id: string; text: string; selected_text: string; fields: Field[]};
type ReadRange = {field_ref?: string; offset?: number; limit?: number; start_line?: number; line_count?: number};
type Command = {id: string; snapshot_id: string; command: {name: string; payload: ReadRange & {snapshot_id?: string; edits?: PageEdit[]; action?: string; knowledge_base_id?: string; document_id?: string | null; wiki_page_id?: string | null; tab?: string | null}}};
const secret = /password|secret|token|api.?key|密钥|密码|令牌/i;

export default function useKnowledgePageBridge(context: AgentPageContext) {
  const anchor = useRef<HTMLElement | null>(null);
  const contextRef = useRef(context);contextRef.current = context;
  const [browserIdValue] = useState(createClientRequestId);
  const browserId = useRef(browserIdValue);
  const root = useRef<Element | null>(null);
  const generation = useRef(browserIdValue);
  useEffect(() => {generation.current = createClientRequestId();root.current = null;fields.current.clear();clearSelection();history.current = [];setChangeCount(0);}, [context.knowledge_base_id, context.document_id, context.wiki_page_id]);
  const fields = useRef(new Map<string, FieldState>());
  const history = useRef<Change[][]>([]);
  const [changeCount, setChangeCount] = useState(0), [editError, setEditError] = useState('');
  const refs = useRef(new WeakMap<Element, string>()), counter = useRef(0), selection = useRef('');
  const selectedSource = useRef<{element: Element; value: string; start: number | null; end: number | null; range?: Range} | null>(null);
  const [selectedText, setSelectedText] = useState('');
  const [selectionRect, setSelectionRect] = useState<{left: number; top: number} | null>(null);
  const [selectionHost, setSelectionHost] = useState<HTMLElement | null>(null);
  const clearSelection = () => {selection.current = '';selectedSource.current = null;setSelectedText('');setSelectionRect(null);setSelectionHost(null);};
  const pageRoot = () => (anchor.current?.isConnected ? anchor.current.closest('dialog') || anchor.current.closest('[data-agent-page-root]') : null) || document.querySelector('[data-agent-page-root]');
  const validSelection = () => {
    const source = selectedSource.current;
    if (source && (!source.element.isConnected || !pageRoot()?.contains(source.element) || (source.range ? source.range.toString().slice(0, 8000) !== selection.current : valueOf(source.element as Control) !== source.value))) clearSelection();
  };
  useEffect(() => {
    const remember = () => {
      validSelection();
      const container = pageRoot(), element = document.activeElement;
      if (!container) return;
      let text = '', rect: DOMRect | undefined;
      if ((element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) && container.contains(element) && !element.closest('[data-page-assistant],[data-page-assistant-secret]')) {
        const label = `${element.type} ${element.name} ${element.id} ${element.getAttribute('aria-label')} ${element.labels?.[0]?.textContent}`;
        if (secret.test(label) || ['hidden', 'file', 'password'].includes(element.type)) return;
        const {selectionStart: start, selectionEnd: end} = element;
        if (start === null || end === null || start === end) return;
        text = element.value.slice(start, end).slice(0, 8000);rect = element.getBoundingClientRect();
        selectedSource.current = {element, value: element.value, start, end: Math.min(end, start + 8000)};
      } else {
        const selected = window.getSelection();
        if (!selected?.rangeCount || selected.isCollapsed || !selected.anchorNode || !selected.focusNode || !container.contains(selected.anchorNode) || !container.contains(selected.focusNode)) return;
        const range = selected.getRangeAt(0).cloneRange();
        const source = range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
        if (!source || source.closest('[data-page-assistant],[data-page-assistant-secret],script,style,input,textarea,select')) return;
        text = selected.toString().slice(0, 8000);rect = range.getBoundingClientRect();
        selectedSource.current = {element: source, value: text, start: null, end: null, range};
      }
      if (!text.trim()) return;
      selection.current = text;setSelectedText(text);
      setSelectionHost(selectedSource.current?.element.closest('dialog') || document.body);
      if (rect) setSelectionRect({left: Math.max(8, Math.min(rect.left, window.innerWidth - 340)), top: Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - 48))});
    };
    const hide = () => setSelectionRect(null);
    document.addEventListener('selectionchange', remember);document.addEventListener('select', remember, true);
    // Read edits after React commits the controlled value, preserving the user's draft.
    document.addEventListener('pointerup', remember);document.addEventListener('keyup', remember);document.addEventListener('input', remember);
    window.addEventListener('scroll', hide, true);
    return () => {document.removeEventListener('selectionchange', remember);document.removeEventListener('select', remember, true);document.removeEventListener('pointerup', remember);document.removeEventListener('keyup', remember);document.removeEventListener('input', remember);window.removeEventListener('scroll', hide, true);};
  }, [context.knowledge_base_id, context.document_id, context.wiki_page_id]);
  const snapshot = (range: ReadRange = {}): Snapshot => {
    const values: Field[] = [];
    let budget = 50000;
    root.current = pageRoot();
    fields.current.clear();
    generation.current = createClientRequestId();
    validSelection();
    root.current?.querySelectorAll<Control>('input,textarea,select').forEach(element => {
      if (values.length >= 120 || element.closest('[data-page-assistant],[data-page-assistant-secret]') || !element.getClientRects().length) return;
      const label = element.getAttribute('aria-label') || element.labels?.[0]?.textContent || element.getAttribute('placeholder') || element.name || '未命名字段';
      const type = element instanceof HTMLInputElement ? element.type : '';
      if (secret.test(`${label} ${element.name} ${element.id}`) || ['hidden', 'file', 'password', 'button', 'submit', 'radio'].includes(type)) return;
      let ref = refs.current.get(element);
      if (!ref) {ref = `field-${++counter.current}`; refs.current.set(element, ref);}
      if (counter.current > 9999) return;
      const value = valueOf(element);
      const kind = element instanceof HTMLSelectElement ? 'select' : element instanceof HTMLTextAreaElement ? 'textarea' : type === 'number' ? 'number' : type === 'checkbox' ? 'checkbox' : 'text';
      const editable = !element.disabled && !('readOnly' in element && element.readOnly);
      const resolve = () => {
        if (element.isConnected) return element;
        const candidates = Array.from(root.current?.querySelectorAll<Control>('input,textarea,select') || []).filter(candidate =>
          candidate.tagName === element.tagName && candidate.name === element.name && candidate.id === element.id &&
          (candidate.getAttribute('aria-label') || candidate.labels?.[0]?.textContent || candidate.getAttribute('placeholder') || candidate.name || '未命名字段') === label);
        return candidates.length === 1 ? candidates[0] : element;
      };
      const remembered = selectedSource.current?.element === element ? selectedSource.current : null;
      fields.current.set(ref, {element, resolve, value, start: remembered?.start ?? ('selectionStart' in element ? element.selectionStart : null), end: remembered?.end ?? ('selectionEnd' in element ? element.selectionEnd : null)});
      if (range.field_ref && ref !== range.field_ref) return;
      const lines = value.split('\n');
      const lineOffset = range.field_ref ? lines.slice(0, (range.start_line || 1) - 1).reduce((sum, line) => sum + line.length + 1, 0) : 0;
      const offset = Math.min(value.length, lineOffset + (range.offset || 0));
      const byLines = range.start_line != null || range.line_count != null;
      const lineEnd = byLines ? lines.slice(0, (range.start_line || 1) - 1 + (range.line_count || 100)).reduce((sum, line) => sum + line.length + 1, 0) : value.length;
      const excerpt = value.slice(offset, Math.min(lineEnd, offset + Math.min(20000, range.limit || 10000), offset + budget));
      budget -= excerpt.length;
      values.push({ref, label: label.trim().slice(0, 200), kind, value: excerpt, editable, total_chars: value.length, total_lines: lines.length, offset, has_more: offset + excerpt.length < value.length, options: element instanceof HTMLSelectElement ? Array.from(element.options).filter(option => option.value.length <= 1000).slice(0, 300).map(option => option.value) : []});
    });
    const clone = root.current?.cloneNode(true) as Element | undefined;
    clone?.querySelectorAll('[data-page-assistant],[data-page-assistant-secret],script,style,input,textarea,select').forEach(element => element.remove());
    if (range.field_ref && !values.length) throw new Error('字段不存在，请重新读取页面');
    return {id: generation.current, text: (clone?.textContent || '').slice(0, 20000), selected_text: selection.current, fields: values};
  };
  const capture = () => pageRoot() ? ({...contextRef.current, browser_id: browserId.current, snapshot: snapshot()}) : {...contextRef.current};
  const apply = (command: Command) => {
    if (!pageRoot()) throw new Error('原页面已关闭，请返回知识库后重新操作');
    const {name, payload} = command.command;
    if (name === 'page_read') return {success: true, snapshot: snapshot(payload)};
    if (command.snapshot_id !== generation.current) throw new Error('页面快照已变化，请重新读取页面');
    if (payload.snapshot_id !== command.snapshot_id) throw new Error('操作与页面快照不一致');
    if (name === 'page_action') {
      const location = {...readKnowledgeLocation(), open: true, kbId: payload.knowledge_base_id || contextRef.current.knowledge_base_id, graph: null};
      if (payload.action === 'select_tab' && payload.tab && !payload.document_id && !payload.wiki_page_id) {
        writeKnowledgeLocation({...location, tab: payload.tab, documentId: null, pageId: null});
      } else if (payload.action === 'open_page' && !payload.tab && Boolean(payload.document_id) !== Boolean(payload.wiki_page_id)) {
        writeKnowledgeLocation({...location, tab: payload.document_id ? 'content' : 'wiki',
          documentId: payload.document_id || null, pageId: payload.wiki_page_id || null});
      } else {
        throw new Error('页面操作缺少有效目标');
      }
      return {success: true};
    }
    if (name !== 'page_fill') throw new Error('不支持的页面操作');
    const changes = planEdits(fields.current, payload.edits || []);
    commitChanges(changes);
    history.current = [...history.current.slice(-9), changes];
    setChangeCount(changes.length);setEditError('');
    const element = changes[0].field.resolve();
    element.scrollIntoView({behavior: 'smooth', block: 'center'});element.focus({preventScroll: true});
    return {success: true, snapshot: snapshot()};
  };
  const connect = (session: string) => {
    let active = true, timer: ReturnType<typeof setTimeout>;
    const boundRoot = pageRoot();
    const binding = JSON.stringify([contextRef.current.knowledge_base_id, contextRef.current.document_id, contextRef.current.wiki_page_id]);
    const seen = new Set<string>();
    const query = `session_id=${encodeURIComponent(session)}&browser_id=${browserId.current}`;
    const poll = async () => {
      try {
        const result = await fetchJson<{commands: Command[]}>(`/api/agent/page-actions?${query}`);
        for (const command of result.commands) {
          if (!active || seen.has(command.id)) continue;
          seen.add(command.id);
          let response: {success: boolean; error?: string; snapshot?: Snapshot};
          try {
            if (!boundRoot?.isConnected || pageRoot() !== boundRoot) throw new Error('原页面已关闭或切换，请在当前页面重新发起操作');
            if (binding !== JSON.stringify([contextRef.current.knowledge_base_id, contextRef.current.document_id, contextRef.current.wiki_page_id])) throw new Error('页面已切换，请在当前页面重新发起操作');
            response = apply(command);
          } catch (reason) {response = {success: false, error: reason instanceof Error ? reason.message : String(reason)};}
          await fetchJson(`/api/agent/page-actions/${command.id}/result?${query}`, {method: 'POST', body: JSON.stringify(response)});
        }
      } catch { /* A disconnected page is reported as a timeout to the tool. */ }
      if (active) timer = setTimeout(poll, 600);
    };
    void poll();
    return () => {active = false;clearTimeout(timer);};
  };
  const undo = () => {
    const changes = history.current[history.current.length - 1];
    if (!changes) return;
    try {
      commitChanges(changes, true);history.current.pop();snapshot();
      setChangeCount(history.current[history.current.length - 1]?.length || 0);setEditError('');
    } catch (reason) {setEditError(reason instanceof Error ? reason.message : String(reason));}
  };
  return {anchor, capture, connect, changeCount, editError, undo, selectedText, selectionRect, selectionHost, hideSelectionBubble: () => setSelectionRect(null), clearSelection};
}
