import {useEffect, useRef, useState} from "react";
import {kbPath, knowledgeRequest, type KnowledgeGeneratedProfile, type KnowledgeProfileJob} from "../../services/knowledgeWorkspace";

type State = {profile: KnowledgeGeneratedProfile; job: KnowledgeProfileJob | null};

export default function KnowledgeProfilePanel({kbId}: {kbId: string}) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reload, setReload] = useState(0);
  const version = useRef(0);
  useEffect(() => {
    version.current++;
    setState(null); setError(""); setSubmitting(false);
  }, [kbId]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const next = await knowledgeRequest<State>(`${kbPath(kbId)}/profile`, "GET", undefined, {signal: controller.signal});
        if (controller.signal.aborted) return;
        setState(next); setError("");
        if (next.job?.status === "pending" || next.job?.status === "running") timer = setTimeout(load, 2000);
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e)); }
    };
    void load();
    return () => {controller.abort(); clearTimeout(timer);};
  }, [kbId, reload]);
  const generating = submitting || state?.job?.status === "pending" || state?.job?.status === "running";
  const generate = async () => {
    const current = version.current;
    setSubmitting(true); setError("");
    try {
      const result = await knowledgeRequest<{job: KnowledgeProfileJob}>(`${kbPath(kbId)}/profile/generate`, "POST");
      if (current !== version.current) return;
      setState(previous => previous ? {...previous, job: result.job} : null);
      setReload(value => value + 1);
    } catch (e) {if (current === version.current) setError(e instanceof Error ? e.message : String(e));}
    finally {if (current === version.current) setSubmitting(false);}
  };
  return <div className="space-y-2 border-t border-slate-200 pt-3" aria-label="知识库简介预览">
    <div className="flex items-center justify-between gap-3"><span className="font-medium">生成的知识库简介</span><button type="button" disabled={generating || !state} onClick={() => void generate()} className="rounded-md border border-slate-200 px-3 py-1.5 disabled:opacity-50">{generating ? "生成中…" : "重新生成简介"}</button></div>
    {error && <p role="alert" className="text-red-600">{error}<button type="button" className="ml-2 underline" onClick={() => setReload(value => value + 1)}>重新加载</button></p>}
    {state && <>
      {state.profile.gist && <p>{state.profile.gist}</p>}
      <div className="flex flex-wrap gap-2">{state.profile.topics.map(topic => <span key={topic} className="rounded bg-slate-100 px-2 py-0.5">{topic}</span>)}</div>
      {state.profile.typical_questions.length > 0 && <ul className="list-inside list-disc text-slate-600">{state.profile.typical_questions.map(question => <li key={question}>{question}</li>)}</ul>}
      <p className="text-xs text-slate-500" role="status">{generating ? "正在生成简介" : state.profile.status === "stale" ? "文档或配置已更新，可以重新生成简介" : state.profile.status === "empty" ? "暂无可生成简介的文档" : state.profile.status === "failed" ? "上次生成失败" : "简介已生成"} · {state.profile.stats.document_count} 篇文档 · {state.profile.stats.profiled_count} 篇已有画像</p>
      {state.job?.status === "failed" && <p role="alert" className="text-red-600">{state.job.error_message || "生成失败，请重试"}</p>}
    </>}
    <p className="text-xs text-slate-400">重新生成使用已保存的模型和生成要求。</p>
  </div>;
}
