/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScratchCard } from "./ScratchCard";

const playStickerSound = vi.fn();
const unlockAudio = vi.fn();

vi.mock("motion/react", async (original) => ({
  ...(await original<typeof import("motion/react")>()),
  useReducedMotion: () => false,
}));
vi.mock("../../feedback/sound", () => ({
  playStickerSound: (...args: unknown[]) => playStickerSound(...args),
  unlockAudio: (...args: unknown[]) => unlockAudio(...args),
}));

afterEach(() => {
  cleanup();
  playStickerSound.mockReset();
  unlockAudio.mockReset();
});

describe("ScratchCard", () => {
  it("starts covered and reveals from the keyboard", () => {
    render(<ScratchCard stickerId="beer" />);
    expect(screen.getByTestId("scratch-card").getAttribute("data-revealed")).toBe("false");
    expect(screen.getByTestId("scratch-foil").getAttribute("aria-label")).toBe("Kras mij");
    expect(screen.queryByText("Kras mij!")).toBeNull();
    expect(document.querySelector(".scratch-hint")).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
    fireEvent.pointerDown(screen.getByTestId("scratch-foil"), { pointerId: 1, clientX: 12, clientY: 12 });
    expect(screen.getByTestId("scratch-card").getAttribute("data-revealed")).toBe("false");
    expect(document.querySelector(".scratch-hint")).toBeNull();
    expect(screen.queryByText("Kras mij!")).toBeNull();
    fireEvent.keyDown(screen.getByTestId("scratch-foil"), { key: "Enter" });
    expect(screen.getByTestId("scratch-card").getAttribute("data-revealed")).toBe("true");
    expect(playStickerSound).toHaveBeenCalledWith("beer");
    expect(screen.getByTestId("scratch-card").querySelector("img")?.getAttribute("src")).toBe("/stickers/anim/beer-anim.webp");
  });

  it("reveals from the hidden fallback button", () => {
    render(<ScratchCard stickerId="vos" />);
    fireEvent.click(screen.getByTestId("scratch-reveal"));
    expect(screen.getByTestId("scratch-card").getAttribute("data-revealed")).toBe("true");
    expect(playStickerSound).toHaveBeenCalledWith("vos");
  });
});
