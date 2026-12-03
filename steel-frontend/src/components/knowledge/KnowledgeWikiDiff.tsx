export type WikiRevisionDiff = {
  previous: number; revision: number;
  before: {title: string; slug: string; folder: string; summary: string; content: string};
  after: {title: string; slug: string; folder: string; summary: string; content: string};
  changes: {kind: "equal" | "replace" | "delete" | "insert"; before_start: number; before_end: number; after_start: number; after_end: number}[];
};
export default function KnowledgeWikiDiff({value}: {value: WikiRevisionDiff}) {
  return <section aria-label="Wiki版本差异" className="mt-4 space-y-3">
    <dl className="text-sm">{(["title", "slug", "folder", "summary"] as const).filter(key => value.before[key] !== value.after[key]).map(key => <div key={key} className="flex gap-2"><dt>{{title: "标题", slug: "路径", folder: "目录", summary: "摘要"}[key]}</dt><dd className="whitespace-pre-wrap break-words">{value.before[key] || "（空）"} → {value.after[key] || "（空）"}</dd></div>)}</dl>
    <div className="grid gap-3 md:grid-cols-2">{(["before", "after"] as const).map(side => {
      const changed = new Set<number>();
      value.changes.filter(change => change.kind !== "equal").forEach(change => {
        for (let line = change[`${side}_start`]; line < change[`${side}_end`]; line++) changed.add(line);
      });
      return <section key={side} className="min-w-0 rounded-lg border"><h4 className="border-b bg-slate-50 p-3 text-sm font-medium">版本 {side === "before" ? value.previous : value.revision}{side === "before" && !value.previous ? "（初始空白）" : ""}</h4><pre className="max-h-[55vh] overflow-auto p-3 text-xs">{value[side].content.split("\n").map((line, index) => <span key={index} className={`flex min-h-5 ${changed.has(index) ? side === "before" ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800" : ""}`}><span className="mr-3 inline-block w-8 shrink-0 select-none text-right text-slate-400">{index + 1}</span><span className="whitespace-pre-wrap break-words">{line || " "}</span></span>)}</pre></section>;
    })}</div>
  </section>;
}
