import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { memoryRequest, type MemoryAgent, type MemorySettings } from "../../services/memory";
import SettingsSwitch from "../common/SettingsSwitch";

export default function MemberMemorySwitch({ memberId }: { memberId: string }) {
  const { authUser } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [space, setSpace] = useState("");
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true); setAvailable(false); setError("");
    void Promise.all([
      memoryRequest<MemorySettings>("/settings", { signal: controller.signal }),
      memoryRequest<{ agents: MemoryAgent[] }>("/agents", { signal: controller.signal }),
    ]).then(([settings, agents]) => {
      if (controller.signal.aborted) return;
      const current = agents.agents.find(row => row.id === memberId);
      setSpace(settings.space_id); setEnabled(current?.enabled ?? true);
      setAvailable(Boolean(current && settings.workspace_enabled && settings.user_enabled));
    }).catch(cause => { if (!controller.signal.aborted) setError(cause.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [authUser?.username, memberId, reload]);
  return <div className="space-y-2">
    <div className="flex items-center justify-between gap-3"><span>使用长期记忆</span>
      <SettingsSwitch label="此智能体使用长期记忆" checked={enabled} disabled={busy || !available} onChange={value => {
        setBusy(true); setError("");
        void memoryRequest(`/agents?space_id=${encodeURIComponent(space)}`, {
          method: "PUT", body: JSON.stringify({ agent_id: memberId, enabled: value }),
        }).then(() => setEnabled(value)).catch(cause => setError(cause.message)).finally(() => setBusy(false));
      }}/></div>
    {error && <p role="alert" className="text-xs text-red-600">{error}<button type="button" className="ml-2 underline" onClick={() => setReload(value => value + 1)}>重试</button></p>}
  </div>;
}
