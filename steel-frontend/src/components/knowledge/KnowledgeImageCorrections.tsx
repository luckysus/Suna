import { useEffect, useState } from "react";
import { knowledgeRequest } from "../../services/knowledgeWorkspace";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";

type ImageInfo = { id: number; name: string; caption: string; ocr_text: string; revision: string };

export default function KnowledgeImageCorrections({ path, canWrite }: { path: string; canWrite: boolean }) {
  const [images, setImages] = useState<ImageInfo[]>([]);
  const [draft, setDraft] = useState<ImageInfo | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setImages([]); setDraft(null); setError(""); setNotice("");
    knowledgeRequest<{ images: ImageInfo[] }>(`${path}/images`).then(result => {
      if (!cancelled) setImages(result.images);
    }).catch(reason => { if (!cancelled) setError(String(reason)); });
    return () => { cancelled = true; };
  }, [path, reload]);
  async function save() {
    if (!draft || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await knowledgeRequest<ImageInfo>(`${path}/images/${draft.id}`, "PUT", {
        caption: draft.caption, ocr_text: draft.ocr_text, expected_revision: draft.revision,
      });
      // All forms carry a document-evidence snapshot; refresh sibling image tokens too.
      const result = await knowledgeRequest<{ images: ImageInfo[] }>(`${path}/images`);
      setImages(result.images); setDraft(null); setNotice("已更新图片识别内容及关联分块");
    } catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  }
  if (!images.length && !error) return null;
  return <section aria-label="图片识别内容" className="mt-5 space-y-3 border-t pt-4">
    <h3 className="font-semibold">图片识别内容</h3>
    {error && <div role="alert" className="text-sm text-red-600">{error}<button disabled={busy} className={buttonClass} onClick={() => setReload(value => value + 1)}>重新加载（放弃未保存编辑）</button></div>}
    {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
    {images.map(image => <details key={image.id} className="rounded border p-3" open={draft?.id === image.id || undefined}>
      <summary className="cursor-pointer">{image.name} · 图片 {image.id}</summary>
      {draft?.id === image.id ? <form className="mt-3 space-y-3" onSubmit={event => { event.preventDefault(); void save(); }}>
        <label className="block">图片说明 Caption<textarea className={inputClass} rows={4} maxLength={30000} disabled={busy} value={draft.caption} onChange={event => setDraft({ ...draft, caption: event.target.value })}/></label>
        <label className="block">识别文字 OCR<textarea className={inputClass} rows={5} maxLength={30000} disabled={busy} value={draft.ocr_text} onChange={event => setDraft({ ...draft, ocr_text: event.target.value })}/></label>
        <p className="text-xs text-slate-500">保存后同步检索内容；清空字段会停用对应文本分块，保留修改前版本。</p>
        <div className="flex gap-2"><button className={primaryClass} disabled={busy}>{busy ? "保存并更新向量…" : "保存纠错"}</button><button type="button" className={buttonClass} disabled={busy} onClick={() => setDraft(null)}>取消</button></div>
      </form> : <div className="mt-3 space-y-2">
        <p className="whitespace-pre-wrap break-words"><strong>Caption：</strong>{image.caption || "暂无说明"}</p>
        <p className="whitespace-pre-wrap break-words"><strong>OCR：</strong>{image.ocr_text || "暂无识别文字"}</p>
        {canWrite && <button className={buttonClass} disabled={busy || draft !== null} onClick={() => { setDraft({ ...image }); setNotice(""); setError(""); }}>纠正识别内容</button>}
      </div>}
    </details>)}
  </section>;
}
