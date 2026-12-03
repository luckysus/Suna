import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { AnswerReferenceResult } from "./AnswerRenderer";
import { SourceLocationLink } from "../knowledge/SourceDocumentPreview";

export default function CitationDrawer({ reference, onClose }: {
  reference: (AnswerReferenceResult & { index: number }) | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!reference) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [reference, onClose]);

  if (!reference) return null;
  return createPortal(<>
    <button type="button" aria-label="关闭引用详情" className="fixed inset-0 z-[10000] bg-slate-900/10 transition-colors hover:bg-slate-900/20" onClick={onClose}/>
    <aside role="dialog" aria-modal="true" className="fixed right-0 top-0 z-[10001] h-full w-[min(420px,calc(100vw-1rem))] overflow-y-auto overscroll-contain border-l border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl" aria-label={`文献${reference.index}引用详情`}>
      <div className="sticky top-0 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4">
        <h2 className="truncate text-base font-semibold text-slate-900 [text-wrap:balance]">文献{reference.index} · 证据详情</h2>
        <button type="button" onClick={onClose} className="rounded-md px-2 py-1 text-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400" aria-label="关闭">×</button>
      </div>
      <div className="space-y-4 px-5 py-5">
        <div><div className="text-xs text-slate-400">来源文献</div><div className="mt-1 text-sm font-medium leading-6 text-slate-900">{reference.paper_name}</div></div>
        {reference.header_path && <div><div className="text-xs text-slate-400">章节</div><div className="mt-1 text-sm text-indigo-600">{reference.header_path}</div></div>}
        <div><div className="text-xs text-slate-400">用于生成回答的证据片段</div><p className="mt-1 whitespace-pre-wrap text-[15px] leading-7 text-slate-700">{reference.content}</p></div>
        {reference.evidence_id && <div className="break-all text-xs text-slate-400">证据 ID：{reference.evidence_id}</div>}
        {reference.similarity_score > 0 && <div className="text-xs tabular-nums text-slate-400">检索相关度：{new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(reference.similarity_score)}</div>}
        <SourceLocationLink reference={reference}/>
      </div>
    </aside>
  </>, document.body);
}
