/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import {
  MINI_PRINTER_HEALTH_STORAGE_KEY,
  parseBatteryFromAllInfo,
  parseBatteryPercent,
  parsePrinterStatusByte,
  printerStatusAbortMessage,
  printerStatusIsCharging,
  printerStatusWarnings,
  readSavedPrinterHealth,
  savePrinterHealth,
  PRINTER_WARNING_COVER_OPEN,
  PRINTER_WARNING_LOW_BATTERY,
  PRINTER_WARNING_OUT_OF_PAPER,
  PRINTER_WARNING_OVERHEAT,
} from "./printerStatus";

afterEach(() => {
  localStorage.removeItem(MINI_PRINTER_HEALTH_STORAGE_KEY);
});

describe("battery parsing", () => {
  it("reads [status, percent] and clamps to 0..100", () => {
    expect(parseBatteryPercent(Uint8Array.of(0x00, 0x5e))).toBe(94);
    expect(parseBatteryPercent(Uint8Array.of(0x01, 0x00))).toBe(0);
    expect(parseBatteryPercent(Uint8Array.of(0x00, 0xff))).toBe(100);
    expect(parseBatteryPercent(Uint8Array.of(0x5e))).toBeNull();
  });

  it("falls back to the trailing percent field of 10 FF 70", () => {
    expect(parseBatteryFromAllInfo("FICHERO CRAFTS&CO|4777|V1.0|88")).toBe(88);
    expect(parseBatteryFromAllInfo(new TextEncoder().encode("DP-L13|V3|07"))).toBe(7);
    expect(parseBatteryFromAllInfo("no-percent")).toBeNull();
  });
});

describe("printer status bitmask", () => {
  it("parses a 1-byte 10 FF 40 reply", () => {
    expect(parsePrinterStatusByte(Uint8Array.of(0x00))).toBe(0);
    expect(parsePrinterStatusByte(Uint8Array.of(0x04))).toBe(0x04);
    expect(parsePrinterStatusByte(Uint8Array.of(0xff, 0x02))).toBe(0x02);
  });

  it("treats ASCII OK as ready and ignores other multi-byte replies", () => {
    expect(parsePrinterStatusByte(Uint8Array.of(0x4f, 0x4b))).toBe(0x00);
    expect(parsePrinterStatusByte(new TextEncoder().encode("OK"))).toBe(0x00);
    expect(parsePrinterStatusByte(new TextEncoder().encode("ok"))).toBe(0x00);
    expect(parsePrinterStatusByte(new TextEncoder().encode("OK\r\n"))).toBe(0x00);
    expect(parsePrinterStatusByte(Uint8Array.of(0x4f, 0x4b, 0x00))).toBe(0x00);
    expect(parsePrinterStatusByte(new TextEncoder().encode("ER"))).toBeNull();
    expect(parsePrinterStatusByte(new TextEncoder().encode("FICHERO CRAFTS&CO|4777|V1.0|88"))).toBeNull();
    expect(parsePrinterStatusByte(Uint8Array.of(0x00, 0x58))).toBeNull();
    expect(parsePrinterStatusByte(Uint8Array.of(0x10, 0xff, 0x70))).toBeNull();
  });

  it("drops a stale 0x4F health byte left over from parsing OK", () => {
    savePrinterHealth({ batteryPercent: 94, statusByte: 0x4f });
    expect(readSavedPrinterHealth()).toEqual({ batteryPercent: 94, statusByte: null });
    savePrinterHealth({ statusByte: 0x04 });
    expect(readSavedPrinterHealth().statusByte).toBe(0x04);
  });

  it("maps hardware faults to calm Dutch warnings", () => {
    expect(printerStatusWarnings(0x02)).toEqual([PRINTER_WARNING_COVER_OPEN]);
    expect(printerStatusWarnings(0x04)).toEqual([PRINTER_WARNING_OUT_OF_PAPER]);
    expect(printerStatusWarnings(0x08)).toEqual([PRINTER_WARNING_LOW_BATTERY]);
    expect(printerStatusWarnings(0x10)).toEqual([PRINTER_WARNING_OVERHEAT]);
    expect(printerStatusWarnings(0x40)).toEqual([PRINTER_WARNING_OVERHEAT]);
    expect(printerStatusWarnings(0x20)).toEqual([]);
    expect(printerStatusIsCharging(0x20)).toBe(true);
  });

  it("aborts a print only for cover, paper, or overheat", () => {
    expect(printerStatusAbortMessage(0x02)).toBe(PRINTER_WARNING_COVER_OPEN);
    expect(printerStatusAbortMessage(0x04)).toBe(PRINTER_WARNING_OUT_OF_PAPER);
    expect(printerStatusAbortMessage(0x10)).toBe(PRINTER_WARNING_OVERHEAT);
    expect(printerStatusAbortMessage(0x40)).toBe(PRINTER_WARNING_OVERHEAT);
    expect(printerStatusAbortMessage(0x08)).toBeNull();
    expect(printerStatusAbortMessage(0x20)).toBeNull();
    expect(printerStatusAbortMessage(0x00)).toBeNull();
    expect(printerStatusAbortMessage(null)).toBeNull();
  });
});
