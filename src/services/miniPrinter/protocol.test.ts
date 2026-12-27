import { describe, expect, it } from "vitest";
import { MAX_RASTER_ROWS, PRINTER_BYTES_PER_ROW } from "./constants";
import { BLE_CHUNK_SIZE } from "./constants";
import {
  buildFeedDotsCommands,
  buildFeedSteps,
  buildPrintSteps,
  buildRasterBandSteps,
  buildRasterCommand,
  chunkBytes,
  splitRasterCommands,
} from "./protocol";

function blankRaster(height: number): Uint8Array {
  return new Uint8Array(PRINTER_BYTES_PER_ROW * height);
}

function bytesEqual(actual: Uint8Array | undefined, expected: number[]): boolean {
  if (!actual || actual.length !== expected.length) return false;
  return expected.every((byte, index) => actual[index] === byte);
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

describe("splitRasterCommands", () => {
  it("keeps a short slip in one GS v 0 block", () => {
    expect(splitRasterCommands(blankRaster(40), 40)).toHaveLength(1);
  });

  it("splits tall bitmaps into 200-row blocks", () => {
    const height = 201;
    const blocks = splitRasterCommands(blankRaster(height), height);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.[6]).toBe(MAX_RASTER_ROWS);
    expect(blocks[1]?.[6]).toBe(1);
  });
});

function inkRaster(height: number, inkRows: readonly number[]): Uint8Array {
  const raster = blankRaster(height);
  for (const row of inkRows) raster[row * PRINTER_BYTES_PER_ROW] = 0x80;
  return raster;
}

describe("buildRasterBandSteps", () => {
  it("feeds white gaps of 10 or more rows with ESC J instead of blank raster", () => {
    const height = 36;
    const raster = inkRaster(height, [2, 3, 24, 25]);
    const steps = buildRasterBandSteps(raster, height);
    expect(steps.map((item) => item.id)).toEqual(["raster", "feed", "raster", "feed"]);
    expect([...steps[0]!.bytes.subarray(0, 8)]).toEqual([0x1d, 0x76, 0x30, 0x00, 0x30, 0x00, 0x04, 0x00]);
    expect(bytesEqual(steps[1]?.bytes, [0x1b, 0x4a, 20])).toBe(true);
    expect(steps[2]?.bytes[6]).toBe(2);
    expect(bytesEqual(steps[3]?.bytes, [0x1b, 0x4a, 10])).toBe(true);
  });

  it("keeps short white gaps inside the raster band", () => {
    const raster = inkRaster(8, [1, 6]);
    const steps = buildRasterBandSteps(raster, 8);
    expect(steps).toHaveLength(1);
    expect(steps[0]?.id).toBe("raster");
    expect(steps[0]?.bytes[6]).toBe(8);
  });

  it("splits a tall ink band into blocks of at most 200 rows", () => {
    const height = 230;
    const raster = inkRaster(height, Array.from({ length: height }, (_, row) => row));
    const steps = buildRasterBandSteps(raster, height);
    expect(steps.every((item) => item.id === "raster")).toBe(true);
    expect(steps).toHaveLength(2);
    expect(steps[0]?.bytes[6]).toBe(200);
    expect(steps[1]?.bytes[6]).toBe(30);
  });

  it("splits long paper feeds into ESC J steps of at most 200 dots", () => {
    expect(buildFeedDotsCommands(250).map((command) => [...command])).toEqual([
      [0x1b, 0x4a, 200],
      [0x1b, 0x4a, 50],
    ]);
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
    expect(bytesEqual(steps[4]?.bytes, [0x1b, 0x4a, 0x68])).toBe(true);
    expect(bytesEqual(steps[5]?.bytes, [0x10, 0xff, 0xf1, 0x45])).toBe(true);
    expect(steps.some((item) => item.bytes[0] === 0x10 && item.bytes[1] === 0xff && item.bytes[2] === 0x84)).toBe(false);
    expect(steps.some((item) => bytesEqual(item.bytes, [0x10, 0xff, 0xfe, 0x01]))).toBe(false);
    expect(steps.find((item) => item.id === "raster")?.label).toMatch(/^Stap: raster \(\d+ chunks\)$/);
    expect(steps.find((item) => item.id === "enable")?.label).toBe("Stap: enable");
    expect(steps.find((item) => item.id === "feed")?.label).toBe("Stap: feed/stop");
  });

  it("sends the AiYin FE01 sequence as separate frames including continuous paper", () => {
    const steps = buildPrintSteps(blankRaster(2), 2, "aiyin");
    expect(steps.map((item) => item.id)).toEqual(["density", "paper", "wake", "enable", "raster", "feed", "feed", "stop"]);
    expect(bytesEqual(steps[0]?.bytes, [0x10, 0xff, 0x10, 0x00, 0x01])).toBe(true);
    expect(bytesEqual(steps[1]?.bytes, [0x10, 0xff, 0x84, 0x02])).toBe(true);
    expect(steps[2]?.bytes).toHaveLength(12);
    expect(bytesEqual(steps[3]?.bytes, [0x10, 0xff, 0xfe, 0x01])).toBe(true);
    expect(bytesEqual(steps[5]?.bytes, [0x1b, 0x4a, 0x68])).toBe(true);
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
  it("splits payloads into 20-byte BLE chunks", () => {
    expect(BLE_CHUNK_SIZE).toBe(20);
    const data = Uint8Array.from({ length: 50 }, (_, index) => index);
    const chunks = chunkBytes(data);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(20);
    expect(chunks[1]).toHaveLength(20);
    expect(chunks[2]).toHaveLength(10);
    expect(chunks[2]?.[0]).toBe(40);
  });
});
