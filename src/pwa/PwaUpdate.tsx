import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Toast, type Notice } from "../components/ui/Toast";
import { applyPendingUpdate, isUpdateReady, startPwaUpdates, subscribeUpdateReady } from "./register";
import { canApplyAppUpdate, hasBlockingOverlay, shouldSkipReload, takeUpdateNotice } from "./updatePolicy";

let startupNotice: Notice | null | undefined;

function readStartupNotice(): Notice | null {
  if (startupNotice !== undefined) return startupNotice;
  const text = takeUpdateNotice(sessionStorage);
  startupNotice = text ? { id: 1, text } : null;
  return startupNotice;
}

export function PwaUpdate() {
  const location = useLocation();
  const [ready, setReady] = useState(() => isUpdateReady());
  const [notice, setNotice] = useState<Notice | null>(readStartupNotice);
  const [overlayOpen, setOverlayOpen] = useState(() => (typeof document === "undefined" ? false : hasBlockingOverlay()));
  const [resumeTick, setResumeTick] = useState(0);

  useEffect(() => {
    startPwaUpdates();
    return subscribeUpdateReady(() => setReady(true));
  }, []);

  useEffect(() => {
    const syncOverlay = () => setOverlayOpen(hasBlockingOverlay());
    const observer = new MutationObserver(syncOverlay);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["role", "aria-modal", "class"],
    });
    const onResume = () => {
      syncOverlay();
      setResumeTick((tick) => tick + 1);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") onResume();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onResume);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onResume);
    };
  }, []);

  useEffect(() => {
    if (!ready && !isUpdateReady()) return;
    if (shouldSkipReload(sessionStorage, Date.now(), import.meta.env.VITE_APP_BUILD)) return;
    const safe = canApplyAppUpdate({
      path: location.pathname,
      overlayOpen,
    });
    if (!safe) return;
    void applyPendingUpdate();
  }, [ready, location.pathname, overlayOpen, resumeTick]);

  return <Toast notice={notice} onDismiss={() => setNotice(null)} />;
}
