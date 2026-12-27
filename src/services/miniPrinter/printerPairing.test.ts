/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import {
  clearMiniPrinterPairing,
  hasConnectedMiniPrinter,
  markMiniPrinterPaired,
  MINI_PRINTER_DEVICE_STORAGE_KEY,
  MINI_PRINTER_PAIRED_STORAGE_KEY,
  readPairedPrinter,
} from "./printerPairing";

afterEach(() => {
  localStorage.removeItem(MINI_PRINTER_PAIRED_STORAGE_KEY);
  localStorage.removeItem(MINI_PRINTER_DEVICE_STORAGE_KEY);
});

describe("mini printer pairing", () => {
  it("starts unpaired until a successful connection is remembered", () => {
    expect(hasConnectedMiniPrinter()).toBe(false);
    expect(readPairedPrinter()).toBeNull();
  });

  it("persists the paired flag and last printer id/name", () => {
    markMiniPrinterPaired({ id: "printer-1", name: "FICHERO CRAFTS&CO|4777" });
    expect(hasConnectedMiniPrinter()).toBe(true);
    expect(readPairedPrinter()).toEqual({ id: "printer-1", name: "FICHERO CRAFTS&CO|4777" });
  });

  it("clears the paired flag and remembered printer", () => {
    markMiniPrinterPaired({ id: "printer-1", name: "FICHERO CRAFTS&CO|4777" });
    localStorage.setItem("karrie_mini_printer_shutdown", JSON.stringify({ printerKey: "printer-1", applied: true, minutes: 30 }));
    localStorage.setItem("karrie_mini_printer_paper", "labels");
    localStorage.setItem("karrie_mini_printer_health", JSON.stringify({ batteryPercent: 94, statusByte: 0 }));
    clearMiniPrinterPairing();
    expect(hasConnectedMiniPrinter()).toBe(false);
    expect(readPairedPrinter()).toBeNull();
    expect(localStorage.getItem("karrie_mini_printer_shutdown")).toBeNull();
    expect(localStorage.getItem("karrie_mini_printer_paper")).toBeNull();
    expect(localStorage.getItem("karrie_mini_printer_health")).toBeNull();
  });
});
