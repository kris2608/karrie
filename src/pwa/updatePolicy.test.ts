/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import {
  RELOAD_GUARD_MS,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_CHECK_THROTTLE_MS,
  UPDATE_NOTICE,
  canApplyAppUpdate,
  createThrottled,
  hasBlockingOverlay,
  markUpdateReload,
  shouldSkipReload,
  takeUpdateNotice,
  type UpdateStorage,
} from "./updatePolicy";

function memory(): UpdateStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe("canApplyAppUpdate", () => {
  it("reloads on the home and shared-list screens", () => {
    for (const path of ["/", "/l/abc", "/s/abc"]) {
      expect(canApplyAppUpdate({ path })).toBe(true);
    }
  });

  it("reloads on the grocery list and waits in the shop, while adding, and on the done screen", () => {
    expect(canApplyAppUpdate({ path: "/controleren" })).toBe(true);
    expect(canApplyAppUpdate({ path: "/controleren?edit=1" })).toBe(true);
    expect(canApplyAppUpdate({ path: "/winkel" })).toBe(false);
    expect(canApplyAppUpdate({ path: "/toevoegen" })).toBe(false);
    expect(canApplyAppUpdate({ path: "/klaar" })).toBe(false);
    expect(canApplyAppUpdate({ path: "/klaar?sticker=1" })).toBe(false);
  });

  it("waits while a dialog, sheet, or camera is open", () => {
    expect(canApplyAppUpdate({ path: "/", overlayOpen: true })).toBe(false);
    expect(canApplyAppUpdate({ path: "/controleren", overlayOpen: true })).toBe(false);
    expect(canApplyAppUpdate({ path: "/", overlayOpen: false })).toBe(true);
  });
});

describe("hasBlockingOverlay", () => {
  it("spots sheets, cameras, and other modal layers", () => {
    const root = document.implementation.createHTMLDocument("karrie");
    expect(hasBlockingOverlay(root)).toBe(false);

    const sheet = root.createElement("div");
    sheet.setAttribute("role", "dialog");
    root.body.append(sheet);
    expect(hasBlockingOverlay(root)).toBe(true);
    sheet.remove();

    const camera = root.createElement("div");
    camera.className = "scanner camera";
    root.body.append(camera);
    expect(hasBlockingOverlay(root)).toBe(true);
  });
});

describe("reload guard", () => {
  it("shows the notice once and will not reload the same build again", () => {
    const storage = memory();
    markUpdateReload(storage, 1_000, "build-a");
    expect(takeUpdateNotice(storage)).toBe(UPDATE_NOTICE);
    expect(takeUpdateNotice(storage)).toBeNull();
    expect(shouldSkipReload(storage, 1_000 + RELOAD_GUARD_MS + 1, "build-a")).toBe(true);
  });

  it("does not treat a missing reload stamp as time zero", () => {
    const storage = memory();
    expect(shouldSkipReload(storage, 5_000, "build-a")).toBe(false);
  });

  it("allows a later build in the same session after the guard window", () => {
    const storage = memory();
    markUpdateReload(storage, 1_000, "build-a");
    expect(shouldSkipReload(storage, 1_000 + 1_000, "build-b")).toBe(true);
    expect(shouldSkipReload(storage, 1_000 + RELOAD_GUARD_MS, "build-b")).toBe(false);
  });

  it("checks often enough to matter", () => {
    expect(UPDATE_CHECK_INTERVAL_MS).toBeGreaterThanOrEqual(30 * 60 * 1000);
    expect(UPDATE_CHECK_INTERVAL_MS).toBeLessThanOrEqual(60 * 60 * 1000);
    expect(UPDATE_CHECK_THROTTLE_MS).toBeGreaterThan(0);
  });
});

describe("createThrottled", () => {
  it("runs the first call and drops a second one inside the window", () => {
    let now = 0;
    const calls: number[] = [];
    const check = createThrottled(5_000, () => now, () => calls.push(now));
    check();
    now = 4_000;
    check();
    now = 5_000;
    check();
    expect(calls).toEqual([0, 5_000]);
  });
});
