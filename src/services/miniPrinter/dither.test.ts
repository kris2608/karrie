import { describe, expect, it } from "vitest";
import { atkinsonDither, ditherRgbaRegion, enhanceThermalGray, rgbaToGray, thresholdRgba } from "./dither";
import { packMonochromeRaster } from "./raster";

describe("atkinsonDither", () => {
  it("keeps pure black and pure white pixels", () => {
    const gray = [0, 255, 0, 255];
    expect([...atkinsonDither(gray, 2, 2)]).toEqual([0, 255, 0, 255]);
  });

  it("turns a mid-gray field into mixed black and white dots", () => {
    const gray = Array.from({ length: 16 }, () => 128);
    const mono = atkinsonDither(gray, 4, 4);
    expect(mono.some((value) => value === 0)).toBe(true);
    expect(mono.some((value) => value === 255)).toBe(true);
  });
});

describe("enhanceThermalGray", () => {
  it("keeps near-white paper pure white and gently darkens pastel midtones", () => {
    const gray = enhanceThermalGray([255, 238, 237, 200, 80, 0]);
    expect(gray[0]).toBe(255);
    expect(gray[1]).toBe(255);
    expect(gray[2]).toBeCloseTo(237, 5);
    expect(gray[3]).toBeLessThan(200);
    expect(gray[3]).toBeGreaterThan(180);
    expect(gray[4]).toBeLessThan(80);
    expect(gray[4]).toBeGreaterThan(40);
    expect(gray[5]).toBe(0);
  });
});

describe("ditherRgbaRegion", () => {
  it("writes only black or white pixels", () => {
    const data = new Uint8ClampedArray(8 * 2 * 4);
    for (let index = 0; index < 16; index += 1) {
      const pixel = index * 4;
      data[pixel] = 40 + index * 10;
      data[pixel + 1] = 80;
      data[pixel + 2] = 120;
      data[pixel + 3] = 255;
    }
    ditherRgbaRegion(data, 8, 2);
    for (let pixel = 0; pixel < data.length; pixel += 4) {
      expect([0, 255]).toContain(data[pixel]);
      expect(data[pixel]).toBe(data[pixel + 1]);
      expect(data[pixel + 3]).toBe(255);
    }
  });
});

describe("thresholdRgba", () => {
  it("snaps text-like pixels to sharp 1-bit without dithering", () => {
    const data = new Uint8ClampedArray([
      20, 20, 20, 255, 240, 240, 240, 255, 0, 0, 0, 0, 90, 90, 90, 255, 200, 200, 200, 255, 10, 10, 10, 255, 250, 250, 250, 255, 30, 30, 30, 255,
    ]);
    thresholdRgba(data);
    expect([...data.filter((_, index) => index % 4 === 0)]).toEqual([0, 255, 255, 0, 255, 0, 255, 0]);
  });
});

describe("rgbaToGray", () => {
  it("treats transparent pixels as white", () => {
    const gray = rgbaToGray([0, 0, 0, 0, 0, 0, 0, 255], 2, 1);
    expect(gray[0]).toBe(255);
    expect(gray[1]).toBe(0);
  });
});

describe("1-bit packing after dither", () => {
  it("packs Atkinson output MSB-first", () => {
    const data = new Uint8ClampedArray(8 * 4);
    for (let x = 0; x < 8; x += 1) {
      const pixel = x * 4;
      const value = x < 4 ? 0 : 255;
      data[pixel] = value;
      data[pixel + 1] = value;
      data[pixel + 2] = value;
      data[pixel + 3] = 255;
    }
    const packed = packMonochromeRaster({ width: 8, height: 1, data });
    expect([...packed.bytes]).toEqual([0b1111_0000]);
  });
});
