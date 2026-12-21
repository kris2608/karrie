/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StickerBook } from "./StickerBook";

const playStickerSound = vi.fn();
const stopStickerSound = vi.fn();

vi.mock("../../feedback/sound", () => ({
  playStickerSound: (...args: unknown[]) => playStickerSound(...args),
  stopStickerSound: (...args: unknown[]) => stopStickerSound(...args),
  unlockAudio: vi.fn(),
}));

afterEach(() => {
  cleanup();
  playStickerSound.mockReset();
  stopStickerSound.mockReset();
});

describe("StickerBook", () => {
  it("shows all 24 vriendjes with quiet locked placeholders", () => {
    render(<StickerBook stickers={["pinguin", "ster", "beer"]} onClose={() => undefined} />);
    expect(screen.getByRole("heading", { name: "Vriendjes" })).toBeTruthy();
    expect(screen.queryByText(/van 24 vriendjes verzameld/)).toBeNull();
    expect(screen.getByText("Pip Pinguïn")).toBeTruthy();
    expect(screen.getByText("Bram Bakkerbeer")).toBeTruthy();
    expect(screen.queryByText("Diepvries-pinguïn")).toBeNull();
    expect(screen.queryByText("???")).toBeNull();
    expect(screen.queryByText("?")).toBeNull();
    expect(screen.getByTestId("sticker-book").querySelectorAll("li")).toHaveLength(24);
    expect(screen.getByTestId("sticker-pinguin").querySelector("img")?.getAttribute("src")).toBe("/stickers/static/pinguin.webp");
    expect(screen.getByTestId("sticker-locked-vos")).toBeTruthy();
    expect(screen.getByTestId("sticker-locked-vos").getAttribute("aria-label")).toBe("Nog niet verzameld");
    expect(screen.getByTestId("sticker-locked-vos").textContent).toBe("");
    expect(screen.queryByTestId("sticker-vos")).toBeNull();
  });

  it("opens a spotlight for an earned vriendje and ignores locked ones", () => {
    render(<StickerBook stickers={["pinguin"]} onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId("sticker-locked-beer"));
    expect(playStickerSound).not.toHaveBeenCalled();
    expect(screen.queryByTestId("vriendje-spotlight")).toBeNull();

    fireEvent.click(screen.getByTestId("sticker-pinguin"));
    expect(playStickerSound).toHaveBeenCalledWith("pinguin");
    expect(screen.getByTestId("vriendje-spotlight")).toBeTruthy();
    expect(screen.getByTestId("vriendje-spotlight-play").querySelector("img")?.getAttribute("src")).toBe("/stickers/anim/pinguin-anim.webp");
    expect(screen.getByTestId("vriendje-spotlight").textContent).toContain("Pip Pinguïn");
    expect(screen.getByTestId("sticker-pinguin").querySelector("img")?.getAttribute("src")).toBe("/stickers/static/pinguin.webp");
  });

  it("replays the spotlight animation and sound, then closes cleanly", () => {
    render(<StickerBook stickers={["pinguin"]} onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId("sticker-pinguin"));
    const firstImage = screen.getByTestId("vriendje-spotlight-play").querySelector("img");
    fireEvent.click(screen.getByTestId("vriendje-spotlight-play"));
    expect(playStickerSound).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("vriendje-spotlight-play").querySelector("img")).not.toBe(firstImage);

    fireEvent.click(screen.getByTestId("vriendje-spotlight-close"));
    expect(stopStickerSound).toHaveBeenCalled();
    expect(screen.queryByTestId("vriendje-spotlight")).toBeNull();

    fireEvent.click(screen.getByTestId("sticker-pinguin"));
    fireEvent.click(screen.getByTestId("vriendje-spotlight"));
    expect(screen.queryByTestId("vriendje-spotlight")).toBeNull();
  });
});
