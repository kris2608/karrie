/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { acquirePrintScreenWakeLock, withPrintScreenWakeLock } from "./wakeLock";

function mockSentinel() {
  return {
    release: vi.fn(async () => undefined),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("print screen wake lock", () => {
  it("acquires a screen lock for the job and releases it afterwards", async () => {
    const sentinel = mockSentinel();
    const request = vi.fn(async () => sentinel);
    vi.stubGlobal("navigator", { wakeLock: { request } });

    const result = await withPrintScreenWakeLock(async () => {
      expect(request).toHaveBeenCalledWith("screen");
      expect(sentinel.release).not.toHaveBeenCalled();
      return "printed";
    });

    expect(result).toBe("printed");
    expect(request).toHaveBeenCalledTimes(1);
    expect(sentinel.release).toHaveBeenCalledTimes(1);
  });

  it("releases the lock when the print job throws", async () => {
    const sentinel = mockSentinel();
    vi.stubGlobal("navigator", { wakeLock: { request: vi.fn(async () => sentinel) } });

    await expect(
      withPrintScreenWakeLock(async () => {
        throw new Error("BLE write failed");
      }),
    ).rejects.toThrow("BLE write failed");
    expect(sentinel.release).toHaveBeenCalledTimes(1);
  });

  it("no-ops when navigator.wakeLock is absent", async () => {
    vi.stubGlobal("navigator", {});
    await expect(acquirePrintScreenWakeLock()).resolves.toBeNull();
    await expect(withPrintScreenWakeLock(async () => "ok")).resolves.toBe("ok");
  });

  it("ignores a denied wake lock request and still runs the job", async () => {
    vi.stubGlobal("navigator", {
      wakeLock: {
        request: vi.fn(async () => {
          throw new DOMException("Wake Lock permission denied", "NotAllowedError");
        }),
      },
    });
    await expect(withPrintScreenWakeLock(async () => "printed")).resolves.toBe("printed");
  });
});
