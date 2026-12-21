import type { AnalyticsRetailer } from "../domain/retailers";
import type { CategoryId } from "../domain/types";

export type AddMethod = "catalog" | "manual" | "paste" | "photo" | "barcode" | "saved" | "custom";
/** Provenance for recognition / barcode events. `cache` kept for historical continuity with older dashboards. */
export type RecognitionSource =
  | "openai"
  | "open_food_facts"
  | "web_search"
  | "cache"
  | "device_cache"
  | "server_cache"
  | "postgres"
  | "prijsprofeet"
  | "my_products";
export type BarcodeLookupSource = Exclude<RecognitionSource, "openai" | "cache">;
export type BarcodeLookupOutcome = "success" | "not_found" | "error" | "offline" | "rate_limited";
export type ReturnBucket = "1" | "2-7" | "8-30" | "31+";
export type ScannerOutcome = "success" | "not_found" | "error" | "offline";
/** Aggregated photo recognition shape; never product names or EANs. */
export type PhotoRecognitionOutcome = "single" | "multiple" | "uncertain" | "none" | "error";
export type RecognitionChooserAction = "shown" | "selected" | "corrected" | "manual";
export type LatencyBucket = "0-2s" | "2-5s" | "5-15s" | "15s+";
export type OnboardingAction = "start" | "skip" | "dismiss";
export type FeedbackSource = "settings" | "completed";
export type BonusKind = "healthier" | "guess" | "color" | "drag";
export type SharedListOpenOutcome = "preview" | "expired" | "invalid" | "network_error";
export type ProductImageSource = "store" | "name" | "reference" | "private_label";
export type ProductImageOutcome = "found" | "not_found" | "error";
export type StorageOperation = "load" | "save" | "photo";
export type StorageFailureReason = "unavailable" | "read_failed" | "write_failed" | "quota";

/** Only fixed names, fixed values and counts: never product names, EANs, list names or photos. */
export type AnalyticsEvent =
  | { name: "shopping_list_created" }
  | { name: "product_added"; data: { method: AddMethod; category: CategoryId } }
  | { name: "product_recognized"; data: { method: "photo" | "barcode"; source: RecognitionSource } }
  | { name: "photo_recognition_outcome"; data: { outcome: PhotoRecognitionOutcome; candidate_count: number; latency_bucket: LatencyBucket } }
  | { name: "recognition_chooser"; data: { action: RecognitionChooserAction; candidate_count: number } }
  | { name: "barcode_lookup_result"; data: { source: BarcodeLookupSource; outcome: BarcodeLookupOutcome; latency_bucket: LatencyBucket } }
  | { name: "adventure_started"; data: { item_count: number; mode?: "practice"; utm_source?: string; utm_medium?: string; utm_campaign?: string } }
  | { name: "adventure_first_item_found"; data: { item_count: number } }
  | { name: "adventure_start_clicked"; data: { from: "review" | "lists" | "home" } }
  | { name: "product_image_shown"; data: { kind: "photo" | "drawing" | "tile" | "stock_drawing" | "pending" } }
  | { name: "adventure_resumed"; data: { phase: "draft" | "shopping" } }
  | { name: "adventure_completed"; data: { item_count: number; completed_missions: number } }
  | { name: "bonus_offered"; data: { kind: BonusKind } }
  | { name: "bonus_skipped"; data: { kind: BonusKind } }
  | { name: "bonus_mission_completed"; data: { choice: "alternative" | "original" } }
  | { name: "bonus_play_completed"; data: { kind: "guess" | "color" | "drag" } }
  | { name: "offer_opened"; data: { retailer: AnalyticsRetailer; match_type: "exact" | "likely" } }
  | { name: "store_selected"; data: { retailer: AnalyticsRetailer } }
  | { name: "app_first_open" }
  | { name: "first_home_viewed" }
  | { name: "shopping_list_reviewed" }
  | { name: "first_list_saved" }
  | {
      name: "new_adventure_clicked";
      data?: { entry?: "first" | "return"; utm_source?: string; utm_medium?: string; utm_campaign?: string };
    }
  | {
      name: "landing_view";
      data: { page: string; utm_source?: string; utm_medium?: string; utm_campaign?: string };
    }
  | {
      name: "landing_cta_clicked";
      data: { page: string; placement: string; utm_source?: string; utm_medium?: string; utm_campaign?: string };
    }
  | { name: "onboarding_opened" }
  | { name: "onboarding_finished"; data: { action: OnboardingAction } }
  | { name: "first_list_created" }
  | { name: "first_adventure_started" }
  | { name: "first_adventure_completed" }
  | { name: "app_returned"; data: { days_since_last_open: ReturnBucket } }
  | { name: "shopping_list_saved"; data: { action: "new" | "updated" } }
  | { name: "saved_list_reopened" }
  | { name: "scanner_opened" }
  | { name: "scanner_result"; data: { method: "barcode" | "photo"; outcome: ScannerOutcome } }
  | { name: "share_completed"; data: { method: "native" | "copied" } }
  | { name: "shopping_list_share_opened" }
  | { name: "shopping_list_shared"; data: { method: "native" | "copied" } }
  | { name: "shared_list_open_result"; data: { outcome: SharedListOpenOutcome } }
  | { name: "shared_list_imported"; data: { item_count: number; entry: "link" | "unknown" } }
  | { name: "product_image_result"; data: { source: ProductImageSource; outcome: ProductImageOutcome } }
  | { name: "storage_operation_failed"; data: { operation: StorageOperation; reason: StorageFailureReason } }
  | { name: "feedback_opened"; data: { source: FeedbackSource } }
  | { name: "sticker_book_opened" }
  | { name: "voice_opt_in"; data: { enabled: 0 | 1 } }
  | { name: "voice_muted" }
  | {
      name: "voice_playback_failed";
      data: {
        reason: "play" | "element" | "network" | "fetch";
        stage: "fetch" | "play";
        code?: string;
        platform?: "ios" | "android" | "other";
      };
    }
  | { name: "voice_fetch"; data: { source: string; ms: number; event?: string } }
  | { name: "voice_autoplay_reject"; data: { reason: string } }
  | {
      name: "voice_instruction";
      data: { phase: "started" | "completed" | "failed" | "retry"; event?: string; code?: string };
    };

