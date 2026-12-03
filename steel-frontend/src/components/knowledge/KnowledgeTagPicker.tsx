import { useEffect, useState } from "react";
import { listKnowledgeTags, type KnowledgeTag } from "../../services/knowledgeWorkspace";
import useKnowledgeChanges from './useKnowledgeChanges';
import { buttonClass, inputClass } from "./KnowledgeSettingsForm";

export default function KnowledgeTagPicker({ kbId, value, onChange, disabled }: {
  kbId: string; value: string[]; onChange: (value: string[]) => void; disabled?: boolean;
}) {
  const [tags, setTags] = useState<KnowledgeTag[]>([]), [query, setQuery] = useState(""), [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useKnowledgeChanges(kbId, change => {if (change.resource === 'tag') setRevision(value => value + 1);});
  useEffect(() => {
    let active = true;
    listKnowledgeTags(kbId, {page: 1, page_size: 1000}).then(result => {
      if (active) setTags(result.data.data);
    }).catch(e => {if (active) setError(e.message);});
    return () => {active = false;};
  }, [kbId, revision]);
  const candidates = tags.filter(tag => tag.name.toLowerCase().includes(query.toLowerCase()));
  return <fieldset disabled={disabled} className="space-y-2 rounded-lg border p-3">
    <legend className="px-1 text-sm">标签（最多20个）</legend>
    <div className="flex gap-2"><input aria-label="搜索标签" className={inputClass} maxLength={50} value={query} placeholder="搜索已有标签" onChange={event => setQuery(event.target.value)}/></div>
    <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">{candidates.map(tag => <label key={tag.id} className="flex items-center gap-1 rounded bg-slate-50 px-2 py-1 text-xs">
      <input type="checkbox" checked={value.includes(tag.id)} disabled={!value.includes(tag.id) && value.length >= 20} onChange={event => onChange(event.target.checked ? [...value, tag.id] : value.filter(item => item !== tag.id))}/>{tag.name}
    </label>)}</div>
    {!candidates.length && <p className="text-xs text-slate-500">暂无匹配标签，请先在标签管理中创建。</p>}
    {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
  </fieldset>;
}
