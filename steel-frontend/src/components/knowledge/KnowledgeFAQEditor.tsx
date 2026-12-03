import type { FAQEntry } from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import KnowledgeTagPicker from "./KnowledgeTagPicker";
import AppSelect from "../ui/AppSelect";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";
export default function KnowledgeFAQEditor({
  editor,
  setEditor,
  busy,
  error,
  onSave,
  kbId,
}: {
  editor: FAQEntry;
  setEditor: (entry: FAQEntry | null) => void;
  busy: boolean;
  error: string;
  onSave: () => Promise<void>;
  kbId: string;
}) {
  return (
    <>
      {" "}
      {editor && (
        <KnowledgeDialog
          title={editor.id ? "编辑问答" : "添加问答"}
          onClose={() => {
            if (!busy) setEditor(null);
          }}
        >
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              await onSave();
            }}
          >
            <label className="block space-y-2 text-sm">
              <span>标准问题</span>
              <input
                autoFocus
                required
                maxLength={2000}
                className={inputClass}
                value={editor.question}
                onChange={(e) =>
                  setEditor({ ...editor, question: e.target.value })
                }
              />
            </label>
            <fieldset disabled={busy} className="space-y-3">
              <legend className="text-sm">答案（最多5个；每个答案可包含多行）</legend>
              {editor.answers.map((answer, index, values) => <div key={index}>
                <label className="block text-sm">答案 {index + 1}<textarea required rows={4} maxLength={30000} className={inputClass} value={answer}
                  onChange={event => {const answers = values.map((value, i) => i === index ? event.target.value : value); setEditor({...editor, answers});}}/></label>
                {values.length > 1 && <button type="button" className="text-xs text-red-600" onClick={() => {
                  const answers = values.filter((_, i) => i !== index); setEditor({...editor, answers});
                }}>删除答案 {index + 1}</button>}
              </div>)}
              <button type="button" className={buttonClass} disabled={editor.answers.length >= 5} onClick={() => setEditor({...editor, answers: [...editor.answers, ""]})}>添加答案</button>
            </fieldset>
            <label className="block text-sm">检索答案方式<AppSelect className="w-full" triggerClassName={inputClass} disabled={busy} value={editor.answer_strategy || "all"} onChange={v => setEditor({...editor, answer_strategy: v as "all" | "random"})} options={[{ value: "all", label: "返回全部答案" }, { value: "random", label: "随机返回一个答案" }]} /></label>
            <label className="block space-y-2 text-sm">
              <span>相似问法（每行一个）</span>
              <textarea
                rows={3}
                className={inputClass}
                value={editor.similar_questions.join("\n")}
                onChange={(e) =>
                  setEditor({
                    ...editor,
                    similar_questions: e.target.value.split("\n"),
                  })
                }
              />
            </label>
            <KnowledgeTagPicker kbId={kbId} value={editor.tag_ids} onChange={tag_ids => setEditor({...editor, tag_ids})} disabled={busy}/>
            <label className="block space-y-2 text-sm">
              <span>反例问题（每行一个，最多50个）</span>
              <textarea rows={3} className={inputClass} disabled={busy} value={(editor.negative_questions || []).join("\n")}
                onChange={event => setEditor({...editor, negative_questions: event.target.value.split("\n")})}/>
              <span className="text-xs text-slate-500">规范化后完全匹配反例的问题将排除此条问答；不能与标准问题或相似问法相同。</span>
            </label>
            <div className="flex gap-6 text-sm">
              <label>
                <input
                  type="checkbox"
                  checked={editor.enabled}
                  onChange={(e) =>
                    setEditor({ ...editor, enabled: e.target.checked })
                  }
                />{" "}
                启用
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={editor.recommended}
                  onChange={(e) =>
                    setEditor({ ...editor, recommended: e.target.checked })
                  }
                />{" "}
                推荐问题
              </label>
            </div>
            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            <div className="flex justify-end">
              <button disabled={busy} className={primaryClass}>
                {busy ? "保存中…" : "保存"}
              </button>
            </div>
          </form>
        </KnowledgeDialog>
      )}
    </>
  );
}
