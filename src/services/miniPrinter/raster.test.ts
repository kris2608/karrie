import { describe, expect, it } from "vitest";
import { PRINTER_BYTES_PER_ROW, PRINTER_WIDTH_PX } from "./constants";
import { packMonochromeRaster, packPrinterRaster } from "./raster";

function rgba(width: number, height: number, paint: (x: number, y: number) => [number, number, number, number?]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a = 255] = paint(x, y);
      const index = (y * width + x) * 4;
      data[index] = r;
      data[index + 1] = g;
      data[index + 2] = b;
      data[index + 3] = a;
    }
  }
  return data;
}

describe("packMonochromeRaster", () => {
  it("packs black pixels MSB-first with bit 1 for black", () => {
    const data = rgba(8, 1, (x) => (x === 0 || x === 7 ? [0, 0, 0] : [255, 255, 255]));
    const packed = packMonochromeRaster({ width: 8, height: 1, data });
    expect(packed.bytesPerRow).toBe(1);
    expect([...packed.bytes]).toEqual([0b1000_0001]);
  });

  it("treats light gray as white and dark gray as black", () => {
    const data = rgba(8, 1, (x) => (x < 4 ? [40, 40, 40] : [220, 220, 220]));
    const packed = packMonochromeRaster({ width: 8, height: 1, data });
    expect([...packed.bytes]).toEqual([0b1111_0000]);
  });

  it("treats transparent pixels as white", () => {
    const data = rgba(8, 1, () => [0, 0, 0, 0]);
    const packed = packMonochromeRaster({ width: 8, height: 1, data });
    expect([...packed.bytes]).toEqual([0]);
  });

  it("rejects widths that do not land on whole bytes", () => {
    const data = rgba(7, 1, () => [0, 0, 0]);
    expect(() => packMonochromeRaster({ width: 7, height: 1, data })).toThrow(/veelvoud van 8/);
  });
});

describe("packPrinterRaster", () => {
  it("packs a 384 px row into 48 bytes", () => {
    const data = rgba(PRINTER_WIDTH_PX, 2, (x, y) => (y === 0 && x === 0 ? [0, 0, 0] : [255, 255, 255]));
    const packed = packPrinterRaster({ width: PRINTER_WIDTH_PX, height: 2, data });
    expect(packed.bytesPerRow).toBe(PRINTER_BYTES_PER_ROW);
    expect(packed.bytes).toHaveLength(PRINTER_BYTES_PER_ROW * 2);
    expect(packed.bytes[0]).toBe(0x80);
    expect(packed.bytes[PRINTER_BYTES_PER_ROW]).toBe(0);
  });

  it("requires the 58 mm printhead width", () => {
    const data = rgba(8, 1, () => [0, 0, 0]);
    expect(() => packPrinterRaster({ width: 8, height: 1, data })).toThrow(/384/);
  });
});
