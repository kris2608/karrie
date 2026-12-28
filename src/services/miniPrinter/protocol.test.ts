import { describe, expect, it } from "vitest";
import {
  bleChunkDelayMs,
  BLE_CHUNK_DELAY_MS,
  BLE_CHUNK_SIZE,
  BLE_MID_CHUNK_DELAY_MS,
  BLE_RASTER_CHUNK_DELAY_MS,
  BLE_RASTER_CHUNK_SIZE,
  PRINTER_BYTES_PER_ROW,
} from "./constants";
import { buildFeedSteps, buildPrintSteps, buildRasterCommand, chunkBytes } from "./protocol";

function blankRaster(height: number): Uint8Array {
  return new Uint8Array(PRINTER_BYTES_PER_ROW * height);
}

function bytesEqual(actual: Uint8Array | undefined, expected: number[]): boolean {
  if (!actual || actual.length !== expected.length) return false;
  return expected.every((byte, index) => actual[index] === byte);
}

function isEscJ(bytes: Uint8Array | undefined): boolean {
  return Boolean(bytes && bytes[0] === 0x1b && bytes[1] === 0x4a);
}

describe("buildRasterCommand", () => {
  it("frames GS v 0 with 48-byte rows and little-endian height", () => {
    const raster = blankRaster(3);
    raster[0] = 0x80;
    const command = buildRasterCommand(raster, 3);
    expect([...command.subarray(0, 8)]).toEqual([0x1d, 0x76, 0x30, 0x00, 0x30, 0x00, 0x03, 0x00]);
    expect(command).toHaveLength(8 + raster.length);
    expect(command[8]).toBe(0x80);
  });

  it("encodes heights above 255 with yH", () => {
    const height = 300;
    const command = buildRasterCommand(blankRaster(height), height);
    expect(command[6]).toBe(300 & 0xff);
    expect(command[7]).toBe((300 >> 8) & 0xff);
  });
});

describe("buildPrintSteps", () => {
  it("sends the Lujiang F103 sequence as separate frames without paper-gap select", () => {
    const steps = buildPrintSteps(blankRaster(2), 2, "lujiang");
    expect(steps.map((item) => item.id)).toEqual(["enable", "wake", "density", "raster", "feed", "stop"]);
    expect(bytesEqual(steps[0]?.bytes, [0x10, 0xff, 0xf1, 0x03])).toBe(true);
    expect(steps[1]?.bytes).toHaveLength(12);
    expect(steps[1]?.bytes.every((byte) => byte === 0)).toBe(true);
    expect(bytesEqual(steps[2]?.bytes, [0x10, 0xff, 0x10, 0x00, 0x01])).toBe(true);
    expect([...steps[3]!.bytes.subarray(0, 8)]).toEqual([0x1d, 0x76, 0x30, 0x00, 0x30, 0x00, 0x02, 0x00]);
    expect(bytesEqual(steps[4]?.bytes, [0x1b, 0x4a, 0x80])).toBe(true);
    expect(bytesEqual(steps[5]?.bytes, [0x10, 0xff, 0xf1, 0x45])).toBe(true);
    expect(steps.some((item) => item.bytes[0] === 0x10 && item.bytes[1] === 0xff && item.bytes[2] === 0x84)).toBe(false);
    expect(steps.some((item) => bytesEqual(item.bytes, [0x10, 0xff, 0xfe, 0x01]))).toBe(false);
    expect(steps.find((item) => item.id === "raster")?.label).toMatch(/^Stap: raster \(\d+ chunks\)$/);
    expect(steps.find((item) => item.id === "enable")?.label).toBe("Stap: enable");
    expect(steps.find((item) => item.id === "feed")?.label).toBe("Stap: feed/stop");
  });

  it("sends one GS v 0 for a tall slip with white gaps and no interleaved ESC J", () => {
    const height = 420;
    const raster = blankRaster(height);
    raster[2 * PRINTER_BYTES_PER_ROW] = 0x80;
    raster[200 * PRINTER_BYTES_PER_ROW] = 0x80;
    raster[410 * PRINTER_BYTES_PER_ROW] = 0x80;
    const steps = buildPrintSteps(raster, height, "lujiang");
    const rasterSteps = steps.filter((item) => item.id === "raster");
    expect(rasterSteps).toHaveLength(1);
    expect([...rasterSteps[0]!.bytes.subarray(0, 8)]).toEqual([
      0x1d,
      0x76,
      0x30,
      0x00,
      0x30,
      0x00,
      height & 0xff,
      (height >> 8) & 0xff,
    ]);
    expect(rasterSteps[0]?.bytes).toHaveLength(8 + raster.length);
    const rasterIndex = steps.findIndex((item) => item.id === "raster");
    const feedIndex = steps.findIndex((item) => item.id === "feed");
    expect(steps.slice(0, rasterIndex).some((item) => isEscJ(item.bytes))).toBe(false);
    expect(steps.slice(rasterIndex + 1, feedIndex).some((item) => isEscJ(item.bytes))).toBe(false);
    expect(steps.filter((item) => isEscJ(item.bytes))).toHaveLength(1);
    expect(bytesEqual(steps[feedIndex]?.bytes, [0x1b, 0x4a, 0x80])).toBe(true);
  });

  it("keeps the proven continuous Lujiang feed and uses GS FF for stickers / labels", () => {
    const continuous = buildPrintSteps(blankRaster(2), 2, "lujiang", "continuous");
    expect(bytesEqual(continuous.find((item) => item.id === "feed")?.bytes, [0x1b, 0x4a, 0x80])).toBe(true);
    expect(continuous.some((item) => item.bytes[0] === 0x1d && item.bytes[1] === 0x0c)).toBe(false);
    expect(continuous.some((item) => item.bytes[0] === 0x10 && item.bytes[1] === 0xff && item.bytes[2] === 0x84)).toBe(false);

    const labels = buildPrintSteps(blankRaster(2), 2, "lujiang", "labels");
    expect(labels.map((item) => item.id)).toEqual(["enable", "wake", "density", "raster", "feed", "stop"]);
    expect(bytesEqual(labels.find((item) => item.id === "feed")?.bytes, [0x1d, 0x0c])).toBe(true);
    expect(labels.some((item) => isEscJ(item.bytes))).toBe(false);
    expect(labels.some((item) => item.bytes[0] === 0x10 && item.bytes[1] === 0xff && item.bytes[2] === 0x84)).toBe(false);
    expect(bytesEqual(labels.at(-1)?.bytes, [0x10, 0xff, 0xf1, 0x45])).toBe(true);
  });

  it("sends the AiYin FE01 sequence as separate frames including continuous paper", () => {
    const steps = buildPrintSteps(blankRaster(2), 2, "aiyin");
    expect(steps.map((item) => item.id)).toEqual(["density", "paper", "wake", "enable", "raster", "feed", "feed", "stop"]);
    expect(bytesEqual(steps[0]?.bytes, [0x10, 0xff, 0x10, 0x00, 0x01])).toBe(true);
    expect(bytesEqual(steps[1]?.bytes, [0x10, 0xff, 0x84, 0x02])).toBe(true);
    expect(steps[2]?.bytes).toHaveLength(12);
    expect(bytesEqual(steps[3]?.bytes, [0x10, 0xff, 0xfe, 0x01])).toBe(true);
    expect(bytesEqual(steps[5]?.bytes, [0x1b, 0x4a, 0x80])).toBe(true);
    expect(bytesEqual(steps[6]?.bytes, [0x1d, 0x0c])).toBe(true);
    expect(bytesEqual(steps[7]?.bytes, [0x10, 0xff, 0xfe, 0x45])).toBe(true);
    expect(steps.some((item) => bytesEqual(item.bytes, [0x10, 0xff, 0xf1, 0x03]))).toBe(false);
  });
});

