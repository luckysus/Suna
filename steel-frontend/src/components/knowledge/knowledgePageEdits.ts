import {flushSync} from 'react-dom';

export type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
export type FieldState = {element: Control; resolve: () => Control; value: string; start: number | null; end: number | null};
export type PageEdit = {field_ref: string; mode: 'fill' | 'append' | 'replace_selection' | 'replace' | 'insert_before' | 'insert_after'; value: string; anchor?: string | null};
export type Change = {field: FieldState; before: string; after: string};
export const valueOf = (element: Control) => element instanceof HTMLInputElement && element.type === 'checkbox' ? String(element.checked) : element.value;

function validate(element: Control, value: string) {
  if (!element.isConnected || element.disabled || ('readOnly' in element && element.readOnly)) throw new Error('字段已离开页面或不可编辑');
  if (element instanceof HTMLInputElement && element.type === 'checkbox' && !['true','false'].includes(value)) throw new Error('勾选字段仅接受true或false');
  if (element instanceof HTMLSelectElement && !Array.from(element.options).some(option => option.value === value && !option.disabled)) throw new Error('选项不存在或不可用');
  if ('maxLength' in element && element.maxLength >= 0 && value.length > element.maxLength) throw new Error('填写内容超过字段长度限制');
  if (element instanceof HTMLInputElement && element.type === 'number' && (!Number.isFinite(Number(value)) || (element.min && Number(value) < Number(element.min)) || (element.max && Number(value) > Number(element.max)))) throw new Error('数值超出字段范围');
}

function write(element: Control, value: string) {
  const checkbox = element instanceof HTMLInputElement && element.type === 'checkbox';
  const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLSelectElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, checkbox ? 'checked' : 'value')!.set!.call(element, checkbox ? value === 'true' : value);
  element.dispatchEvent(new Event('input', {bubbles: true}));
  element.dispatchEvent(new Event('change', {bubbles: true}));
}

export function commitChanges(changes: Change[], undo = false) {
  for (const change of changes) {
    const element = change.field.resolve();
    if (valueOf(element) !== (undo ? change.after : change.before)) throw new Error('字段已修改，已保留当前草稿');
    validate(element, undo ? change.before : change.after);
  }
  try {
    for (const change of changes) flushSync(() => write(change.field.resolve(), undo ? change.before : change.after));
    if (changes.some(change => !change.field.resolve().isConnected || valueOf(change.field.resolve()) !== (undo ? change.before : change.after))) throw new Error('页面未接受整批修改');
  } catch (reason) {
    for (const change of [...changes].reverse()) flushSync(() => write(change.field.resolve(), undo ? change.after : change.before));
    throw reason;
  }
}

export function planEdits(fields: Map<string, FieldState>, edits: PageEdit[]): Change[] {
  if (!Array.isArray(edits) || !edits.length || edits.length > 20 || new Set(edits.map(edit => edit.field_ref)).size !== edits.length) throw new Error('修改字段列表为空、重复或超过上限');
  return edits.map(edit => {
    const field = fields.get(edit.field_ref);
    if (!field) throw new Error('字段不存在，请重新读取页面');
    const current = field.value;
    let value = edit.value;
    if (edit.mode === 'append') value = current + value;
    else if (edit.mode === 'replace_selection') {
      if (field.start === null || field.end === null || field.start === field.end) throw new Error('该字段没有可替换选区');
      value = current.slice(0, field.start) + value + current.slice(field.end);
    } else if (['replace','insert_before','insert_after'].includes(edit.mode)) {
      const anchor = edit.anchor;
      const index = anchor ? current.indexOf(anchor) : -1;
      if (!anchor || index < 0 || index !== current.lastIndexOf(anchor)) throw new Error('原文未命中或命中多处，请使用唯一原文定位');
      const start = edit.mode === 'insert_after' ? index + anchor.length : index;
      const end = edit.mode === 'replace' ? index + anchor.length : start;
      value = current.slice(0, start) + value + current.slice(end);
    } else if (edit.mode !== 'fill') throw new Error('不支持的文本操作');
    return {field, before: current, after: value};
  });
}
