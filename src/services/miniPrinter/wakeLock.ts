export type PrintScreenWakeLockSentinel = {
  release: () => Promise<void>;
};

type WakeLockNavigator = Navigator & {
  wakeLock?: {
    request?: (type: "screen") => Promise<PrintScreenWakeLockSentinel>;
  };
};

/** Ask the browser to keep the screen on. Missing or denied Wake Lock is ignored. */
export async function acquirePrintScreenWakeLock(): Promise<PrintScreenWakeLockSentinel | null> {
  try {
    const wakeLock = typeof navigator === "undefined" ? undefined : (navigator as WakeLockNavigator).wakeLock;
    const request = wakeLock?.request;
    if (typeof request !== "function") return null;
    return (await request.call(wakeLock, "screen")) ?? null;
  } catch {
    return null;
  }
}

export async function releasePrintScreenWakeLock(sentinel: PrintScreenWakeLockSentinel | null): Promise<void> {
  if (!sentinel) return;
  try {
    await sentinel.release();
  } catch {
    // The browser may already have dropped the lock.
  }
}

/** Hold a screen wake lock for the duration of a print job, then always release it. */
export async function withPrintScreenWakeLock<T>(run: () => Promise<T>): Promise<T> {
  let sentinel: PrintScreenWakeLockSentinel | null = null;
  try {
    sentinel = await acquirePrintScreenWakeLock();
    return await run();
  } finally {
    await releasePrintScreenWakeLock(sentinel);
  }
}
