import { useEffect, useRef } from "react";

type ResetMessage =
  | { type: "completed"; id: string; email: string }
  | { type: "acknowledged"; id: string };

export function usePasswordResetSync(waitingEmail: string, onCompleted: () => void) {
  const channelRef = useRef<BroadcastChannel | null>(null);
  const waitingRef = useRef({ email: waitingEmail, onCompleted });
  const completionRef = useRef<{ id: string; expiresAt: number } | null>(null);
  waitingRef.current = { email: waitingEmail, onCompleted };

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("steel-agent-password-reset");
    channelRef.current = channel;
    channel.onmessage = (event: MessageEvent<ResetMessage>) => {
      const message = event.data;
      if (event.origin !== window.location.origin || !message || typeof message.id !== "string") return;
      if (message.type === "completed" && typeof message.email === "string"
        && waitingRef.current.email && message.email === waitingRef.current.email) {
        waitingRef.current.email = "";
        waitingRef.current.onCompleted();
        window.focus();
        channel.postMessage({ type: "acknowledged", id: message.id } satisfies ResetMessage);
      } else if (message.type === "acknowledged" && message.id === completionRef.current?.id
        && Date.now() <= completionRef.current.expiresAt) {
        completionRef.current = null;
        // Browsers may refuse to close a tab opened manually from an email link.
        window.close();
      }
    };
    return () => {
      channel.close();
      channelRef.current = null;
      completionRef.current = null;
    };
  }, []);

  return (email: string) => {
    const channel = channelRef.current;
    if (!channel) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    completionRef.current = { id, expiresAt: Date.now() + 2000 };
    channel.postMessage({ type: "completed", id, email } satisfies ResetMessage);
  };
}
