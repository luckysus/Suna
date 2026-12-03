import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentProgressState } from "../agent/AgentProgressBar";
import type { AgentMessage } from "../agent/types";
import { isAgentScrollNearBottom } from "../utils/agentScroll";

type UseAgentScrollArgs = {
  isAgentMode: boolean;
  agentMessages: AgentMessage[];
  agentLoading: boolean;
  agentStreaming: boolean;
  agentProgress: AgentProgressState;
  agentScrollToBottomKey: number;
};

type UseFollowLatestScrollArgs = {
  enabled: boolean;
  resetKey: string | null;
  contentVersion: unknown;
  followOnReset?: boolean;
};

export function useFollowLatestScroll({ enabled, resetKey, contentVersion, followOnReset = true }: UseFollowLatestScrollArgs) {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const resetPreference = useRef(followOnReset); resetPreference.current = followOnReset;
  const followingRef = useRef(followOnReset);
  const userScrolling = useRef(false);
  const [isFollowingLatest, setIsFollowingLatest] = useState(followOnReset);
  const setFollowing = useCallback((following: boolean) => {
    followingRef.current = following;
    setIsFollowingLatest(following);
  }, []);
  const scrollToLatest = useCallback(() => {
    const element = elementRef.current;
    if (!element || !followingRef.current) return;
    userScrolling.current = false;
    element.scrollTop = element.scrollHeight;
  }, []);

  // Bind at DOM mount, including lazy-loaded pages and conditionally opened
  // drawers. Keep .current for the existing question navigator's RefObject API.
  const containerRef = useMemo(() => Object.assign((element: HTMLDivElement | null) => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    elementRef.current = element;
    containerRef.current = element;
    if (!element) return;
    const updateFromUserScroll = () => {
      if (!userScrolling.current) return;
      setFollowing(isAgentScrollNearBottom({
        scrollTop: element.scrollTop,
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
      }, 4));
    };
    const onWheel = (event: WheelEvent) => {
      userScrolling.current = true;
      if (event.deltaY < 0) setFollowing(false);
    };
    const onTouchMove = () => { userScrolling.current = true; };
    const onKeyDown = (event: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) {
        userScrolling.current = true;
        if (["ArrowUp", "PageUp", "Home"].includes(event.key)) setFollowing(false);
      }
    };
    element.addEventListener("scroll", updateFromUserScroll, { passive: true });
    element.addEventListener("wheel", onWheel, { passive: true });
    element.addEventListener("touchmove", onTouchMove, { passive: true });
    element.addEventListener("pointerdown", onTouchMove, { passive: true });
    element.addEventListener("keydown", onKeyDown);
    const observer = new ResizeObserver(scrollToLatest);
    observer.observe(element);
    // The content wrapper grows during typewriter rendering, after SSE ends too.
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    scrollToLatest();
    cleanupRef.current = () => {
      observer.disconnect();
      element.removeEventListener("scroll", updateFromUserScroll);
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("touchmove", onTouchMove);
      element.removeEventListener("pointerdown", onTouchMove);
      element.removeEventListener("keydown", onKeyDown);
    };
  }, { current: null as HTMLDivElement | null }), [scrollToLatest, setFollowing]);

  useEffect(() => {
    if (!enabled || resetKey === null) return;
    setFollowing(resetPreference.current);
    if (resetPreference.current) scrollToLatest();
    else if (elementRef.current) elementRef.current.scrollTop = 0;
  }, [enabled, resetKey, scrollToLatest, setFollowing]);

  useEffect(() => {
    if (enabled) scrollToLatest();
  }, [contentVersion, enabled, scrollToLatest]);

  const followLatest = useCallback(() => {
    setFollowing(true);
    scrollToLatest();
  }, [scrollToLatest, setFollowing]);

  const pauseFollowing = useCallback(() => {
    userScrolling.current = false;
    setFollowing(false);
  }, [setFollowing]);

  return { containerRef, isFollowingLatest, followLatest, pauseFollowing };
}

export function useAgentScroll({ isAgentMode, agentMessages, agentScrollToBottomKey }: UseAgentScrollArgs) {
  const agentMessagesEndRef = useRef<HTMLDivElement>(null);
  const scroll = useFollowLatestScroll({
    enabled: isAgentMode,
    resetKey: String(agentScrollToBottomKey),
    contentVersion: agentMessages,
  });
  return {
    agentMessagesRef: scroll.containerRef,
    agentMessagesEndRef,
    agentIsFollowingLatest: scroll.isFollowingLatest,
    followAgentMessagesToLatest: scroll.followLatest,
    pauseAgentMessagesFollowing: scroll.pauseFollowing,
  };
}
