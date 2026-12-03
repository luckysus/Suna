import { useState } from "react";
import KnowledgeDialog from "./KnowledgeDialog";
import KnowledgeTagPicker from "./KnowledgeTagPicker";
import { buttonClass, primaryClass } from "./KnowledgeSettingsForm";

export default function KnowledgeFAQBatchTags({kbId, count, disabled, save}: {
  kbId: string; count: number; disabled: boolean; save: (tag_ids: string[]) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false), [tags, setTags] = useState<string[]>([]);
  return <><button className={buttonClass} disabled={disabled} onClick={() => {setTags([]);setOpen(true);}}>批量标签</button>
    {open && <KnowledgeDialog title="设置问答标签" onClose={() => {if (!disabled) setOpen(false);}}>
      <p className="mb-3 text-sm">替换所选 {count} 条问答的标签，留空会清除原标签。</p>
      <KnowledgeTagPicker kbId={kbId} value={tags} onChange={setTags} disabled={disabled}/>
      <button className={`${primaryClass} mt-4`} disabled={disabled} onClick={async () => {if (await save(tags)) setOpen(false);}}>确认替换</button>
    </KnowledgeDialog>}
  </>;
}
