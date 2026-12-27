/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import {
  clearPaperType,
  encodePaperTypeCommand,
  MINI_PRINTER_PAPER_STORAGE_KEY,
  readSavedPaperType,
  savePaperType,
} from "./paperType";

afterEach(() => {
  localStorage.removeItem(MINI_PRINTER_PAPER_STORAGE_KEY);
});

describe("paper type", () => {
  it("encodes continuous as 10 FF 84 02 and labels as 10 FF 84 00", () => {
    expect([...encodePaperTypeCommand("continuous")]).toEqual([0x10, 0xff, 0x84, 0x02]);
    expect([...encodePaperTypeCommand("labels")]).toEqual([0x10, 0xff, 0x84, 0x00]);
  });

  it("defaults to continuous and remembers a parent choice", () => {
    expect(readSavedPaperType()).toBe("continuous");
    savePaperType("labels");
    expect(readSavedPaperType()).toBe("labels");
    clearPaperType();
    expect(readSavedPaperType()).toBe("continuous");
  });
});
