import { useEffect, useState } from "react";
import { applyPendingUpdate, checkForPwaUpdate, isUpdateReady, subscribeUpdateReady } from "./register";

type ControlState = "idle" | "checking" | "ready" | "applying" | "current";

const CURRENT_HOLD_MS = 2_800;

/** Quiet parent control under the version line in Voor ouders. */
export function PwaUpdateControl() {
  const [state, setState] = useState<ControlState>(() => (isUpdateReady() ? "ready" : "idle"));

  useEffect(() => subscribeUpdateReady(() => setState((current) => (current === "applying" ? current : "ready"))), []);

  useEffect(() => {
    if (state !== "current") return;
    const timer = window.setTimeout(() => setState("idle"), CURRENT_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function applyNow(): Promise<void> {
    setState("applying");
    await applyPendingUpdate();
    setState(isUpdateReady() ? "ready" : "idle");
  }

  async function onCheck(): Promise<void> {
    if (state === "ready") {
      await applyNow();
      return;
    }
    if (state === "checking" || state === "applying") return;
    setState("checking");
    const result = await checkForPwaUpdate();
    if (result === "ready") {
      await applyNow();
      return;
    }
    setState("current");
  }

  if (state === "ready") {
    return (
      <button type="button" className="pwa-update-action" data-testid="pwa-update" onClick={() => void applyNow()}>
        Nu bijwerken
      </button>
    );
  }

  if (state === "applying") {
    return (
      <p className="pwa-update-status" data-testid="pwa-update-status">
        Bijwerken…
      </p>
    );
  }

  if (state === "current") {
    return (
      <p className="pwa-update-status" data-testid="pwa-update-status">
        Je gebruikt de nieuwste versie
      </p>
    );
  }

  return (
    <button
      type="button"
      className="pwa-update-check"
      data-testid="pwa-update"
      disabled={state === "checking"}
      onClick={() => void onCheck()}
    >
      Controleer op update
    </button>
  );
}
