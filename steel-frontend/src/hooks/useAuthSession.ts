import { useCallback, useEffect, useState } from "react";
import type { AuthUserInfo } from "../LoginPage";
import { getAuthMe, logout } from "../services/auth";
import { writeCachedAvatarVersion } from "../services/user";

function readAvatarVersion(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value == null) return null;
  const version = Number(value);
  return Number.isFinite(version) ? version : null;
}

export function useAuthSession() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUserInfo | null>(null);
  const [authError, setAuthError] = useState("");
  const [checkAttempt, setCheckAttempt] = useState(0);
  const retryAuth = useCallback(() => setCheckAttempt(value => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    setAuthError("");
    async function checkAuth() {
      try {
        const json = await getAuthMe();
        if (!cancelled) {
          const authenticated = Boolean(json?.authenticated);
          const username = String(json?.username || "").trim();
          const avatarVersion = readAvatarVersion(json?.avatar_version);
          if (authenticated && username) writeCachedAvatarVersion(username, avatarVersion ?? null);
          setIsAuthenticated(authenticated);
          setAuthUser(authenticated ? {
            username,
            role: typeof json?.role === "string" ? json.role : undefined,
            email: typeof json?.email === "string" ? json.email : undefined,
            avatar_version: avatarVersion ?? null,
          } : null);
          setAuthChecked(true);
        }
      } catch {
        if (!cancelled) {
          setAuthError("暂时无法验证登录状态，请检查连接后重试。");
        }
      }
    }
    checkAuth();
    return () => {
      cancelled = true;
    };
  }, [checkAttempt]);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("steel-agent-auth");
    channel.onmessage = event => {
      if (event.data === "logout") {
        setIsAuthenticated(false);
        setAuthUser(null);
      } else if (event.data === "login") {
        setCheckAttempt(value => value + 1);
      }
    };
    return () => channel.close();
  }, []);

  const markLoggedIn = useCallback((user: AuthUserInfo | null | undefined) => {
    setIsAuthenticated(true);
    if (typeof BroadcastChannel !== "undefined") new BroadcastChannel("steel-agent-auth").postMessage("login");
    if (user?.username?.trim()) {
      writeCachedAvatarVersion(user.username, user.avatar_version ?? null);
      setAuthUser(user);
    }
  }, []);

  const logoutAuth = useCallback(async () => {
    try {
      await logout();
      setIsAuthenticated(false);
      setAuthUser(null);
      setAuthError("");
      if (typeof BroadcastChannel !== "undefined") new BroadcastChannel("steel-agent-auth").postMessage("logout");
    } catch {
      setAuthError("退出登录失败，请检查网络后重试");
    }
  }, []);

  return {
    isAuthenticated,
    authChecked,
    authError,
    retryAuth,
    authUser,
    markLoggedIn,
    logoutAuth,
  };
}
