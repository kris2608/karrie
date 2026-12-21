import { describe, expect, it, vi } from "vitest";
import { applyContinuousFocus } from "./useCamera";

function fakeTrack(capabilities: MediaTrackCapabilities | undefined, apply = vi.fn(async () => undefined)) {
  return {
    getCapabilities: capabilities === undefined ? undefined : () => capabilities,
    applyConstraints: apply,
  } as unknown as MediaStreamTrack;
}

describe("continuous camera focus", () => {
  it("asks for continuous autofocus when the track supports it", async () => {
    const apply = vi.fn(async () => undefined);
    await applyContinuousFocus(fakeTrack({ focusMode: ["continuous", "manual"] } as MediaTrackCapabilities, apply));
    expect(apply).toHaveBeenCalledWith({ advanced: [{ focusMode: "continuous" }] });
  });

  it("does nothing when capabilities are missing or continuous focus is unsupported", async () => {
    const apply = vi.fn(async () => undefined);
    await applyContinuousFocus(fakeTrack(undefined, apply));
    await applyContinuousFocus(fakeTrack({} as MediaTrackCapabilities, apply));
    expect(apply).not.toHaveBeenCalled();
  });

  it("never throws when applying the constraint fails", async () => {
    const apply = vi.fn(async () => {
      throw new Error("unsupported");
    });
    await expect(applyContinuousFocus(fakeTrack({ focusMode: ["continuous"] } as MediaTrackCapabilities, apply))).resolves.toBeUndefined();
  });
});
