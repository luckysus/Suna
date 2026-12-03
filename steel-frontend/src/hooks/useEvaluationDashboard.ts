import { useCallback, useEffect, useRef, useState } from "react";
import {
  cancelEvaluationRun,
  getEvaluationDatasets,
  getEvaluationRun,
  listEvaluationCases,
  listEvaluationRuns,
  startEvaluationRun,
} from "../services/evaluation";
import type {
  EvaluationDashboardState,
  EvaluationRun,
  EvaluationRunCreateRequest,
} from "../types/evaluation";

const ACTIVE_STATUSES = new Set(["queued", "running"]);
const TERMINAL_STATUSES = new Set(["completed", "completed_with_errors", "failed", "cancelled"]);

function shouldPoll(status: string): boolean {
  return ACTIVE_STATUSES.has(status) && !TERMINAL_STATUSES.has(status);
}

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (!message) return "评测请求失败，请稍后重试";
  try {
    const payload = JSON.parse(message) as { detail?: unknown };
    if (typeof payload.detail === "string" && payload.detail.trim()) return payload.detail;
  } catch {
    // Keep non-JSON error messages unchanged.
  }
  return message;
}

export function useEvaluationDashboard(enabled = true): EvaluationDashboardState {
  const [datasets, setDatasets] = useState<EvaluationDashboardState["datasets"]>([]);
  const [runs, setRuns] = useState<EvaluationRun[]>([]);
  const [selectedRun, setSelectedRun] = useState<EvaluationRun | null>(null);
  const [cases, setCases] = useState<EvaluationDashboardState["cases"]>([]);
  const [selectedSlice, setSelectedSlice] = useState("all");
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  const selectedRunIdRef = useRef<string | null>(null);
  const mountedRef = useRef(false);

  const loadRun = useCallback(async (runId: string) => {
    const [detail, page] = await Promise.all([
      getEvaluationRun(runId),
      listEvaluationCases(runId, 0, 100),
    ]);
    if (!mountedRef.current) return;
    selectedRunIdRef.current = runId;
    setSelectedRun(detail);
    setCases(page.cases);
  }, []);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const [nextDatasets, nextRuns] = await Promise.all([
        getEvaluationDatasets(),
        listEvaluationRuns(),
      ]);
      if (!mountedRef.current) return;
      setDatasets(nextDatasets);
      setRuns(nextRuns);
      const runId = selectedRunIdRef.current || nextRuns[0]?.run_id;
      if (runId) {
        await loadRun(runId);
      } else {
        setSelectedRun(null);
        setCases([]);
      }
      setError("");
    } catch (requestError) {
      if (mountedRef.current) setError(errorMessage(requestError));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [enabled, loadRun]);

  useEffect(() => {
    mountedRef.current = true;
    if (enabled) void refresh();
    return () => {
      mountedRef.current = false;
    };
  }, [enabled, refresh]);

  useEffect(() => {
    if (!enabled || !selectedRun || !shouldPoll(selectedRun.status)) return undefined;
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void Promise.all([
        loadRun(selectedRun.run_id),
        listEvaluationRuns().then(nextRuns => {
          if (mountedRef.current) {
            setRuns(nextRuns);
            setError("");
          }
        }),
      ]).catch(requestError => {
        if (mountedRef.current) setError(errorMessage(requestError));
      });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [enabled, loadRun, selectedRun]);

  const selectRun = useCallback(async (runId: string) => {
    selectedRunIdRef.current = runId;
    setLoading(true);
    try {
      await loadRun(runId);
      setError("");
    } catch (requestError) {
      if (mountedRef.current) setError(errorMessage(requestError));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [loadRun]);

  const startRun = useCallback(async (payload: EvaluationRunCreateRequest) => {
    setStarting(true);
    setError("");
    try {
      const created = await startEvaluationRun(payload);
      selectedRunIdRef.current = created.run_id;
      if (mountedRef.current) {
        setSelectedRun(created);
        setRuns(previous => [created, ...previous.filter(run => run.run_id !== created.run_id)]);
      }
      await loadRun(created.run_id);
      return created;
    } catch (requestError) {
      if (mountedRef.current) setError(errorMessage(requestError));
      return null;
    } finally {
      if (mountedRef.current) setStarting(false);
    }
  }, [loadRun]);

  const cancelRun = useCallback(async (runId: string) => {
    setCancelling(true);
    setError("");
    try {
      await cancelEvaluationRun(runId);
      await Promise.all([
        loadRun(runId),
        listEvaluationRuns().then(nextRuns => {
          if (mountedRef.current) setRuns(nextRuns);
        }),
      ]);
    } catch (requestError) {
      if (mountedRef.current) setError(errorMessage(requestError));
    } finally {
      if (mountedRef.current) setCancelling(false);
    }
  }, [loadRun]);

  return {
    datasets,
    runs,
    selectedRun,
    cases,
    selectedSlice,
    loading,
    starting,
    cancelling,
    error,
    refresh,
    startRun,
    cancelRun,
    selectRun,
    selectSlice: setSelectedSlice,
  };
}
