import { registerSW } from "virtual:pwa-register";
import {
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_CHECK_THROTTLE_MS,
  createThrottled,
  markUpdateReload,
  shouldSkipReload,
} from "./updatePolicy";

type ReadyListener = () => void;

/** Result of a parent-triggered update check. */
export type PwaUpdateCheckResult = "ready" | "current" | "unavailable";

const listeners = new Set<ReadyListener>();
let ready = false;
let started = false;
let applying = false;
let apply: (() => Promise<void>) | null = null;
let registration: ServiceWorkerRegistration | null = null;

/** How long a manual check waits for a newly found worker to finish installing. */
export const MANUAL_INSTALL_WAIT_MS = 2_500;
/** After `registration.update()`, wait this long for `updatefound` before deciding nothing is incoming. */
export const MANUAL_UPDATEFOUND_WAIT_MS = 800;

export function subscribeUpdateReady(listener: ReadyListener): () => void {
  listeners.add(listener);
  if (isUpdateReady()) listener();
  return () => listeners.delete(listener);
}

/** True when a waiting worker is ready to take over, even if `onNeedRefresh` has not fired yet. */
export function isUpdateReady(): boolean {
  if (ready) return true;
  return Boolean(registration?.waiting);
}

function markReady(): void {
  ready = true;
  for (const listener of listeners) listener();
}

/**
 * Asks the waiting worker to take over, then reloads once it controls the page.
 * Cache Storage and IndexedDB stay: voice clips and the mute setting live there.
 * Loop protection stays in `shouldSkipReload`, including for a parent-tapped apply.
 */
export async function applyPendingUpdate(now = Date.now()): Promise<void> {
  if (applying || !apply) return;
  const buildId = import.meta.env.VITE_APP_BUILD;
  if (shouldSkipReload(sessionStorage, now, buildId)) return;
  applying = true;
  markUpdateReload(sessionStorage, now, buildId);
  try {
    await apply();
    await waitForController(4_000);
    window.location.reload();
  } catch {
    applying = false;
  }
}

/**
 * Unthrottled parent check: asks the worker for a newer `/sw.js`, then waits briefly
 * for any installing worker to reach `installed`/`waiting`.
 */
export async function checkForPwaUpdate(): Promise<PwaUpdateCheckResult> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return "unavailable";

  const reg = registration ?? (await navigator.serviceWorker.getRegistration()) ?? null;
  if (!reg) return "unavailable";
  registration = reg;

  if (reg.waiting) {
    markReady();
    return "ready";
  }

  try {
    await reg.update();
  } catch {
    // Offline or a failed fetch: still inspect whatever worker is already present.
  }

  await waitForIncomingWorker(reg, MANUAL_INSTALL_WAIT_MS);

  if (reg.waiting || ready) {
    markReady();
    return "ready";
  }
  return "current";
}

function waitForController(ms: number): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, ms);
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

async function waitForIncomingWorker(reg: ServiceWorkerRegistration, ms: number): Promise<void> {
  if (reg.installing) {
    await waitUntilSettled(reg.installing, ms);
    return;
  }
  if (reg.waiting) return;

  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(() => {
      reg.removeEventListener("updatefound", onFound);
      resolve();
    }, Math.min(ms, MANUAL_UPDATEFOUND_WAIT_MS));

    const onFound = () => {
      window.clearTimeout(timer);
      reg.removeEventListener("updatefound", onFound);
      const worker = reg.installing;
      if (!worker) {
        resolve();
        return;
      }
      void waitUntilSettled(worker, ms).then(resolve);
    };

    reg.addEventListener("updatefound", onFound);
  });
}

function waitUntilSettled(worker: ServiceWorker, ms: number): Promise<void> {
  if (isSettled(worker.state)) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      worker.removeEventListener("statechange", onChange);
      resolve();
    }, ms);
    const onChange = () => {
      if (!isSettled(worker.state)) return;
      window.clearTimeout(timer);
      worker.removeEventListener("statechange", onChange);
      resolve();
    };
    worker.addEventListener("statechange", onChange);
  });
}

function isSettled(state: ServiceWorkerState): boolean {
  return state === "installed" || state === "activated" || state === "redundant";
}

export function startPwaUpdates(): void {
  if (started || typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  started = true;

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      markReady();
    },
    onNeedReload() {
      // Another tab may already have activated the worker. Reload stays on the safe-moment path.
      markReady();
    },
    onRegisteredSW(_url, nextRegistration) {
      if (!nextRegistration) return;
      registration = nextRegistration;
      if (nextRegistration.waiting) markReady();
      const check = createThrottled(UPDATE_CHECK_THROTTLE_MS, () => Date.now(), () => {
        void nextRegistration.update().catch(() => undefined);
      });
      const onVisible = () => {
        if (document.visibilityState === "visible") check();
      };
      check();
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("focus", check);
      window.addEventListener("pageshow", check);
      window.setInterval(check, UPDATE_CHECK_INTERVAL_MS);
    },
    onRegisterError() {
      // Local dev does not serve a worker. A failed register stays quiet.
    },
  });

  apply = () => updateSW(true);
}
