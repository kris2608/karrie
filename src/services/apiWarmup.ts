import { useEffect } from "react";
import { vision } from "./vision/client";

export const API_WARM_RULES = {
  /** The free API sleeps after about 15 minutes idle; ping sooner while Karrie is open. */
  intervalMs: 10 * 60 * 1000,
};

/**
 * Starts warming as soon as the app is visible, and again when the user comes back or every
 * ten minutes, so a barcode scan does not wait for a sleeping Render instance.
 */
export function useApiWarmup() {
  useEffect(() => {
    const warm = () => {
      if (document.visibilityState === "visible") vision.warmUp();
    };
    warm();
    const timer = window.setInterval(warm, API_WARM_RULES.intervalMs);
    document.addEventListener("visibilitychange", warm);
    window.addEventListener("online", warm);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", warm);
      window.removeEventListener("online", warm);
    };
  }, []);
}
