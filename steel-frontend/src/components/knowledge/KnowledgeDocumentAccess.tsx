import { useState } from "react";
import type { KnowledgeBase, KnowledgeDocument } from "../../services/knowledgeWorkspace";
import { setLiteratureDocumentAccess } from "../../services/literature";
import KnowledgeDialog from "./KnowledgeDialog";
import AppSelect from "../ui/AppSelect";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";

export default function KnowledgeDocumentAccess({kb, documents, onUpdated, disabled}: {
  kb: KnowledgeBase; documents: KnowledgeDocument[]; onUpdated: () => Promise<void>; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [mode, setMode] = useState<"inherit" | "private">("inherit");
  return <><button className={buttonClass} disabled={disabled || !documents.length || !kb.can_write} onClick={() => {setError("");setOpen(true);}}>批量权限</button>
    {open && <KnowledgeDialog title="修改文档可见范围" onClose={() => {if (!busy) setOpen(false);}}>
      <p className="mb-3 text-sm">将修改选中的 {documents.length} 个文档。公开与否由知识库控制，文档只能收窄为仅所有者可见。</p>
      <AppSelect aria-label="文档可见范围" className="w-full" triggerClassName={inputClass} value={mode} disabled={busy} onChange={v => setMode(v as typeof mode)} options={[{ value: "inherit", label: "继承知识库" }, { value: "private", label: "仅所有者与管理员" }]} />
      {error && <p role="alert" className="mt-3 whitespace-pre-wrap text-red-600">{error}</p>}
      <button disabled={busy} className={`${primaryClass} mt-4`} onClick={async () => {
        setBusy(true);setError("");const failures: string[] = [];
        for (const doc of documents) {
          try {await setLiteratureDocumentAccess(kb.id, doc.id, mode);} catch(e) {failures.push(`${doc.paper_name || doc.source_file}：${e instanceof Error ? e.message : String(e)}`);}
        }
        try {await onUpdated(); if (failures.length) setError(failures.join("\n")); else setOpen(false);}
        catch(e) {setError([...failures, e instanceof Error ? e.message : String(e)].join("\n"));}
        finally {setBusy(false);}
      }}>{busy ? "更新中…" : "确认修改"}</button>
    </KnowledgeDialog>}
  </>;
}
