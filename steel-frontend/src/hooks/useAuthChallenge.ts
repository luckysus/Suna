import { useCallback, useEffect, useRef, useState } from "react";

type ChallengeAction = (proof: string) => Promise<void>;

export function useAuthChallenge(scope: string) {
  const [pending, setPending] = useState(false);
  const actionRef = useRef<{ scope: string; execute: ChallengeAction } | null>(null);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  const cancel = useCallback(() => { actionRef.current = null; setPending(false); }, []);
  useEffect(cancel, [cancel, scope]);
  useEffect(() => () => { actionRef.current = null; }, []);

  const request = useCallback((execute: ChallengeAction) => {
    if (actionRef.current) return;
    actionRef.current = { scope: scopeRef.current, execute };
    setPending(true);
  }, []);

  const onToken = useCallback((proof: string) => {
    if (!proof) return;
    const action = actionRef.current;
    cancel();
    if (action?.scope === scopeRef.current) void action.execute(proof);
  }, [cancel]);

  return { pending, request, onToken, cancel };
}
