import type {KeyboardEvent, RefObject} from 'react';
import {flushSync} from 'react-dom';
import AppSelect from '../ui/AppSelect';
import {buttonClass} from './KnowledgeSettingsForm';

export type EditorView = 'split' | 'edit' | 'preview';
export function updateMarkdownInput(input: HTMLTextAreaElement, onChange: (value: string) => void, result: {text: string; start: number; end: number}) {
  flushSync(() => onChange(result.text));
  input.focus();input.setSelectionRange(result.start, result.end);
}
export function editMarkdown(text: string, start: number, end: number, before: string, after = '') {
  if (after && text.slice(Math.max(0, start - before.length), start) === before && text.slice(end, end + after.length) === after) {
    return {text: text.slice(0, start - before.length) + text.slice(start, end) + text.slice(end + after.length), start: start - before.length, end: end - before.length};
  }
  const selection = text.slice(start, end) || '文字';
  return {text: text.slice(0, start) + before + selection + after + text.slice(end), start: start + before.length, end: start + before.length + selection.length};
}
export function editMarkdownLines(text: string, start: number, end: number, action: string) {
  const from = start ? text.lastIndexOf('\n', start - 1) + 1 : 0;
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end;
  const next = text.indexOf('\n', last);
  const to = next < 0 ? text.length : next;
  const lines = text.slice(from, to).split('\n');
  const prefix = (index: number) => action === 'ordered' ? `${index + 1}. ` : ({list: '- ', task: '- [ ] ', quote: '> ', h1: '# ', h2: '## ', h3: '### '}[action] || '');
  const allApplied = lines.every((line, index) => line.trimStart().startsWith(prefix(index)));
  let startDelta = 0, endDelta = 0;
  const transformed = lines.map((line, index) => {
    let changed: string;
    if (action === 'indent') changed = '  ' + line;
    else if (action === 'outdent') changed = line.replace(/^(?:\t| {1,2})/, '');
    else {
      const indent = line.match(/^\s*/)?.[0] || '';
      const body = line.slice(indent.length).replace(/^(?:#{1,6} |[-*+] (?:\[[ xX]\] )?|\d+\. |> )/, '');
      changed = indent + (allApplied ? '' : prefix(index)) + body;
    }
    const delta = changed.length - line.length;
    if (index === 0) startDelta = delta;
    endDelta += delta;
    return changed;
  }).join('\n');
  return {text: text.slice(0, from) + transformed + text.slice(to), start: Math.max(from, start + startDelta), end: Math.max(from, end + endDelta)};
}
export function markdownKey(event: KeyboardEvent<HTMLTextAreaElement>, update: (value: string, start: number, end: number) => void) {
  if (event.nativeEvent.isComposing) return;
  const area = event.currentTarget, {value, selectionStart: start, selectionEnd: end} = area;
  const wrap = (before: string, after: string) => {const result = editMarkdown(value, start, end, before, after);update(result.text, result.start, result.end);};
  if ((event.ctrlKey || event.metaKey) && ['b', 'i', 'k'].includes(event.key.toLowerCase())) {
    event.preventDefault();
    const key = event.key.toLowerCase();wrap(key === 'b' ? '**' : key === 'i' ? '*' : '[', key === 'b' ? '**' : key === 'i' ? '*' : '](https://)');
  } else if (event.key === 'Tab') {
    const from = start ? value.lastIndexOf('\n', start - 1) + 1 : 0, next = value.indexOf('\n', start);
    const line = value.slice(from, next < 0 ? value.length : next);
    if (value.slice(start, end).includes('\n') || /^\s*(?:[-*+] |\d+\. )/.test(line)) {
      event.preventDefault();
      const result = editMarkdownLines(value, start, end, event.shiftKey ? 'outdent' : 'indent');update(result.text, result.start, result.end);
    }
  } else if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && start === end) {
    const line = value.slice(0, start).split('\n').slice(-1)[0] || '';
    const match = /^(\s*)([-*+] |(\d+)\. )(\[[ xX]\] )?(.*)$/.exec(line);
    if (match) {
      event.preventDefault();
      const prefix = match[1] + (match[3] ? `${Number(match[3]) + 1}. ` : match[2]) + (match[4] ? '[ ] ' : '');
      const insert = match[5] ? '\n' + prefix : '\n';
      const from = match[5] ? start : start - line.length;
      update(value.slice(0, from) + insert + value.slice(end), from + insert.length, from + insert.length);
    }
  }
}

export default function KnowledgeEditorToolbar({area, content, onChange, view, onView, onWrite, disabled = false}: {
  area: RefObject<HTMLTextAreaElement>; content: string; onChange: (value: string) => void;
  view: EditorView; onView: (value: EditorView) => void; onWrite: (action: string) => void;
  disabled?: boolean;
}) {
  const insert = (before: string, after = '') => {
    const input = area.current;if (!input) return;
    const result = editMarkdown(content, input.selectionStart, input.selectionEnd, before, after);
    updateMarkdownInput(input, onChange, result);
  };
  const lines = (action: string) => {
    const input = area.current;if (!input) return;
    const result = editMarkdownLines(content, input.selectionStart, input.selectionEnd, action);
    updateMarkdownInput(input, onChange, result);
  };
  return <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="正文编辑工具">
    <AppSelect className="min-w-0" triggerClassName={`${buttonClass} text-xs`} aria-label="标题级别" value="" placeholder="标题…" disabled={disabled || view === 'preview'} onChange={lines} options={[1, 2, 3].map(level => ({ value: `h${level}`, label: `H${level}` }))} />
    {[
      ['粗体', '**', '**'], ['斜体', '*', '*'], ['删除线', '~~', '~~'], ['行内代码', '`', '`'], ['链接', '[', '](https://)'],
      ['图片', '![', '](https://)'], ['代码', '\n```python\n', '\n```\n'], ['公式', '\n$$\n', '\n$$\n'],
      ['分隔线', '\n---\n', ''], ['表格', '\n| 列一 | 列二 |\n| --- | --- |\n| ', ' | 内容 |\n'],
    ].map(([label, before, after]) => <button key={label} type="button" className={`${buttonClass} text-xs`} disabled={disabled || view === 'preview'} title={label === '粗体' ? 'Ctrl+B' : label === '斜体' ? 'Ctrl+I' : label === '链接' ? 'Ctrl+K' : label} onClick={() => insert(before, after)}>{label}</button>)}
    {([['列表', 'list'], ['有序列表', 'ordered'], ['任务列表', 'task'], ['引用', 'quote'], ['缩进', 'indent'], ['反缩进', 'outdent']] as const).map(([label, action]) => <button key={action} type="button" className={`${buttonClass} text-xs`} disabled={disabled || view === 'preview'} onClick={() => lines(action)}>{label}</button>)}
    <AppSelect className="min-w-0" triggerClassName={`${buttonClass} text-xs`} aria-label="编辑视图" value={view} onChange={v => onView(v as EditorView)} options={[{ value: "split", label: "编辑与预览" }, { value: "edit", label: "仅编辑" }, { value: "preview", label: "仅预览" }]} />
    <AppSelect className="min-w-0" triggerClassName={`${buttonClass} text-xs`} aria-label="写作助手" placeholder="写作助手…" disabled={disabled} value="" onChange={v => { if (v) onWrite(v); }} options={['续写', '生成提纲', '润色', '总结'].map(label => ({ value: label, label }))} />
    <span className="ml-auto text-xs text-slate-500" aria-live="polite">{content.length.toLocaleString()} 字符 · {content.trim() ? content.trim().split(/\s+/u).length : 0} 词 · {content.split('\n').length} 行</span>
    <details className="w-full text-xs text-slate-500"><summary>快捷键</summary>Ctrl / ⌘ + B 粗体、I 斜体、K 链接、S 保存草稿、Enter 发布；列表或多行选区内 Tab 缩进、Shift+Tab 反缩进；普通段落 Tab 切换焦点；Enter 续写列表，空列表 Enter 退出；撤销／重做使用系统快捷键。</details>
  </div>;
}
