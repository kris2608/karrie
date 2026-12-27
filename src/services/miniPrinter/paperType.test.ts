/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import {
  clearPaperType,
  MINI_PRINTER_PAPER_STORAGE_KEY,
  readSavedPaperType,
  savePaperType,
} from "./paperType";

afterEach(() => {
  localStorage.removeItem(MINI_PRINTER_PAPER_STORAGE_KEY);
});

describe("paper type", () => {
  it("defaults to continuous and remembers a parent choice", () => {
    expect(readSavedPaperType()).toBe("continuous");
    savePaperType("labels");
    expect(readSavedPaperType()).toBe("labels");
    clearPaperType();
    expect(readSavedPaperType()).toBe("continuous");
  });
});
