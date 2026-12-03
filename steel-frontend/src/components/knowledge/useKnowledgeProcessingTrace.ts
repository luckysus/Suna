import {useEffect, useState} from 'react';
import {kbPath, knowledgeRequest} from '../../services/knowledgeWorkspace';

export type ProcessingSpan = {span_id: string; parent_span_id: string | null; name: string; kind: string; status: string; attempt: number;
  started_at: string; finished_at: string | null; downstream_finished_at: string | null; duration_ms: number; error_code: string | null; error_message: string | null};
export type ProcessingSpanDetail = ProcessingSpan & {input_payload: Record<string, unknown>; output_payload: Record<string, unknown>; metadata: Record<string, unknown>};
type TracePage = {spans: ProcessingSpan[]; lifecycle: ProcessingSpan | null; document_status: string; counts: Record<string, number>; total: number; next_offset: number | null;
  watermark: string; started_at: string | null; finished_at: string | null; current_attempt: number; selected_attempt: number; attempt_status: string; main_stages_completed: number; stages: {name: string; status: string}[]};
export default function useKnowledgeProcessingTrace(kbId: string, documentId: string, attempt: number | null) {
  const [result, setResult] = useState<TracePage | null>(null), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  const path = `${kbPath(kbId)}/documents/${encodeURIComponent(documentId)}/processing-trace`;
  useEffect(() => {
    const controller = new AbortController();let timer: ReturnType<typeof setTimeout> | undefined;
    let watermark = '', initial = true, selectedAttempt: number | null = null, terminalReads = 0;const rows = new Map<string, ProcessingSpan>();
    setResult(null);setError('');
    const load = async () => {
      try {
        let offset: number | null = 0, next: TracePage | null = null, batchWatermark = '';
        do {
          const params: URLSearchParams = new URLSearchParams({offset: String(offset), limit: '200'});
          if (attempt !== null) params.set('attempt', String(attempt));
          if (watermark) params.set('updated_since', watermark);
          next = await knowledgeRequest<TracePage>(`${path}?${params}`, 'GET', undefined, {signal: controller.signal});
          if (controller.signal.aborted) return;
          if (!batchWatermark) batchWatermark = next.watermark;
          if (selectedAttempt !== null && selectedAttempt !== next.selected_attempt) {rows.clear();watermark = '';batchWatermark = '';offset = 0;selectedAttempt = next.selected_attempt;continue;}
          selectedAttempt = next.selected_attempt;
          next.spans.forEach(span => rows.set(span.span_id, span));offset = next.next_offset;
          setResult({...next, spans: [...rows.values()]});setError('');
        } while (offset !== null);
        if (next) {watermark = batchWatermark;initial = false;
          const history = attempt !== null && attempt > 0 && next.selected_attempt < next.current_attempt;
          const terminal = ['completed','failed','cancelled'].includes(next.attempt_status) &&
            (history || !next.lifecycle || ['completed','failed','cancelled'].includes(next.lifecycle.status));
          terminalReads = terminal ? terminalReads + 1 : 0;
        }
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));
      } finally {
        if (!controller.signal.aborted && terminalReads < 2) timer = setTimeout(load, initial ? 5000 : 3000);
      }
    };
    void load();return () => {controller.abort();clearTimeout(timer);};
  }, [path, revision, attempt]);
  return {result, error, refresh: () => setRevision(value => value + 1), path};
}
