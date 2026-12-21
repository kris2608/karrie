import { describe, expect, it } from "vitest";
import { isStickerId, knownStickers, nextSticker, resolveStickerId, STICKERS, stickerLabel, stickerPreview } from "./stickers";

const ALL = STICKERS.map((sticker) => sticker.id);

describe("sticker collection", () => {
  it("lists 24 unique stickers with Dutch labels", () => {
    expect(STICKERS).toHaveLength(24);
    expect(new Set(ALL).size).toBe(24);
    expect(stickerLabel("pinguin")).toBe("Diepvries-pinguïn");
    expect(stickerLabel("karrie-regenboog")).toBe("Regenboog-Karrie");
    expect(STICKERS.filter((sticker) => sticker.group === "supermarket")).toHaveLength(18);
    expect(STICKERS.filter((sticker) => sticker.group === "karrie")).toHaveLength(6);
  });

  it("drops unknown legacy IDs", () => {
    expect(knownStickers(["ster", "pinguin", "appel", "pinguin", "kar"])).toEqual(["pinguin"]);
    expect(isStickerId("ster")).toBe(false);
    expect(isStickerId("pinguin")).toBe(true);
  });

  it("awards the next unearned sticker, then cycles", () => {
    expect(nextSticker([])).toBe("pinguin");
    expect(nextSticker(["ster", "appel", "pinguin"])).toBe("beer");
    expect(nextSticker(ALL, 0)).toBe("pinguin");
    expect(nextSticker(ALL, 25)).toBe("beer");
  });

  it("resolves a missing or legacy finish-screen ID", () => {
    expect(resolveStickerId("ster", ["vos"])).toBe("vos");
    expect(resolveStickerId(undefined, [])).toBe("pinguin");
    expect(resolveStickerId("bij")).toBe("bij");
  });
});

describe("sticker preview", () => {
  it("is empty without stickers", () => {
    expect(stickerPreview([])).toEqual({ count: 0, shown: [], more: 0 });
  });

  it("shows the newest stickers first", () => {
    expect(stickerPreview(["pinguin"])).toEqual({ count: 1, shown: ["pinguin"], more: 0 });
    expect(stickerPreview(ALL.slice(0, 5))).toEqual({ count: 5, shown: ["muis", "aap", "vos", "beer", "pinguin"], more: 0 });
  });

  it("keeps one row of five and counts the rest", () => {
    expect(stickerPreview(ALL.slice(0, 6))).toEqual({ count: 6, shown: ["kat", "muis", "aap", "vos", "beer"], more: 1 });
  });

  it("counts each sticker once and ignores legacy IDs", () => {
    expect(stickerPreview(["ster", "pinguin", "beer", "pinguin", "appel"])).toEqual({ count: 2, shown: ["beer", "pinguin"], more: 0 });
  });
});
