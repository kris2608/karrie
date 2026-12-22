/** While the app stays open, look for a new service worker about once an hour. */
export const UPDATE_CHECK_INTERVAL_MS = 45 * 60 * 1000;

/** visibilitychange and focus often fire together; one check covers both. */
export const UPDATE_CHECK_THROTTLE_MS = 5_000;

/** A reload that did not change the build must not immediately reload again. */
export const RELOAD_GUARD_MS = 15_000;

const RELOAD_AT = "karrie-pwa-reload-at";
const ATTEMPT_BUILD = "karrie-pwa-reload-build";
const NOTICE = "karrie-pwa-updated";

export const UPDATE_NOTICE = "Nieuwe versie geladen";

export interface UpdateStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Automatic reloads stay on quiet screens: Home and the grocery list.
 * Shop, add/scan, camera, and any open dialog or sheet wait.
 */
export function canApplyAppUpdate(input: { path: string; overlayOpen?: boolean }): boolean {
  if (input.overlayOpen) return false;
  const path = normalizePath(input.path);
  if (isHome(path)) return true;
  return path === "/controleren";
}

/** Sheets, camera, and other modal layers must finish before an automatic reload. */
export function hasBlockingOverlay(root: ParentNode = document): boolean {
  return Boolean(root.querySelector('[role="dialog"], [aria-modal="true"], .scanner.camera'));
}

export function markUpdateReload(storage: UpdateStorage, now: number, buildId: string): void {
  storage.setItem(RELOAD_AT, String(now));
  storage.setItem(ATTEMPT_BUILD, buildId);
  storage.setItem(NOTICE, "1");
}

export function shouldSkipReload(storage: UpdateStorage, now: number, buildId: string): boolean {
  const raw = storage.getItem(RELOAD_AT);
  if (raw != null) {
    const at = Number(raw);
    if (Number.isFinite(at) && Math.abs(now - at) < RELOAD_GUARD_MS) return true;
  }
  return storage.getItem(ATTEMPT_BUILD) === buildId;
}

export function takeUpdateNotice(storage: UpdateStorage): string | null {
  if (storage.getItem(NOTICE) !== "1") return null;
  storage.removeItem(NOTICE);
  return UPDATE_NOTICE;
}

export function createThrottled(intervalMs: number, now: () => number, run: () => void): () => void {
  let last = Number.NEGATIVE_INFINITY;
  return () => {
    const t = now();
    if (t - last < intervalMs) return;
    last = t;
    run();
  };
}

function isHome(path: string): boolean {
  return path === "/" || path.startsWith("/l/") || path === "/l" || path.startsWith("/s/") || path === "/s";
}

function normalizePath(path: string): string {
  const bare = path.split("?")[0]?.split("#")[0] ?? "/";
  if (bare.length > 1 && bare.endsWith("/")) return bare.slice(0, -1);
  return bare || "/";
}
