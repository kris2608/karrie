/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import { PRINTER_PROTOCOL_STORAGE_KEY, readSavedPrinterProtocol, savePrinterProtocol } from "./protocolPreference";

afterEach(() => {
  localStorage.removeItem(PRINTER_PROTOCOL_STORAGE_KEY);
});

describe("printer protocol preference", () => {
  it("defaults to Lujiang F103", () => {
    expect(readSavedPrinterProtocol()).toBe("lujiang");
  });

  it("remembers the Voor ouders protocol choice", () => {
    savePrinterProtocol("aiyin");
    expect(readSavedPrinterProtocol()).toBe("aiyin");
    savePrinterProtocol("lujiang");
    expect(readSavedPrinterProtocol()).toBe("lujiang");
  });
});
