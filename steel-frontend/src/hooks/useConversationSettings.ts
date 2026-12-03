import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { getUserConversationSettings, saveUserConversationSettings } from "../services/user";

export function useConversationSettings() {
  const { isAuthenticated, authUser } = useAuth();
  const owner = isAuthenticated ? authUser?.username || null : null;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ owner, value: true, ready: false, saving: false, error: "" });
  const sessionRef = useRef<{ owner: string; controller: AbortController; saving: boolean } | null>(null);
  const ready = Boolean(owner && state.owner === owner && state.ready);

  useEffect(() => {
    setState({ owner, value: true, ready: false, saving: false, error: "" });
    if (!owner) return;
    const session = { owner, controller: new AbortController(), saving: false };
    sessionRef.current = session;
    void getUserConversationSettings(session.controller.signal).then(settings => {
      if (sessionRef.current === session) {
        setState({ owner, value: settings.show_follow_up_suggestions, ready: true, saving: false, error: "" });
      }
    }).catch(() => {
      if (sessionRef.current === session) {
        setState({ owner, value: true, ready: false, saving: false, error: "读取追问设置失败，请重新读取。" });
      }
    });
    return () => {
      sessionRef.current = null;
      session.controller.abort();
    };
  }, [owner, revision]);

  const setShowFollowUpSuggestions = useCallback((show: boolean) => {
    const session = sessionRef.current;
    if (!ready || !session || session.owner !== owner || session.saving) return;
    session.saving = true;
    setState(previous => ({ ...previous, saving: true, error: "" }));
    void saveUserConversationSettings({ show_follow_up_suggestions: show }, session.controller.signal).then(settings => {
      if (sessionRef.current === session) {
        setState(previous => ({ ...previous, value: settings.show_follow_up_suggestions, saving: false }));
      }
    }).catch(() => {
      if (sessionRef.current === session) {
        setState(previous => ({ ...previous, saving: false, error: "保存追问设置失败，请重试。" }));
      }
    }).finally(() => { session.saving = false; });
  }, [owner, ready]);

  const reloadFollowUpSettings = useCallback(() => setRevision(previous => previous + 1), []);
  return useMemo(() => ({
    showFollowUpSuggestions: ready && state.value,
    setShowFollowUpSuggestions,
    followUpSettingsReady: ready,
    followUpSettingsSaving: ready && state.saving,
    followUpSettingsError: state.owner === owner ? state.error : "",
    reloadFollowUpSettings,
  }), [owner, ready, reloadFollowUpSettings, setShowFollowUpSuggestions, state]);
}
