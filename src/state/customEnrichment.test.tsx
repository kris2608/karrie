/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IllustrationOutcome } from "../services/customProducts/client";
import { ILLUSTRATION_RETRY, useCustomEnrichment } from "./customEnrichment";
import { initialState, reducer, type Action, type AppState } from "./reducer";

const illustration = vi.fn<(name: string) => Promise<IllustrationOutcome>>();
const normalize = vi.fn();
const online = vi.fn(() => true);
const savePhoto = vi.fn(async () => "drawing-1");

vi.mock("../services/customProducts/client", async () => {
  const actual = await vi.importActual<typeof import("../services/customProducts/client")>("../services/customProducts/client");
  return {
    ...actual,
    customProducts: {
      illustration: (name: string) => illustration(name),
      normalize: (...args: unknown[]) => normalize(...args),
      online: () => online(),
    },
  };
});

vi.mock("../storage/nameImages", () => ({
  nameImages: {
    request: vi.fn(),
    status: () => "none" as const,
    value: () => null,
    subscribe: () => () => undefined,
    version: () => 0,
  },
  useNameImagesVersion: () => 0,
}));

vi.mock("../storage/photos", () => ({
  savePhoto: (...args: unknown[]) => savePhoto(...args),
}));

vi.mock("../features/photo/imageProcessing", () => ({
  decodePhoto: async (blob: Blob) => blob,
  releasePhoto: () => undefined,
}));

const NAMES = ["walnoten", "komijn", "rozijnen", "kaneel", "gember"];

function pendingDrawings(names: string[]): AppState {
  let state = initialState;
  for (const name of names) state = reducer(state, { type: "add-custom", name, itemId: crypto.randomUUID() });
  for (const item of state.mine) {
    state = reducer(state, {
      type: "enrich-custom",
      productId: item.productId,
      result: { displayName: item.name, canonicalName: item.canonicalName ?? item.name, category: item.category },
      illustrations: true,
    });
  }
  return state;
}

describe("useCustomEnrichment drawings", () => {
  beforeEach(() => {
    illustration.mockReset();
    normalize.mockReset();
    online.mockReset();
    online.mockReturnValue(true);
    savePhoto.mockReset();
    savePhoto.mockResolvedValue("drawing-1");
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("drains 3+ pending drawings through a max-2 queue in one session", async () => {
    const waiting: Array<(outcome: IllustrationOutcome) => void> = [];
    let inFlight = 0;
    let maxInFlight = 0;
    illustration.mockImplementation(() => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      return new Promise<IllustrationOutcome>((resolve) => {
        waiting.push((outcome) => {
          inFlight -= 1;
          resolve(outcome);
        });
      });
    });

    const drawing = { status: "ok" as const, image: new Blob(["drawing"], { type: "image/webp" }) };
    const dispatch = vi.fn<(action: Action) => void>();
    renderHook(() => useCustomEnrichment(pendingDrawings(NAMES), dispatch, true));

    await waitFor(() => expect(illustration).toHaveBeenCalledTimes(2));
    expect(waiting).toHaveLength(2);
    expect(maxInFlight).toBe(2);

    for (let done = 1; done <= NAMES.length; done += 1) {
      waiting.shift()!(drawing);
      await waitFor(() => expect(dispatch.mock.calls.filter(([action]) => action.type === "set-illustration")).toHaveLength(done));
      if (done < NAMES.length) {
        await waitFor(() => expect(illustration).toHaveBeenCalledTimes(Math.min(NAMES.length, done + 2)));
        expect(maxInFlight).toBe(2);
      }
    }

    expect(illustration).toHaveBeenCalledTimes(NAMES.length);
    expect(maxInFlight).toBe(2);
  });

  it("retries a 503 busy drawing after backoff and keeps 404 as no drawing", async () => {
    vi.useFakeTimers();
    illustration.mockResolvedValueOnce({ status: "busy" }).mockResolvedValueOnce({ status: "ok", image: new Blob(["drawing"], { type: "image/webp" }) });
    const state = pendingDrawings(["walnoten"]);
    const dispatch = vi.fn<(action: Action) => void>();
    renderHook(() => useCustomEnrichment(state, dispatch, true));

    await act(async () => {
      await Promise.resolve();
    });
    expect(illustration).toHaveBeenCalledTimes(1);
    expect(dispatch).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ILLUSTRATION_RETRY.busyBackoffMs);
    });
    expect(illustration).toHaveBeenCalledTimes(2);
    await act(async () => {
      await Promise.resolve();
    });
    expect(dispatch).toHaveBeenCalledWith({ type: "set-illustration", productId: "custom:walnoot", illustrationId: "drawing-1" });

    illustration.mockReset();
    illustration.mockResolvedValue({ status: "none" });
    const noneDispatch = vi.fn<(action: Action) => void>();
    renderHook(() => useCustomEnrichment(pendingDrawings(["komijn"]), noneDispatch, true));
    await act(async () => {
      await Promise.resolve();
    });
    expect(noneDispatch).toHaveBeenCalledWith({ type: "set-illustration", productId: "custom:komijn", illustrationId: null });
  });

  it("stops retrying 503 busy after the max retry cap", async () => {
    vi.useFakeTimers();
    illustration.mockResolvedValue({ status: "busy" });
    const dispatch = vi.fn<(action: Action) => void>();
    renderHook(() => useCustomEnrichment(pendingDrawings(["walnoten"]), dispatch, true));

    await act(async () => {
      await Promise.resolve();
    });
    expect(illustration).toHaveBeenCalledTimes(1);

    let waited = 0;
    for (let attempt = 0; attempt < ILLUSTRATION_RETRY.busyRetries; attempt += 1) {
      waited += ILLUSTRATION_RETRY.busyBackoffMs * 2 ** attempt;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ILLUSTRATION_RETRY.busyBackoffMs * 2 ** attempt);
      });
    }
    expect(illustration).toHaveBeenCalledTimes(1 + ILLUSTRATION_RETRY.busyRetries);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(waited * 2);
    });
    expect(illustration).toHaveBeenCalledTimes(1 + ILLUSTRATION_RETRY.busyRetries);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("stops a busy retry when the hook unmounts", async () => {
    vi.useFakeTimers();
    illustration.mockResolvedValue({ status: "busy" });
    const { unmount } = renderHook(() => useCustomEnrichment(pendingDrawings(["walnoten"]), vi.fn(), true));

    await act(async () => {
      await Promise.resolve();
    });
    expect(illustration).toHaveBeenCalledTimes(1);
    unmount();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ILLUSTRATION_RETRY.busyBackoffMs * 16);
    });
    expect(illustration).toHaveBeenCalledTimes(1);
  });

  it("stops a busy retry while offline and asks again when the device comes back", async () => {
    vi.useFakeTimers();
    illustration.mockResolvedValueOnce({ status: "busy" }).mockResolvedValue({ status: "ok", image: new Blob(["drawing"], { type: "image/webp" }) });
    const dispatch = vi.fn<(action: Action) => void>();
    renderHook(() => useCustomEnrichment(pendingDrawings(["walnoten"]), dispatch, true));

    await act(async () => {
      await Promise.resolve();
    });
    expect(illustration).toHaveBeenCalledTimes(1);

    online.mockReturnValue(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ILLUSTRATION_RETRY.busyBackoffMs);
    });
    expect(illustration).toHaveBeenCalledTimes(1);

    online.mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(illustration).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith({ type: "set-illustration", productId: "custom:walnoot", illustrationId: "drawing-1" });
  });
});
