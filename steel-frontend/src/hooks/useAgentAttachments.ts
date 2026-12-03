import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import { useAuth } from "../context/AuthContext";
import { isSteelDesktop } from "../desktop/api";
import { randomId } from "../utils/browserIds";
import type { AgentMessage } from "../agent/types";
import { attachmentReferences, listAttachments, removeAttachment, retryAttachment, uploadAttachment,
  type AttachmentDraft, type AttachmentOptions, type AttachmentSnapshot, type TemporaryAttachment } from "../services/agentAttachments";
import { clearAttachSession, writeAttachSession } from "../utils/agentAttachSession";

function emptyScope(owner: string) {
  return `${owner}:`;
}

function mergeAttachmentDrafts(previous: AttachmentDraft[], rows: TemporaryAttachment[]): AttachmentDraft[] {
  const uploading = previous.filter(item => !item.id);
  const removing = previous.filter(item => item.id && item.error_message && !rows.some(row => row.id === item.id));
  const previews = new Map(previous.filter(item => item.id && item.localPreviewUrl)
    .map(item => [item.id as string, item.localPreviewUrl]));
  return [...uploading, ...removing,
    ...rows.map(item => ({...item, key: item.id, progress: 100, localPreviewUrl: previews.get(item.id)}))];
}

export function useAgentAttachments(sessionId: string, setSession: (value: string) => void,
  activeSession: MutableRefObject<string>, messages: AgentMessage[], restored?: AttachmentSnapshot | null) {
  const { authUser, isAuthenticated } = useAuth();
  const desktop = isSteelDesktop();
  const owner = desktop ? "desktop" : isAuthenticated ? authUser?.username || "" : "";
  const [drafts, setDrafts] = useState<AttachmentDraft[]>([]);
  const [error, setError] = useState("");
  const [options, setOptions] = useState<AttachmentOptions>({parser_engine: "builtin", asr_model_id: null});
  const scope = useRef("");
  const controller = useRef(new AbortController());
  const uploads = useRef(new Set<AbortController>());
  const files = useRef(new Map<string, File>());
  const previewUrls = useRef(new Map<string, string>());
  const consumed = useRef(new Set<string>());
  const messagesRef = useRef(messages); messagesRef.current = messages;
  const draftsRef = useRef(drafts); draftsRef.current = drafts;
  const ownerRef = useRef(owner); ownerRef.current = owner;
  const sessionIdRef = useRef(sessionId); sessionIdRef.current = sessionId;

  const ensureController = () => {
    // Strict/HMR unmount aborts the shared controller; replace before the next request.
    if (controller.current.signal.aborted) controller.current = new AbortController();
    return controller.current;
  };

  const current = (key: string) => {
    if (scope.current !== key) return false;
    const session = activeSession.current || sessionIdRef.current;
    return Boolean(session) && key === `${ownerRef.current}:${session}`;
  };

  const applyList = useCallback((session: string, rows: TemporaryAttachment[]) => {
    const key = `${ownerRef.current}:${session}`;
    if (!current(key)) return;
    const used = new Set([
      ...consumed.current,
      ...messagesRef.current.flatMap(message => attachmentReferences(message.context).map(item => item.id)),
    ]);
    setDrafts(previous => mergeAttachmentDrafts(previous, rows.filter(item => !used.has(item.id))));
    setError("");
  }, [activeSession]);

  const syncSession = useCallback(async (session: string, signal?: AbortSignal) => {
    const value = await listAttachments(session, signal ?? ensureController().signal);
    applyList(session, value.attachments);
    return value.attachments;
  }, [applyList]);

  useEffect(() => {
    setOptions({parser_engine: "builtin", asr_model_id: null});
  }, [owner]);

  useLayoutEffect(() => {
    if (sessionId && activeSession.current !== sessionId) activeSession.current = sessionId;
    const key = `${owner}:${sessionId}`;
    if (scope.current !== key) {
      const softAdopt = Boolean(sessionId)
        && (scope.current === emptyScope(owner) || scope.current === "");
      if (!softAdopt) {
        controller.current.abort();
        for (const item of uploads.current) item.abort();
        uploads.current.clear();
        for (const url of previewUrls.current.values()) URL.revokeObjectURL(url);
        previewUrls.current.clear();
        controller.current = new AbortController();
        files.current.clear();
        consumed.current.clear();
        setDrafts([]);
        setError("");
      }
      scope.current = key;
    }
    if (!owner || !sessionId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const live = () => !cancelled && scope.current === key;
    const refresh = async () => {
      if (document.hidden) {
        timer = setTimeout(refresh, 5000);
        return;
      }
      try {
        await syncSession(sessionId, ensureController().signal);
      } catch (failure: any) {
        if (live() && failure.name !== "AbortError") setError(failure.message);
      } finally {
        if (live()) timer = setTimeout(refresh, 5000);
      }
    };
    if (restored?.sessionId === sessionId) {
      applyList(sessionId, restored.attachments);
      timer = setTimeout(refresh, 5000);
    } else {
      void refresh();
    }
    return () => {cancelled = true; clearTimeout(timer);};
  }, [owner, sessionId, activeSession, applyList, syncSession, restored]);

  useEffect(() => () => {
    controller.current.abort();
    for (const item of uploads.current) item.abort();
    uploads.current.clear();
    for (const url of previewUrls.current.values()) URL.revokeObjectURL(url);
    previewUrls.current.clear();
  }, []);

  // Drop composer drafts as soon as messages reference them (avoid flash after history loads).
  useEffect(() => {
    const used = new Set([
      ...consumed.current,
      ...messages.flatMap(message => attachmentReferences(message.context).map(item => item.id)),
    ]);
    setDrafts(previous => {
      const next = previous.filter(item => !item.id || !used.has(item.id));
      if (next.length === 0 && previous.length > 0) clearAttachSession();
      return next.length === previous.length ? previous : next;
    });
  }, [messages]);

  const upload = useCallback(async (selected: FileList | File[]) => {
    if (!owner) return;
    const session = activeSession.current || sessionId || (desktop ? crypto.randomUUID() : `agent-${randomId()}`);
    const key = `${owner}:${session}`;
    activeSession.current = session;
    // Mark scope before setSession so the session effect soft-adopts instead of aborting.
    scope.current = key;
    writeAttachSession(owner, session);
    if (sessionId !== session) setSession(session);
    ensureController();

    for (const file of Array.from(selected)) {
      if (!current(key)) return;
      if (file.size > 100 * 1024 * 1024) {setError("附件超过100MB，请选择较小的文件"); continue;}
      const localId = randomId();
      const uploadController = new AbortController();
      const parent = ensureController();
      const onParentAbort = () => uploadController.abort();
      uploads.current.add(uploadController);
      parent.signal.addEventListener("abort", onParentAbort, {once: true});
      files.current.set(localId, file);
      const imageFile = file.type.startsWith("image/") ||
        /\.(png|jpe?g|gif|bmp|webp|tiff?)$/i.test(file.name);
      const localPreviewUrl = imageFile ? URL.createObjectURL(file) : undefined;
      if (localPreviewUrl) previewUrls.current.set(localId, localPreviewUrl);
      setDrafts(previous => [...previous, {key: localId, file_name: file.name,
        mime_type: file.type || (imageFile ? "image/*" : undefined),
        localPreviewUrl, status: "uploading", progress: 0, error_message: ""}]);
      try {
        const item = await uploadAttachment(session, file, options, uploadController.signal, progress => {
          if (current(key)) setDrafts(previous => previous.map(draft => draft.key === localId ? {...draft, progress} : draft));
        });
        const previewUrl = previewUrls.current.get(localId);
        if (previewUrl) { previewUrls.current.delete(localId); previewUrls.current.set(item.id, previewUrl); }
        if (current(key)) {
          setDrafts(previous => [...previous.filter(draft => draft.key !== localId && draft.id !== item.id),
            {...item, key: item.id, progress: 100, localPreviewUrl: previewUrl}]);
        }
        files.current.delete(localId);
        // Upload returns before parse finishes; poll until ready/failed so the chip cannot stick.
        for (let attempt = 0; attempt < 60 && current(key); attempt++) {
          const rows = await syncSession(session);
          const row = rows.find(entry => entry.id === item.id);
          if (!row || row.status === "ready" || row.status === "failed") break;
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      } catch (failure: any) {
        if (!current(key)) continue;
        if (failure?.name === "AbortError") {
          files.current.delete(localId);
          const previewUrl = previewUrls.current.get(localId);
          if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrls.current.delete(localId); }
          setDrafts(previous => previous.filter(draft => draft.key !== localId));
        } else {
          setDrafts(previous => previous.map(draft =>
            draft.key === localId ? {...draft, status: "upload_failed", error_message: failure.message || "上传失败"} : draft));
        }
      } finally {
        parent.signal.removeEventListener("abort", onParentAbort);
        uploads.current.delete(uploadController);
      }
    }
  }, [owner, options, setSession, activeSession, sessionId, syncSession, desktop]);

  const remove = async (item: AttachmentDraft) => {
    const key = scope.current, session = activeSession.current || sessionId;
    try {
      if (item.id) await removeAttachment(session, item.id, ensureController().signal);
      if (current(key)) {files.current.delete(item.key);
        const previewUrl = previewUrls.current.get(item.key);
        if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrls.current.delete(item.key); }
        consumed.current.add(item.id || item.key);
        setDrafts(previous => previous.filter(draft => draft.key !== item.key));}
    } catch (failure: any) {if (current(key) && failure.name !== "AbortError") setError(failure.message);}
  };
  const retry = async (item: AttachmentDraft) => {
    const key = scope.current, session = activeSession.current || sessionId;
    if (!item.id) {
      const file = files.current.get(item.key);
      if (file) {await remove(item); await upload([file]);}
      return;
    }
    try {
      const value = await retryAttachment(session, item.id, options, ensureController().signal);
      if (current(key)) setDrafts(previous => previous.map(draft => draft.key === item.key ? {...value, key: value.id, progress: 100} : draft));
      for (let attempt = 0; attempt < 60 && current(key); attempt++) {
        const rows = await syncSession(session);
        const row = rows.find(entry => entry.id === item.id);
        if (!row || row.status === "ready" || row.status === "failed") break;
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    } catch (failure: any) {if (current(key) && failure.name !== "AbortError") setError(failure.message);}
  };
  const ready = () => draftsRef.current.filter(item => item.status === "ready") as (TemporaryAttachment & AttachmentDraft)[];
  const canSend = () => files.current.size === 0 && (draftsRef.current.length === 0 || (current(scope.current)
    && draftsRef.current.every(item => Boolean(item.id) && item.status === "ready" && Date.parse(item.expires_at || "") > Date.now())));
  const consume = (items: {id: string}[]) => {
    for (const item of items) consumed.current.add(item.id);
    setDrafts(previous => {
      const next = previous.filter(item => !consumed.current.has(item.id || ""));
      // Sent drafts should not revive the composer after a full page refresh.
      if (next.length === 0) clearAttachSession();
      return next;
    });
  };
  return {drafts, error, options, setOptions, upload, remove, retry, ready, canSend, consume};
}
export type AgentAttachmentController = ReturnType<typeof useAgentAttachments>;
