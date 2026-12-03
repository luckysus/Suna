import { BookOpen, CircleHelp, Copy, Ellipsis, FileText, Image, LoaderCircle, Pin, Settings, Share2, Star, Trash2 } from "lucide-react";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgePopover from "./KnowledgePopover";

export default function KnowledgeCatalog({
  visible,
  run,
  setSelected,
  setEditor,
  setDeleting,
  spaceName,
}: {
  visible: KnowledgeBase[];
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  setSelected: (id: string) => void;
  setEditor: (kb: KnowledgeBase) => void;
  setDeleting: (kb: KnowledgeBase) => void;
  spaceName?: string;
}) {
  const sectionOf = (kb: KnowledgeBase) =>
    kb.pinned ? "pinned" : kb.is_mine ? "created" : kb.access_source === "space" ? "space" : kb.can_write ? "editable" : "readonly";
  const sections = [
    { id: "pinned", label: "已置顶" },
    { id: "created", label: spaceName ? "我共享的" : "我创建的" },
    { id: "space", label: spaceName ? `${spaceName} · 其他成员` : "空间 · 其他成员" },
    { id: "editable", label: "共享给我 · 可编辑" },
    { id: "readonly", label: "共享给我 · 只读" },
  ]
    .map((section) => ({ ...section, items: visible.filter((kb) => sectionOf(kb) === section.id) }))
    .filter((section) => section.items.length);
  const originLabel = (kb: KnowledgeBase) =>
    ({
      owner: "我创建",
      member: "成员共享",
      space: "空间共享",
      public: "公开知识库",
      public_document: "公开文档",
      admin: "管理访问",
    })[kb.access_source];

  return (
    <section className="space-y-8">
      {sections.map((section) => (
        <details key={section.id} open className="group/section">
          <summary className="flex cursor-pointer list-none items-baseline gap-2 text-base font-semibold text-[var(--app-text)] marker:content-none [&::-webkit-details-marker]:hidden">
            <span>{section.label}</span>
            <span className="kb-count">({section.items.length})</span>
          </summary>
          <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3 md:gap-4">
            {section.items.map((kb) => (
              <article
                key={kb.id}
                className="group relative flex min-h-[168px] flex-col overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] transition-[border-color,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)] focus-within:border-[var(--app-border-strong)] motion-reduce:hover:translate-y-0"
              >
                <div className="absolute right-2 top-2 z-10 flex items-center gap-0.5">
                  <KnowledgePopover closeOnAction>
                    <summary
                      aria-label={`${kb.name}更多操作`}
                      title="更多操作"
                      className="list-none cursor-pointer rounded-md p-1.5 text-[var(--app-text-muted)] opacity-70 transition-opacity hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-text)] hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100"
                    >
                      <Ellipsis size={16} aria-hidden="true" />
                    </summary>
                    <div className="absolute right-0 top-full z-20 mt-1 w-36 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-1 shadow-lg">
                      <button
                        type="button"
                        className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-[var(--app-text)] hover:bg-[var(--app-surface-muted)]"
                        onClick={(event) => {
                          event.stopPropagation();
                          void run(() => knowledgeRequest(`${kbPath(kb.id)}/preference`, "PATCH", { pinned: !kb.pinned }));
                        }}
                      >
                        <Pin size={14} aria-hidden="true" />
                        {kb.pinned ? "取消置顶" : "置顶"}
                      </button>
                      {kb.can_manage ? (
                        <>
                          <button
                            type="button"
                            className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-[var(--app-text)] hover:bg-[var(--app-surface-muted)]"
                            onClick={(event) => {
                              event.stopPropagation();
                              void run(() => knowledgeRequest(`${kbPath(kb.id)}/duplicate`, "POST").then(() => undefined));
                            }}
                          >
                            <Copy size={14} aria-hidden="true" />
                            创建副本
                          </button>
                          <button
                            type="button"
                            className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-[var(--app-text)] hover:bg-[var(--app-surface-muted)]"
                            onClick={(event) => {
                              event.stopPropagation();
                              setEditor(kb);
                            }}
                          >
                            <Settings size={14} aria-hidden="true" />
                            设置
                          </button>
                          <button
                            type="button"
                            className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                            onClick={(event) => {
                              event.stopPropagation();
                              setDeleting(kb);
                            }}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            删除
                          </button>
                        </>
                      ) : null}
                    </div>
                  </KnowledgePopover>
                  <button
                    type="button"
                    aria-label={`${kb.favorite ? "取消收藏" : "收藏"}${kb.name}`}
                    className={`cursor-pointer rounded-md p-1.5 transition-colors ${
                      kb.favorite
                        ? "text-[var(--app-text)]"
                        : "text-[var(--app-text-muted)] opacity-60 hover:opacity-100 group-hover:opacity-100"
                    }`}
                    onClick={(event) => {
                      event.stopPropagation();
                      void run(() => knowledgeRequest(`${kbPath(kb.id)}/preference`, "PATCH", { favorite: !kb.favorite }));
                    }}
                  >
                    <Star size={16} fill={kb.favorite ? "currentColor" : "none"} aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  className="flex h-full min-h-[168px] w-full cursor-pointer flex-col px-4 pb-3.5 pt-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--app-border)]"
                  onClick={() => {
                    setSelected(kb.id);
                    void run(() => knowledgeRequest(`${kbPath(kb.id)}/preference`, "PATCH", { visit: true }));
                  }}
                >
                  <div className="flex items-start gap-2.5 pr-14">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-text)]">
                      <BookOpen size={15} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="kb-doc-title truncate leading-6">{kb.name}</h2>
                      <p className="kb-doc-meta mt-1 flex min-w-0 items-center gap-1.5">
                        <span
                          title={kb.shared_spaces.map((space) => `${space.name} · ${space.permission === "editor" ? "可编辑" : "只读"}`).join("；")}
                          className="shrink-0 rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-1.5 py-0.5 font-medium"
                        >
                          {originLabel(kb)}
                        </span>
                        {kb.creator_name ? (
                          <span className="truncate" title={kb.creator_name}>
                            {kb.creator_name}
                          </span>
                        ) : null}
                        {!kb.is_mine ? <span className="shrink-0">{kb.can_write ? "可编辑" : "只读"}</span> : null}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 line-clamp-2 min-h-[2.75rem] text-sm leading-6 text-[var(--app-text-muted)]" title={kb.description}>
                    {kb.description || "暂无描述"}
                  </p>

                  <div className="kb-doc-meta mt-auto flex flex-wrap items-center gap-1.5 border-t border-[var(--app-border)] pt-2.5">
                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-1.5 py-1 font-medium tabular-nums text-[var(--app-text)]">
                      <FileText size={14} aria-hidden="true" />
                      {kb.kind === "faq" ? kb.faq_count : kb.document_count}
                    </span>
                    {kb.processing_count ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] px-1.5 py-1"
                        title={`${kb.processing_count} 项处理中`}
                      >
                        <LoaderCircle size={13} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        {kb.processing_count}
                      </span>
                    ) : null}
                    {kb.kind !== "faq" && kb.image_count > 0 ? (
                      <span aria-label="包含图片" className="inline-flex rounded-md border border-[var(--app-border)] p-1">
                        <Image size={13} aria-hidden="true" />
                      </span>
                    ) : null}
                    {kb.capabilities?.question_generation ? (
                      <span aria-label="已启用问题生成" className="inline-flex rounded-md border border-[var(--app-border)] p-1">
                        <CircleHelp size={13} aria-hidden="true" />
                      </span>
                    ) : null}
                    {kb.share_count ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] px-1.5 py-1"
                        title={`共享给 ${kb.share_count} 个成员或空间`}
                      >
                        <Share2 size={13} aria-hidden="true" />
                        {kb.share_count}
                      </span>
                    ) : null}
                    {kb.capabilities?.wiki ? (
                      <span title="已启用 Wiki" className="rounded-md border border-[var(--app-border)] px-1.5 py-1 font-medium">
                        Wiki
                      </span>
                    ) : null}
                  </div>
                </button>
              </article>
            ))}
          </div>
        </details>
      ))}
    </section>
  );
}
