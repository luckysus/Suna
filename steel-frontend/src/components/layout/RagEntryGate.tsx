import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import LoginPage from "../../LoginPage";
import ModeSelectPage from "../../ModeSelectPage";
import AboutPage from "../../pages/AboutPage";
import HomePage from "../../pages/HomePage";
import LegalPage from "../../pages/LegalPage";
import type { AppMode } from "../../types/rag";
import type { AuthUserInfo } from "../../LoginPage";

type EntryAuthView = "home" | "about" | "login" | "register" | "terms" | "privacy";

function readEntryAuthView(): EntryAuthView {
  if (typeof window === "undefined") return "home";
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  if (params.get("token") || path.endsWith("/reset-password")) {
    return "login";
  }
  if (path === "/about") return "about";
  if (path === "/terms") return "terms";
  if (path === "/privacy") return "privacy";
  if (path === "/register") return "register";
  if (path === "/login") return "login";
  return "home";
}

function viewPath(view: EntryAuthView): string {
  if (view === "about") return "/about";
  if (view === "terms") return "/terms";
  if (view === "privacy") return "/privacy";
  if (view === "login") return "/login";
  if (view === "register") return "/register";
  return "/";
}

type RagEntryGateProps = {
  authChecked: boolean;
  authError?: string;
  onRetryAuth?: () => void;
  isAuthenticated: boolean;
  appMode: AppMode;
  authClient?: "web";
  onLogin: (user?: AuthUserInfo) => void;
  onSelectRetrieval: () => void;
  onSelectAgent: () => void;
  onLogout: () => void;
};

export default function RagEntryGate({
  authChecked,
  authError, onRetryAuth,
  isAuthenticated,
  appMode,
  authClient = "web",
  onLogin,
  onSelectRetrieval,
  onSelectAgent,
  onLogout,
}: RagEntryGateProps) {
  const [entryView, setEntryView] = useState<EntryAuthView>(readEntryAuthView);

  useEffect(() => {
    const syncFromLocation = () => setEntryView(readEntryAuthView());
    window.addEventListener("popstate", syncFromLocation);
    return () => window.removeEventListener("popstate", syncFromLocation);
  }, []);

  const navigateEntry = useCallback((nextView: EntryAuthView, replace = false, hash = "") => {
    if (typeof window !== "undefined") {
      const targetUrl = `${viewPath(nextView)}${hash}`;
      const currentUrl = `${window.location.pathname.toLowerCase()}${window.location.hash}`;
      if (currentUrl !== targetUrl || window.location.search) {
        window.history[replace ? "replaceState" : "pushState"](window.history.state, "", targetUrl);
      }
      if (!replace && !hash) {
        window.scrollTo({ top: 0 });
      }
    }
    setEntryView(nextView);
  }, []);

  if (!authChecked) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-[var(--app-bg)] text-[var(--app-text-muted)]">
        {authError ? <>
          <p role="alert" aria-live="polite">{authError}</p>
          <button type="button" onClick={onRetryAuth} className="rounded-lg border border-[var(--app-border)] px-4 py-2 text-sm hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]">重新连接</button>
        </> : <div role="status" aria-live="polite" className="flex items-center"><Loader2 size={22} className="mr-2 animate-spin motion-reduce:animate-none" aria-hidden="true" />正在验证登录状态…</div>}
      </div>
    );
  }

  if (!isAuthenticated) {
    if (entryView === "home") {
      return (
        <HomePage
          onLogin={() => navigateEntry("login")}
          onRegister={() => navigateEntry("register")}
          onNavigateAbout={() => navigateEntry("about")}
        />
      );
    }
    if (entryView === "about") {
      return (
        <AboutPage
          onLogin={() => navigateEntry("login")}
          onRegister={() => navigateEntry("register")}
          onNavigateHome={(hash = "") => navigateEntry("home", false, hash)}
        />
      );
    }
    if (entryView === "terms" || entryView === "privacy") {
      return <LegalPage doc={entryView} />;
    }
    return (
      <LoginPage
        authClient={authClient}
        initialMode={entryView}
        onModeChange={(nextMode) => {
          if (nextMode === "register") navigateEntry("register", true);
          else if (nextMode === "login") navigateEntry("login", true);
        }}
        onLogin={(user) => {
          if (typeof window !== "undefined") {
            const path = window.location.pathname.toLowerCase();
            if (path === "/login" || path === "/register" || path === "/about") {
              window.history.replaceState(window.history.state, "", "/");
            }
          }
          onLogin(user);
        }}
      />
    );
  }

  if (appMode === "select") {
    return (
      <ModeSelectPage
        onSelectRetrieval={onSelectRetrieval}
        onSelectAgent={onSelectAgent}
        onLogout={onLogout}
      />
    );
  }

  return null;
}
