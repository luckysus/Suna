import { useState } from "react";
import type React from "react";
import { Folder, FolderOpen, Plus } from "lucide-react";

export default function KnowledgeFolderPicker({
  folders,
  value,
  onChange,
  onCreate,
  disabled = false,
}: {
  folders: string[];
  value: string;
  onChange: (value: string) => void;
  onCreate?: (path: string) => Promise<void>;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const options = ["", ...folders];
  const create = async (event: React.SyntheticEvent) => {
    event.preventDefault();
    const path = draft.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (!path || !onCreate) return;
    setCreating(true); setError("");
    try { await onCreate(path); onChange(path); setDraft(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setCreating(false); }
  };
  return (
    <fieldset disabled={disabled || creating} className="space-y-2 rounded-lg border p-3">
      <legend className="px-1 text-sm">目标文件夹</legend>
      {onCreate && <div className="flex gap-2">
        <input className="min-w-0 flex-1 rounded-md border px-2 py-1.5 text-sm" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={event => {if (event.key === "Enter") void create(event);}} placeholder="新建文件夹，例如：实验/热处理" maxLength={500} aria-label="新建文件夹路径" />
        <button type="button" onClick={event => void create(event)} className="inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-sm" disabled={!draft.trim()}><Plus size={15} aria-hidden="true" />新建</button>
      </div>}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <div className="max-h-64 space-y-1 overflow-y-auto" role="tree" aria-label="选择目标文件夹">
        {options.map((path) => {
          const depth = path ? path.split("/").length - 1 : 0;
          const selected = value === path;
          return (
            <button
              key={path || "root"}
              type="button"
              role="treeitem"
              aria-selected={selected}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-emerald-50 ${selected ? "bg-emerald-50 text-emerald-800" : "text-slate-600"}`}
              style={{ paddingLeft: `${8 + depth * 18}px` }}
              onClick={() => onChange(path)}
            >
              {path ? <Folder size={15} className="shrink-0" aria-hidden="true" /> : <FolderOpen size={15} className="shrink-0" aria-hidden="true" />}
              <span className="truncate">{path || "根目录（未分类）"}</span>
              {selected && <span className="ml-auto text-xs text-emerald-700">已选择</span>}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
