import { useCallback, useEffect, useRef, useState } from "react";
import { memberRequest, type AgentMember } from "../services/agentMembers";

export function useAgentMembers(ownerKey: string) {
  const [members, setMembers] = useState<AgentMember[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const ownerRef = useRef(ownerKey);
  ownerRef.current = ownerKey;
  const refresh = useCallback(async (force = false) => {
    if (!ownerKey) return;
    const owner = ownerKey;
    setLoading(true);
    try {
      const result = await memberRequest<{ members: AgentMember[] }>(force ? "?refresh=true" : "");
      if (ownerRef.current === owner) { setMembers(result.members); setError(""); }
    } catch (e) {
      if (ownerRef.current === owner) setError(e instanceof Error ? e.message : "成员加载失败");
    } finally { if (ownerRef.current === owner) setLoading(false); }
  }, [ownerKey]);
  useEffect(() => { setMembers([]); setError(""); void refresh(); }, [refresh]);
  return { members, error, loading, refresh };
}
export type AgentMembersState = ReturnType<typeof useAgentMembers>;
