/** A lookup that timed out or got a 502 (a waking server, a busy upstream) is tried once more shortly after. */
export const QUICK_RETRY_MS = 3_000;
const RETRYABLE = new Set(["timeout", "unavailable", "http-502"]);

export async function withQuickRetry<T extends { status: string; code?: string }>(run: () => Promise<T>, delayMs = QUICK_RETRY_MS): Promise<T> {
  const first = await run();
  if (first.status !== "error" || !first.code || !RETRYABLE.has(first.code)) return first;
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  return run();
}
