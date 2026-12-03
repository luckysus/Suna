import { useEffect, useRef, useState } from "react";
import { kbPath, knowledgeRequest } from "../../services/knowledgeWorkspace";

export type Stage = {name: string; status: string; attempt?: number; started_at?: string | null; finished_at?: string | null; duration_ms?: number | null; error_code?: string; error_message?: string; children?: Stage[]};
export type DocumentTask = {kind: "parse" | "wiki"; job_id: string; status: string; state: string; stage: string; progress_current: number; progress_total: number; last_activity_at: string | null; error: string; can_retry: boolean; can_cancel: boolean};
type Result = {status: string; stages: Stage[]; tasks: DocumentTask[]; error: string; last_activity_at: string | null; stall_state: string; can_recover_document: boolean};
const terminal = (state: string) => ["completed", "failed", "cancelled"].includes(state);

export default function useKnowledgeDocumentStages(kbId: string, documentId: string, onUpdated: () => Promise<void>) {
  const path = `${kbPath(kbId)}/documents/${encodeURIComponent(documentId)}`;
  const [result, setResult] = useState<Result | null>(null), [error, setError] = useState("");
  const [revision, setRevision] = useState(0), [busy, setBusy] = useState(false);
  const current = useRef(path);
  current.current = path;
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setResult(null);setError("");
    const load = async () => {
      try {
        const next = await knowledgeRequest<Result>(`${path}/stages`);
        if (!active) return;
        setResult(next);setError("");
        if (["uploaded", "parsing", "parsed", "indexing"].includes(next.status) || next.tasks.some(task => !terminal(task.state))) timer = setTimeout(load, 3000);
      } catch (reason) {
        if (active) {setError(reason instanceof Error ? reason.message : String(reason));timer = setTimeout(load, 5000);}
      }
    };
    void load();
    return () => {active = false;if (timer) clearTimeout(timer);};
  }, [path, revision]);
  const control = async (task: DocumentTask | null, action: "retry" | "cancel") => {
    if (busy) return;
    setBusy(true);setError("");
    try {
      const target = !task ? `${path}/retry-processing` : task.kind === "wiki"
        ? `/transfers/${encodeURIComponent(task.job_id)}/${action === "retry" ? "resume" : "cancel"}`
        : `${path}/${action === "retry" ? "retry-processing" : "cancel-parse"}?job_id=${encodeURIComponent(task.job_id)}`;
      await knowledgeRequest(target, "POST");
      if (current.current !== path) return;
      await onUpdated();
      setRevision(value => value + 1);
    } catch (reason) {
      if (current.current === path) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {setBusy(false);}
  };
  return {result, error, busy, control};
}
