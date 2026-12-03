import { lazy, Suspense, useEffect, useState } from "react";
import { API_BASE } from "../../services/api";
import { isSteelDesktop } from "../../desktop/api";
import { desktopKnowledgeReadPath } from "../../desktop/knowledge";
import { kbPath, knowledgeRequest } from "../../services/knowledgeWorkspace";
import { sourceLocationLabel, verifiedSourceLocator, type OriginalDocument, type SourceReference } from "../../types/sourceLocations";
import KnowledgeDialog from "./KnowledgeDialog";
import useKnowledgeRawUrl from "./useKnowledgeRawUrl";

const RawDocumentViewer = lazy(() => import("../RawDocumentViewer"));

export default function SourceDocumentPreview({ reference, onClose }: { reference: SourceReference; onClose: () => void }) {
  const [document, setDocument] = useState<OriginalDocument | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(0);
  const locations = reference.source_locators || [];
  const digest = locations[0]?.source_hash;
  const desktop = isSteelDesktop();
  const chunkId = reference.desktop_chunk_id;
  const path = `${kbPath(reference.knowledge_base_id!)}/documents/${encodeURIComponent(reference.document_id!)}`;
  const raw = useKnowledgeRawUrl(document ? (desktop ? desktopKnowledgeReadPath(path) : `${API_BASE}/api/knowledge-workspace${path}/raw?source_hash=${document.source_hash}`) : null);
  useEffect(() => {
    const controller = new AbortController();
    setDocument(null); setError(""); setSelected(0);
    if (locations.some(location => location.source_hash !== digest)) {
      setError("引用包含不同原文版本，请重新检索");
      return;
    }
    const query = new URLSearchParams();
    if (digest) query.set("source_hash", digest);
    if (desktop && chunkId !== undefined) query.set("chunk_id", String(chunkId));
    void knowledgeRequest<OriginalDocument>(`${path}/source-preview?${query}`, "GET", undefined, { signal: controller.signal })
      .then(value => {
        if (controller.signal.aborted) return;
        if (locations.some(location => !verifiedSourceLocator(value, location))) {
          setError("当前原文无法核实引用位置，请重新解析并检索");
          return;
        }
        setDocument(value);
      })
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason)); });
    return () => controller.abort();
  }, [path, digest, reference.source_locators, desktop, chunkId]);
  return <KnowledgeDialog title={document?.filename || "引用原文"} wide onClose={onClose}>
    {error ? <p role="alert" className="rounded bg-amber-50 p-4 text-sm text-amber-900">{error}</p> : !document ? <p role="status">正在加载引用原文…</p> : <>
      {locations.length > 0 ? <nav aria-label="引用位置" className="mb-3 flex flex-wrap gap-2">{locations.map((location, index) => <button type="button" key={index} aria-pressed={selected === index} className={`rounded border px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${selected === index ? "border-amber-400 bg-amber-50" : "border-slate-200 hover:bg-slate-50"}`} onClick={() => setSelected(index)}>{sourceLocationLabel(location)}</button>)}</nav>
        : <p role="status" className="mb-3 text-sm text-slate-500">此证据尚无精确原文位置，重新解析后可生成定位。</p>}
      <div className="h-[68vh] overflow-hidden rounded-lg border">
        {raw.error ? <p role="alert">{raw.error}</p> : raw.url ? <Suspense fallback={<p role="status">正在加载原文预览…</p>}><RawDocumentViewer url={raw.url} title={document.filename} locator={locations[selected]} sourceDocument={document}/></Suspense> : <p role="status">正在读取原文…</p>}
      </div>
    </>}
  </KnowledgeDialog>;
}

export function SourceLocationLink({ reference }: { reference: SourceReference }) {
  const [open, setOpen] = useState(false);
  if (!reference.knowledge_base_id || !reference.document_id) return null;
  return <>
    <button type="button" className="rounded text-sm text-emerald-700 underline underline-offset-2 hover:text-emerald-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500" onClick={() => setOpen(true)}>{reference.source_locators?.length ? "定位原文" : "查看原文"}</button>
    {open && <SourceDocumentPreview reference={reference} onClose={() => setOpen(false)}/>}
  </>;
}
