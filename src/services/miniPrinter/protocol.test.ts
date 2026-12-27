import { describe, expect, it } from "vitest";
import { PRINTER_BYTES_PER_ROW } from "./constants";
import { buildPrintJob, buildRasterCommand, chunkBytes, splitRasterCommands } from "./protocol";

function blankRaster(height: number): Uint8Array {
  return new Uint8Array(PRINTER_BYTES_PER_ROW * height);
}

function startsWith(haystack: Uint8Array, needle: number[]): boolean {
  return needle.every((byte, index) => haystack[index] === byte);
}

function includesSequence(haystack: Uint8Array, needle: number[]): boolean {
  outer: for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return true;
  }
  return false;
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

  it("splits tall bitmaps into 255-row blocks", () => {
    const height = 256;
    const blocks = splitRasterCommands(blankRaster(height), height);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.[6]).toBe(255);
    expect(blocks[1]?.[6]).toBe(1);
  });
});

describe("buildPrintJob", () => {
  it("uses the Lujiang enable, feed and stop bytes", () => {
    const job = buildPrintJob(blankRaster(2), 2, "lujiang");
    expect(startsWith(job, [0x10, 0xff, 0xf1, 0x03])).toBe(true);
    expect(includesSequence(job, [0x10, 0xff, 0x10, 0x00, 0x01])).toBe(true);
    expect(includesSequence(job, [0x10, 0xff, 0x84, 0x02])).toBe(true);
    expect(includesSequence(job, [0x1d, 0x76, 0x30, 0x00, 0x30, 0x00, 0x02, 0x00])).toBe(true);
    expect(includesSequence(job, [0x1b, 0x4a, 0x60])).toBe(true);
    expect([...job.subarray(job.length - 4)]).toEqual([0x10, 0xff, 0xf1, 0x45]);
    expect(includesSequence(job, [0x10, 0xff, 0xfe, 0x01])).toBe(false);
  });

  it("uses the AiYin enable, form feed and stop bytes", () => {
    const job = buildPrintJob(blankRaster(2), 2, "aiyin");
    expect(startsWith(job, [0x10, 0xff, 0xfe, 0x01])).toBe(true);
    expect(includesSequence(job, [0x1b, 0x4a, 0x60, 0x1d, 0x0c])).toBe(true);
    expect([...job.subarray(job.length - 4)]).toEqual([0x10, 0xff, 0xfe, 0x45]);
    expect(includesSequence(job, [0x10, 0xff, 0xf1, 0x03])).toBe(false);
  });
});

describe("chunkBytes", () => {
  it("splits payloads into conservative BLE chunks", () => {
    const data = Uint8Array.from({ length: 250 }, (_, index) => index);
    const chunks = chunkBytes(data, 100);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(100);
    expect(chunks[1]).toHaveLength(100);
    expect(chunks[2]).toHaveLength(50);
    expect(chunks[2]?.[0]).toBe(200);
  });
});