describe("buildFeedSteps", () => {
  it("sends only enable, wake, feed, and stop for Lujiang", () => {
    const steps = buildFeedSteps("lujiang");
    expect(steps.map((item) => item.id)).toEqual(["enable", "wake", "feed", "stop"]);
    expect(bytesEqual(steps[0]?.bytes, [0x10, 0xff, 0xf1, 0x03])).toBe(true);
    expect(steps[1]?.bytes).toHaveLength(12);
    expect(bytesEqual(steps[2]?.bytes, [0x1b, 0x4a, 0x50])).toBe(true);
    expect(bytesEqual(steps[3]?.bytes, [0x10, 0xff, 0xf1, 0x45])).toBe(true);
    expect(steps.some((item) => item.id === "raster" || item.id === "density")).toBe(false);
  });
});

describe("chunkBytes", () => {
  it("keeps 20-byte fallback chunks and starts raster writes at 96 bytes", () => {
    expect(BLE_CHUNK_SIZE).toBe(20);
    expect(BLE_RASTER_CHUNK_SIZE).toBe(96);
    expect(BLE_CHUNK_DELAY_MS).toBe(15);
    expect(BLE_MID_CHUNK_DELAY_MS).toBe(30);
    expect(BLE_RASTER_CHUNK_DELAY_MS).toBe(45);
    expect(bleChunkDelayMs(96)).toBe(45);
    expect(bleChunkDelayMs(64)).toBe(30);
    expect(bleChunkDelayMs(20)).toBe(15);
    const data = Uint8Array.from({ length: 50 }, (_, index) => index);
    const chunks = chunkBytes(data);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(20);
    expect(chunks[1]).toHaveLength(20);
    expect(chunks[2]).toHaveLength(10);
    expect(chunks[2]?.[0]).toBe(40);
    const rasterChunks = chunkBytes(data, BLE_RASTER_CHUNK_SIZE);
    expect(rasterChunks).toHaveLength(1);
    expect(rasterChunks[0]).toHaveLength(50);
  });
});
