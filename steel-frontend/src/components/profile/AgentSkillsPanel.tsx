import { useEffect, useState } from "react";
import { BookOpen, ChevronDown, LoaderCircle, Sparkles } from "lucide-react";
import { fetchAgentSkill, fetchAgentSkills, type AgentSkillSummary } from "../../services/agentSkills";
import { translateInterfaceText, useAppSettings } from "../../context/AppSettingsContext";
import KnowledgeMarkdown from "../knowledge/KnowledgeMarkdown";

function SkillPreview({ name, uiText }: { name: string; uiText: (text: string) => string }) {
  const [content, setContent] = useState<string | null>();

  useEffect(() => {
    let cancelled = false;
    fetchAgentSkill(name)
      .then((skill) => { if (!cancelled) setContent(skill.content); })
      .catch(() => { if (!cancelled) setContent(null); });
    return () => { cancelled = true; };
  }, [name]);

  if (content === undefined) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-[var(--app-text-muted)]">
        <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
        {uiText("正在加载技能正文…")}
      </p>
    );
  }
  if (content === null) {
    return <p role="alert" className="text-sm text-[var(--app-text)]">{uiText("技能正文加载失败，请收起后重试。")}</p>;
  }
  return <div className="wiki-reader-body"><KnowledgeMarkdown content={content} /></div>;
}

export default function AgentSkillsPanel() {
  const { language } = useAppSettings();
  const [skills, setSkills] = useState<AgentSkillSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openSkill, setOpenSkill] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchAgentSkills()
      .then((items) => {
        if (!cancelled) setSkills(items);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const uiText = (value: string) => language === "en" ? translateInterfaceText(value) : value;

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <Sparkles size={18} className="text-[var(--app-accent)]" />
          {uiText("领域技能")}
        </div>
        {loading && (
          <div className="mt-4 flex items-center gap-2 text-sm text-slate-400">
            <LoaderCircle size={14} className="animate-spin" /> {uiText("正在加载技能目录…")}
          </div>
        )}
        {error && !loading && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {uiText("加载技能目录失败：")}{uiText(error)}
          </div>
        )}
        {!loading && !error && skills.length === 0 && (
          <div className="mt-4 text-sm text-slate-400">{uiText("当前没有可用技能。")}</div>
        )}

        <div className="mt-4 space-y-3">
          {skills.map((skill) => {
            const expanded = openSkill === skill.name;
            const previewId = `agent-skill-preview-${skill.name}`;
            return (
              <div key={skill.name} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <BookOpen size={15} className="text-[var(--app-accent)]" aria-hidden="true" />
                    <span id={`${previewId}-title`} className="font-semibold text-slate-900">{uiText(skill.title || skill.name)}</span>
                    <code className="break-all rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-xs text-slate-600">{skill.name}</code>
                  </div>
                  <button
                    id={`${previewId}-toggle`}
                    type="button"
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-[var(--app-text)] hover:bg-[var(--app-surface-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--app-accent)]"
                    aria-expanded={expanded}
                    aria-controls={previewId}
                    aria-labelledby={`${previewId}-toggle ${previewId}-title`}
                    onClick={() => setOpenSkill(expanded ? null : skill.name)}
                  >
                    {uiText(expanded ? "收起正文" : "查看正文")}
                    <ChevronDown size={14} className={expanded ? "rotate-180" : ""} aria-hidden="true" />
                  </button>
                </div>
                {skill.description && (
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{uiText(skill.description)}</p>
                )}
                {skill.when_to_use && (
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{uiText("适用：")}{uiText(skill.when_to_use)}</p>
                )}
                {skill.keywords.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {skill.keywords.map((kw) => (
                      <span key={kw} className="rounded-full bg-[var(--app-surface-muted)] px-2 py-0.5 text-xs text-[var(--app-accent)]">
                        {uiText(kw)}
                      </span>
                    ))}
                  </div>
                )}
                <div id={previewId} hidden={!expanded} className="mt-3 min-w-0 border-t border-[var(--app-border)] pt-3">
                  {expanded && <SkillPreview name={skill.name} uiText={uiText} />}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