export function latencyBucket(ms: number): LatencyBucket {
  if (ms < 2_000) return "0-2s";
  if (ms < 5_000) return "2-5s";
  if (ms < 15_000) return "5-15s";
  return "15s+";
}

export type Tracked = { event: AnalyticsEvent; once?: string };

/** Keys of events already sent in this page session; kept in memory only. */
const sent = new Set<string>();

type Queued = { event: AnalyticsEvent; once?: string; at: number };

const BUFFER_CAP = 20;
/** Allow slow production script load (defer + PWA) before dropping buffered events. */
const BUFFER_TTL_MS = 15_000;
const queue: Queued[] = [];
let flushTimer: ReturnType<typeof setTimeout> | undefined;

function invoke(umami: { track: (name: string, data?: Record<string, string | number>) => unknown }, event: AnalyticsEvent): boolean {
  try {
    const data = "data" in event ? event.data : undefined;
    const result =
      data && typeof data === "object"
        ? umami.track(event.name, data as Record<string, string | number>)
        : umami.track(event.name);
    if (result instanceof Promise) result.catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

function flushQueue(): void {
  const umami = typeof window === "undefined" ? undefined : window.umami;
  if (!umami || typeof umami.track !== "function") return;
  const now = Date.now();
  const pending = queue.splice(0, queue.length);
  for (const item of pending) {
    if (now - item.at > BUFFER_TTL_MS) continue;
    if (item.once !== undefined) {
      const key = `${item.event.name}|${item.once}`;
      if (sent.has(key)) continue;
      sent.add(key);
    }
    invoke(umami, item.event);
  }
}

function scheduleFlush(): void {
  if (flushTimer !== undefined) return;
  flushTimer = setTimeout(() => {
    flushTimer = undefined;
    flushQueue();
    if (queue.length) scheduleFlush();
  }, 250);
}

/**
 * Asks Umami to accept one event. Returns true only when the tracker accepted this invoke
 * (not when a once-key duplicate is skipped, and not when a Promise later rejects).
 * Brief in-memory buffer only until the tracker appears; never persists across sessions.
 */
export function trackEvent(event: AnalyticsEvent, once?: string): boolean {
  try {
    if (typeof window === "undefined") return false;
    const umami = window.umami;
    if (!umami || typeof umami.track !== "function") {
      if (queue.length >= BUFFER_CAP) queue.shift();
      queue.push({ event, once, at: Date.now() });
      scheduleFlush();
      return false;
    }
    flushQueue();
    if (once !== undefined) {
      const key = `${event.name}|${once}`;
      if (sent.has(key)) return false;
      sent.add(key);
    }
    return invoke(umami, event);
  } catch {
    // Analytics must never get in the way of the app.
    return false;
  }
}

/** True when this name+once was already accepted (or flushed) in this page session. */
export function hasTracked(name: string, once: string): boolean {
  return sent.has(`${name}|${once}`);
}

/** For tests only. */
export function resetTracking(): void {
  sent.clear();
  queue.length = 0;
  if (flushTimer !== undefined) {
    clearTimeout(flushTimer);
    flushTimer = undefined;
  }
}
