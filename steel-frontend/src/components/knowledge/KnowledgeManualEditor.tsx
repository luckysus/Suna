import { useEffect, useRef, useState } from "react";
import {
  kbPath,
  knowledgeRequest,
  type KnowledgeBase,
  type KnowledgeDocument,
} from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import KnowledgeManualHistory from "./KnowledgeManualHistory";
import KnowledgeParsedDocument from "./KnowledgeParsedDocument";
import { inputClass, primaryClass, buttonClass } from "./KnowledgeSettingsForm";
import useKnowledgeInteraction from './useKnowledgeInteraction';
import KnowledgeEditorToolbar, {markdownKey, updateMarkdownInput, type EditorView} from './KnowledgeEditorToolbar';

export default function KnowledgeManualEditor({
  kb,
  document,
  onClose,
  onSaved,
}: {
  kb: KnowledgeBase;
  document: KnowledgeDocument | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(document?.paper_name || "");
  const [content, setContent] = useState("");
  const [url, setUrl] = useState("");
  const [sourceUrl, setSourceUrl] = useState(document?.source_url || "");
  const [error, setError] = useState("");
  const [publish, setPublish] = useState(document?.status !== 'draft');
  const [loading, setLoading] = useState(!!document), [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const interactions = useKnowledgeInteraction();
  const area = useRef<HTMLTextAreaElement>(null);
  const submission = useRef<boolean | null>(null);
  const [view, setView] = useState<EditorView>(() => {try {const value = localStorage.getItem('knowledge.editor.view');return value === 'edit' || value === 'preview' ? value : 'split';} catch {return 'split';}});
  const [saved, setSaved] = useState(() => JSON.stringify([document?.paper_name || '', '', document?.source_url || '', document?.status !== 'draft']));
  const dirty = saved !== JSON.stringify([title, content, sourceUrl, publish]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => {event.preventDefault();event.returnValue = '';};
    window.addEventListener('beforeunload', guard);return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);
  useEffect(() => {
    if (!document) return;
    let active = true;
    knowledgeRequest<{ content: string }>(
      `${kbPath(kb.id)}/documents/${encodeURIComponent(document.id)}/preview`,
    )
      .then((data) => {
        if (active) {setContent(data.content);setSaved(JSON.stringify([document.paper_name, data.content, document.source_url || '', document.status !== 'draft']));}
      })
      .catch((e) => {
        if (active) {setError(e.message);setLoadFailed(true);}
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [kb.id, document?.id]);
  return (
    <KnowledgeDialog
      title={document ? "编辑文档" : "新建文档"}
      wide
      onClose={async () => {
        if (!busy && (!dirty || await interactions.confirm('文档有未保存的修改。确认放弃修改并关闭？取消可继续编辑。'))) onClose();
      }}
    >
      <form
        className="space-y-4"
        onFocusCapture={event => window.dispatchEvent(new CustomEvent('knowledge-assistant:context', {detail: {context: {knowledge_base_id: kb.id, ...(document ? {document_id: document.id} : {})}, title: title || kb.name, anchor: event.currentTarget, modal: true}}))}
        onKeyDown={event => {if (!event.nativeEvent.isComposing && (event.ctrlKey || event.metaKey) && (event.key.toLowerCase() === 's' || event.key === 'Enter')) {event.preventDefault();submission.current = event.key === 'Enter';event.currentTarget.requestSubmit();submission.current = null;}}}
        onSubmit={async (event) => {
          event.preventDefault();
          const publishValue = submission.current ?? publish;submission.current = null;
          if (loading || busy || loadFailed) return;
          setBusy(true);
          setError("");
          try {
            await knowledgeRequest(
              `${kbPath(kb.id)}/manual${document ? `/${encodeURIComponent(document.id)}` : ""}`,
              document ? "PUT" : "POST",
              { title, content, source_url: sourceUrl, publish: publishValue, expected_revision: document?.revision || 0 },
            );
            setSaved(JSON.stringify([title, content, sourceUrl, publishValue]));
            setPublish(publishValue);
            await onSaved();
            onClose();
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {!document && <div className="flex flex-wrap items-end gap-2 rounded-lg border p-3">
          <label className="min-w-0 flex-1 text-sm">从网页导入<input type="url" aria-label="网页地址" disabled={busy || loading} className={`${inputClass} mt-2`} placeholder="https://example.com/article" value={url} onChange={event => setUrl(event.target.value)} /></label>
          <button type="button" className={buttonClass} disabled={busy || loading || !url.trim()} onClick={async () => {
            setLoading(true); setError("");
            try { const page = await knowledgeRequest<{title: string; content: string; url: string}>(`${kbPath(kb.id)}/web-preview`, "POST", {url}); setTitle(page.title); setContent(page.content); setSourceUrl(page.url); }
            catch(e) { setError(e instanceof Error ? e.message : String(e)); }
            finally { setLoading(false); }
          }}>{loading ? "读取中…" : "读取网页"}</button>
          <p className="w-full text-xs text-slate-500">支持公开HTML、纯文本和Markdown网页；读取后可编辑，点击保存才会入库。</p>
        </div>}
        {document && (
          <KnowledgeManualHistory
            path={`${kbPath(kb.id)}/manual/${encodeURIComponent(document.id)}`}
            disabled={busy || loading}
            onRestore={(value) => {
              setTitle(value.title);
              setContent(value.content);
            }}
          />
        )}
        <label className="block text-sm">
          文档标题
          <input
            autoFocus
            required
            disabled={loading || busy}
            maxLength={200}
            className={`${inputClass} mt-2`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <KnowledgeEditorToolbar area={area} content={content} onChange={setContent} view={view} disabled={loading || busy || loadFailed} onView={value => {setView(value);try {localStorage.setItem('knowledge.editor.view', value);} catch {/* optional preference */}}} onWrite={action => {
          const input = area.current, selected = input ? content.slice(input.selectionStart, input.selectionEnd) : '';
          const excerpt = selected || content;
          window.dispatchEvent(new CustomEvent('knowledge-assistant:write', {detail: {context: {knowledge_base_id: kb.id, ...(document ? {document_id: document.id} : {})}, anchor: input, modal: true, title: title || kb.name, prompt: `请对以下${selected ? '选中内容' : '文稿'}${action}，把结果作为建议返回。${excerpt.length > 20000 ? '本次提供前20000字符。' : ''}\n\n${excerpt.slice(0, 20000)}`}}));
        }}/>
        <div className={`grid gap-4 ${view === 'split' ? 'lg:grid-cols-2' : ''}`}>
          <label className={`block text-sm ${view === 'preview' ? 'hidden' : ''}`}>
            Markdown正文
            <textarea
              ref={area}
              aria-label="文档正文"
              required
              maxLength={200000}
              disabled={loading || busy}
              rows={18}
              className={`${inputClass} mt-2 font-mono`}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={event => markdownKey(event, (text, start, end) => {if (area.current) updateMarkdownInput(area.current, setContent, {text, start, end});})}
            />
          </label>
          <div className={`max-h-[55vh] overflow-auto rounded-lg border p-4 ${view === 'edit' ? 'hidden' : ''}`}>
            <KnowledgeParsedDocument
              content={content}
              path={document ? `${kbPath(kb.id)}/documents/${document.id}` : ""}
            />
          </div>
        </div>
        {error && (
          <p role="alert" className="text-red-600">
            {error}
          </p>
        )}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={loading || busy} checked={publish} onChange={e => setPublish(e.target.checked)} />发布并建立检索索引</label>
        <button disabled={loading || busy || loadFailed} className={primaryClass}>
          {busy ? "保存中…" : publish ? "保存并入库" : "保存草稿"}
        </button>
      </form>
      {interactions.dialog}
    </KnowledgeDialog>
  );
}
