/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import { markMiniPrinterPaired, MINI_PRINTER_DEVICE_STORAGE_KEY, MINI_PRINTER_PAIRED_STORAGE_KEY } from "./printerPairing";
import {
  clearShutdownPreference,
  encodeShutdownCommand,
  hasShutdownPreference,
  MINI_PRINTER_SHUTDOWN_STORAGE_KEY,
  parseShutdownMinutes,
  readSavedShutdownMinutes,
  saveShutdownPreference,
} from "./shutdown";

afterEach(() => {
  localStorage.removeItem(MINI_PRINTER_SHUTDOWN_STORAGE_KEY);
  localStorage.removeItem(MINI_PRINTER_PAIRED_STORAGE_KEY);
  localStorage.removeItem(MINI_PRINTER_DEVICE_STORAGE_KEY);
});

describe("shutdown protocol", () => {
  it("encodes 30 minutes as 10 FF 12 00 1E", () => {
    expect([...encodeShutdownCommand(30)]).toEqual([0x10, 0xff, 0x12, 0x00, 0x1e]);
    expect([...encodeShutdownCommand(10)]).toEqual([0x10, 0xff, 0x12, 0x00, 0x0a]);
    expect([...encodeShutdownCommand(60)]).toEqual([0x10, 0xff, 0x12, 0x00, 0x3c]);
  });

  it("parses a 2-byte big-endian 10 FF 13 reply", () => {
    expect(parseShutdownMinutes(Uint8Array.of(0x00, 0x14))).toBe(20);
    expect(parseShutdownMinutes(Uint8Array.of(0x00, 0x1e))).toBe(30);
    expect(parseShutdownMinutes(Uint8Array.of(0x10, 0xff, 0x13, 0x00, 0x1e))).toBe(30);
  });

  it("parses a 1-byte DP-L13 reply such as 0x14 = 20 min", () => {
    expect(parseShutdownMinutes(Uint8Array.of(0x14))).toBe(20);
    expect(parseShutdownMinutes(Uint8Array.of(0x1e))).toBe(30);
  });

  it("ignores implausible, empty, OK, and missing replies", () => {
    expect(parseShutdownMinutes(Uint8Array.of(0x00))).toBeNull();
    expect(parseShutdownMinutes(Uint8Array.of(0x00, 0x00))).toBeNull();
    expect(parseShutdownMinutes(Uint8Array.of(0x06, 0x00))).toBeNull();
    expect(parseShutdownMinutes(new TextEncoder().encode("OK"))).toBeNull();
    expect(parseShutdownMinutes(new Uint8Array())).toBeNull();
    expect(parseShutdownMinutes(null)).toBeNull();
  });

  it("rejects ASCII letters, stray R=82, ER, and multi-byte ASCII chunks", () => {
    expect(parseShutdownMinutes(Uint8Array.of(0x52))).toBeNull();
    expect(parseShutdownMinutes(new TextEncoder().encode("R"))).toBeNull();
    expect(parseShutdownMinutes(new TextEncoder().encode("ER"))).toBeNull();
    expect(parseShutdownMinutes(new TextEncoder().encode("OK\r\n"))).toBeNull();
    expect(parseShutdownMinutes(new TextEncoder().encode("FICHERO CRAFTS&CO|4777"))).toBeNull();
    expect(parseShutdownMinutes(Uint8Array.of(0x10, 0xff, 0x13, 0x52))).toBeNull();
  });
});

describe("shutdown preference storage", () => {
  it("remembers the one-time default per printer and does not treat another printer as applied", () => {
    markMiniPrinterPaired({ id: "printer-1", name: "Zakprinter" });
    saveShutdownPreference({ id: "printer-1", name: "Zakprinter" }, 30, true);
    expect(hasShutdownPreference({ id: "printer-1" })).toBe(true);
    expect(readSavedShutdownMinutes({ id: "printer-1" })).toBe(30);
    expect(hasShutdownPreference({ id: "printer-2" })).toBe(false);
  });

  it("keeps a later manual choice instead of the 30-minute default", () => {
    saveShutdownPreference({ id: "printer-1" }, 30, true);
    saveShutdownPreference({ id: "printer-1" }, 20, true);
    expect(hasShutdownPreference({ id: "printer-1" })).toBe(true);
    expect(readSavedShutdownMinutes({ id: "printer-1" })).toBe(20);
  });

  it("clears stored shutdown state", () => {
    saveShutdownPreference({ id: "printer-1" }, 30, true);
    clearShutdownPreference();
    expect(hasShutdownPreference({ id: "printer-1" })).toBe(false);
    expect(readSavedShutdownMinutes({ id: "printer-1" })).toBeNull();
  });
});
