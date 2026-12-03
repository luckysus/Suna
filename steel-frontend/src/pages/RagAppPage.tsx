import { useEffect } from "react";
import RagEntryGate from "../components/layout/RagEntryGate";
import RagAppShell from "../components/layout/RagAppShell";
import { Announcement, MaintenancePage } from "../components/layout/PlatformNotices";
import LegalPage from "./LegalPage";
import usePlatformSite from "../hooks/usePlatformSite";
import { useRagAppController } from "../hooks/useRagAppController";

export default function RagAppPage() {
  const site = usePlatformSite();
  const { shouldShowEntryGate, entryGateProps, shellProps } = useRagAppController();

  useEffect(() => {
    if (shouldShowEntryGate || typeof window === "undefined") return;
    const path = window.location.pathname.toLowerCase();
    if (path === "/login" || path === "/register" || path === "/about") {
      window.history.replaceState(window.history.state, "", "/");
    }
  }, [shouldShowEntryGate]);

  if (site?.maintenance) {
    return <MaintenancePage site={site} />;
  }

  // Legal documents are standalone pages so links can open in a new tab.
  const legalPath = window.location.pathname.toLowerCase();
  if (legalPath === "/terms" || legalPath === "/privacy") {
    return <LegalPage doc={legalPath === "/terms" ? "terms" : "privacy"} />;
  }

  return (
    <>
      <Announcement key={site?.announcement || ""} site={site} />
      {shouldShowEntryGate ? <RagEntryGate {...entryGateProps} /> : <RagAppShell {...shellProps} />}
    </>
  );
}
