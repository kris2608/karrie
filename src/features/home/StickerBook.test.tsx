/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StickerBook } from "./StickerBook";

const playStickerSound = vi.fn();

vi.mock("../../feedback/sound", () => ({
  playStickerSound: (...args: unknown[]) => playStickerSound(...args),
  stopStickerSound: vi.fn(),
  unlockAudio: vi.fn(),
}));

afterEach(() => {
  cleanup();
  playStickerSound.mockReset();
});

describe("StickerBook", () => {
  it("shows all 24 stickers and the earned count", () => {
    render(<StickerBook stickers={["pinguin", "ster", "beer"]} onClose={() => undefined} />);
    expect(screen.getByText("2 van 24 stickers verzameld")).toBeTruthy();
    expect(screen.getByTestId("sticker-book").querySelectorAll("li")).toHaveLength(24);
    expect(screen.getByTestId("sticker-pinguin").querySelector("img")?.getAttribute("src")).toBe("/stickers/static/pinguin.webp");
    expect(screen.getByTestId("sticker-locked-vos")).toBeTruthy();
    expect(screen.queryByTestId("sticker-vos")).toBeNull();
  });

  it("plays an earned sticker and ignores locked ones", () => {
    render(<StickerBook stickers={["pinguin"]} onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId("sticker-locked-beer"));
    expect(playStickerSound).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("sticker-pinguin"));
    expect(playStickerSound).toHaveBeenCalledWith("pinguin");
    expect(screen.getByTestId("sticker-pinguin").querySelector("img")?.getAttribute("src")).toBe("/stickers/anim/pinguin-anim.webp");
  });
});
