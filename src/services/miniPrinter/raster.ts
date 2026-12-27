import { PRINTER_BYTES_PER_ROW, PRINTER_WIDTH_PX } from "./constants";

export type RasterImage = {
  width: number;
  height: number;
  data: ArrayLike<number>;
};

export type PackedRaster = {
  width: number;
  height: number;
  bytesPerRow: number;
  bytes: Uint8Array;
};

const DEFAULT_THRESHOLD = 160;

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function isBlackPixel(data: ArrayLike<number>, index: number, threshold: number): boolean {
  const alpha = data[index + 3] ?? 255;
  if (alpha < 128) return false;
  return luminance(data[index] ?? 255, data[index + 1] ?? 255, data[index + 2] ?? 255) < threshold;
}

/**
 * Pack an RGBA bitmap into 1-bit rows, MSB first, bit=1 for black.
 * Width must be a multiple of 8 so each row lands on whole bytes.
 */
export function packMonochromeRaster(image: RasterImage, threshold = DEFAULT_THRESHOLD): PackedRaster {
  const { width, height, data } = image;
  if (width <= 0 || height <= 0) throw new Error("Rasterafbeelding heeft geen pixels.");
  if (width % 8 !== 0) throw new Error("Rasterbreedte moet een veelvoud van 8 pixels zijn.");
  if (data.length < width * height * 4) throw new Error("Rasterafbeelding is onvolledig.");

  const bytesPerRow = width / 8;
  const bytes = new Uint8Array(bytesPerRow * height);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = (y * width + x) * 4;
      if (!isBlackPixel(data, pixel, threshold)) continue;
      const byteIndex = y * bytesPerRow + (x >> 3);
      bytes[byteIndex] |= 0x80 >> (x & 7);
    }
  }

  return { width, height, bytesPerRow, bytes };
}

/** Pack a 384 px-wide printer bitmap (48 bytes per row). */
export function packPrinterRaster(image: RasterImage, threshold = DEFAULT_THRESHOLD): PackedRaster {
  if (image.width !== PRINTER_WIDTH_PX) {
    throw new Error(`Printerbitmap moet ${PRINTER_WIDTH_PX} pixels breed zijn.`);
  }
  const packed = packMonochromeRaster(image, threshold);
  if (packed.bytesPerRow !== PRINTER_BYTES_PER_ROW) {
    throw new Error("Printerbitmap heeft een onverwachte rijbreedte.");
  }
  return packed;
}

export function canvasToPrinterRaster(canvas: HTMLCanvasElement, threshold = DEFAULT_THRESHOLD): PackedRaster {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Kan het printcanvas niet lezen.");
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  return packPrinterRaster({ width: image.width, height: image.height, data: image.data }, threshold);
}
