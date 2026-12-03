import { useState } from "react";
import KnowledgeWikiDrawer from "../knowledge/KnowledgeWikiDrawer";
import type { KnowledgeBase } from "../../services/knowledgeWorkspace";

export type WikiReference = {id: string; knowledge_base_id: string; title: string; slug: string};

export default function WikiReferences({references}: {references: WikiReference[]}) {
  const [selected, setSelected] = useState<WikiReference | null>(null);
  return <div aria-label="Wiki引用" className="mt-2 flex flex-wrap gap-2">
    {references.map(page => <button type="button" key={`${page.knowledge_base_id}:${page.id}`} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-left text-sm text-emerald-800" onClick={() => setSelected(page)}>
      <span className="block font-medium">{page.title}</span><span className="text-xs">Wiki · {page.slug}</span>
    </button>)}
    {selected && <KnowledgeWikiDrawer kb={{id: selected.knowledge_base_id} as KnowledgeBase} pageId={selected.id} onClose={() => setSelected(null)}/>}
  </div>;
}
