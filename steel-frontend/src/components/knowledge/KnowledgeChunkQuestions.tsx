import useKnowledgeInteraction from './useKnowledgeInteraction';
import { useState } from "react";
import type { Chunk } from "./KnowledgeChunks";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";

export default function KnowledgeChunkQuestions({ chunk, canWrite, busy, mutate }: {
  chunk: Chunk;
  canWrite: boolean;
  busy: boolean;
  mutate: (suffix: string, method: string, body?: unknown) => Promise<boolean>;
}) {
  const interactions = useKnowledgeInteraction();
  const [draft, setDraft] = useState<{ id?: string; question: string; revision: number } | null>(null);
  const questions = chunk.generated_questions || [];
  return <section aria-label={`分块${chunk.id}生成问题`} className="mt-4 space-y-3 border-t pt-3">
    <div className="flex flex-wrap items-center gap-2">
      <h4 className="mr-auto text-sm font-semibold">生成问题（{questions.length}）</h4>
      {canWrite && <>
        <button className={buttonClass} disabled={busy || draft !== null || questions.length >= 50} onClick={() => setDraft({ question: "", revision: chunk.revision })}>添加问题</button>
        <button className={buttonClass} disabled={busy || draft !== null} onClick={async () => {
          if (questions.length && !await interactions.confirm("重新生成将替换该分块的全部问题（包括手动添加的问题），是否继续？")) return;
          await mutate("/questions/regenerate", "POST", { expected_revision: chunk.revision });
        }}>重新生成问题</button>
      </>}
    </div>
    {!questions.length && <p className="text-xs text-slate-500">暂无分块问题</p>}
    <ul className="space-y-2">
      {questions.map(question => <li key={question.id} className="flex flex-wrap items-start gap-2 text-sm">
        <span className="min-w-0 flex-1 break-words">{question.question}</span>
        {question.content_revision !== chunk.content_revision && <span className="text-xs text-amber-700">正文已更新，请检查或重新生成</span>}
        {canWrite && <>
          <button className={buttonClass} disabled={busy || draft !== null} onClick={() => setDraft({ id: question.id, question: question.question, revision: chunk.revision })}>编辑问题</button>
          <button className={buttonClass} disabled={busy || draft !== null} onClick={async () => {
            if (await interactions.confirm("删除此分块问题？")) await mutate(`/questions/${encodeURIComponent(question.id)}?expected_revision=${chunk.revision}`, "DELETE");
          }}>删除问题</button>
        </>}
      </li>)}
    </ul>
    {draft && canWrite && <form className="space-y-2" onSubmit={async event => {
      event.preventDefault();
      if (await mutate(`/questions${draft.id ? `/${encodeURIComponent(draft.id)}` : ""}`, draft.id ? "PUT" : "POST", { question: draft.question.trim(), expected_revision: draft.revision })) setDraft(null);
    }}>
      <textarea aria-label="分块问题" required maxLength={2000} className={inputClass} value={draft.question} disabled={busy} onChange={event => setDraft({ ...draft, question: event.target.value })} />
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonClass} disabled={busy} onClick={() => setDraft(null)}>取消问题编辑</button>
        <button className={primaryClass} disabled={busy || !draft.question.trim()}>保存问题</button>
      </div>
    </form>}
  {interactions.dialog}</section>;
}
