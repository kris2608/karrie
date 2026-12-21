import type { DecodeHintType as Hint } from "@zxing/library";
import { canonicalEan, type EanFormat } from "../../domain/ean";
import {
  bandGeometry,
  mapPointsFromRotatedClockwise,
  NATIVE_CROP,
  pointsFromBox,
  pointsFromSegment,
  SCAN_CROP,
  type BandGeometry,
  type BarcodePoint,
  type CropFraction,
} from "./barcodeGeometry";

export type { BandGeometry, BarcodePoint };
export type Decoded = { code: string; format: EanFormat; points?: BarcodePoint[] };
type Decode = (canvas: HTMLCanvasElement) => Promise<Decoded | null>;
export type BarcodeReader = { kind: "native" | "zxing"; live: Decode; still: Decode };

export const READER_RULES = {
  intervalMs: 150,
  /** Wide, tall centre crop so vertical bottle barcodes stay in view without decoding the whole frame. */
  cropWidth: SCAN_CROP.width,
  cropHeight: SCAN_CROP.height,
  liveWidth: 960,
  stillSide: 1600,
};

export const CONFIRM_RULES = {
  needed: 2,
  /** Two matching reads inside this window still confirm, even if a blurry frame sits in between. */
  windowMs: 700,
  windowTicks: 4,
};

const NATIVE: Record<string, EanFormat> = { ean_13: "ean-13", ean_8: "ean-8", upc_a: "upc-a", upc_e: "upc-e" };

type NativeHit = {
  rawValue: string;
  format: string;
  cornerPoints?: { x: number; y: number }[];
  boundingBox?: { x: number; y: number; width: number; height: number };
};
type NativeDetector = { detect: (source: CanvasImageSource) => Promise<NativeHit[]> };
type NativeDetectorClass = { new (options: { formats: string[] }): NativeDetector; getSupportedFormats?: () => Promise<string[]> };

function nativePoints(hit: NativeHit): BarcodePoint[] | undefined {
  const corners = hit.cornerPoints?.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  if (corners && corners.length >= 4) return corners.slice(0, 4).map((point) => ({ x: point.x, y: point.y }));
  if (corners && corners.length === 2) return pointsFromSegment(corners[0], corners[1]);
  if (corners && corners.length === 3) return [...corners, corners[0]].slice(0, 4);
  if (hit.boundingBox && hit.boundingBox.width > 0 && hit.boundingBox.height > 0) return pointsFromBox(hit.boundingBox);
  return undefined;
}

/** Android Chrome has a built-in detector; it is faster and lighter than decoding in JavaScript. */
async function nativeReader(): Promise<BarcodeReader | null> {
  const Native = (globalThis as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
  if (!Native) return null;
  try {
    const supported = (await Native.getSupportedFormats?.()) ?? [];
    const formats = Object.keys(NATIVE).filter((format) => supported.includes(format));
    if (!formats.includes("ean_13")) return null;
    const detector = new Native({ formats });
    const decode: Decode = async (canvas) => {
      const hit = (await detector.detect(canvas)).find((entry) => NATIVE[entry.format]);
      if (!hit) return null;
      const points = nativePoints(hit);
      return { code: hit.rawValue, format: NATIVE[hit.format], ...(points && { points }) };
    };
    return { kind: "native", live: decode, still: decode };
  } catch {
    return null;
  }
}

function zxingPoints(result: { getResultPoints?: () => { getX(): number; getY(): number }[] | null }): BarcodePoint[] | undefined {
  const raw = result.getResultPoints?.() ?? null;
  if (!raw?.length) return undefined;
  const points = raw
    .filter((point) => point && Number.isFinite(point.getX()) && Number.isFinite(point.getY()))
    .map((point) => ({ x: point.getX(), y: point.getY() }));
  if (points.length >= 4) return points.slice(0, 4);
  if (points.length === 3) return points;
  if (points.length === 2) return pointsFromSegment(points[0], points[1]);
  return undefined;
}

/** iOS Safari and others: ZXing, loaded only when the camera opens. */
async function zxingReader(): Promise<BarcodeReader> {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
  const formats: Partial<Record<number, EanFormat>> = {
    [BarcodeFormat.EAN_13]: "ean-13",
    [BarcodeFormat.EAN_8]: "ean-8",
    [BarcodeFormat.UPC_A]: "upc-a",
    [BarcodeFormat.UPC_E]: "upc-e",
  };
  const reader = (tryHarder: boolean) => {
    const hints = new Map<Hint, unknown>([
      [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]],
      [DecodeHintType.TRY_HARDER, tryHarder],
    ]);
    const zxing = new BrowserMultiFormatReader(hints);
    return async (canvas: HTMLCanvasElement): Promise<Decoded | null> => {
      try {
        const result = zxing.decodeFromCanvas(canvas);
        const format = formats[result.getBarcodeFormat()];
        if (!format) return null;
        const points = zxingPoints(result);
        return { code: result.getText(), format, ...(points && { points }) };
      } catch {
        return null;
      }
    };
  };
  return { kind: "zxing", live: reader(false), still: reader(true) };
}

let shared: Promise<BarcodeReader | null> | null = null;

/** One reader for the whole app; null when neither the native detector nor ZXing can load. */
export function barcodeReader(): Promise<BarcodeReader | null> {
  shared ??= nativeReader()
    .then((native) => native ?? zxingReader())
    .catch(() => {
      shared = null;
      return null;
    });
  return shared;
}

/**
 * Accepts a code once it was read twice inside a short window of ticks, and reports each code
 * only once per camera session. A blank or blurry frame does not wipe the first match.
 */
export function createConfirmation(now: () => number = Date.now) {
  const hits: { ean: string; at: number; tick: number }[] = [];
  const reported = new Set<string>();
  let tick = 0;
  return (hit: Decoded | null): string | null => {
    tick += 1;
    const at = now();
    while (hits.length && (at - hits[0].at > CONFIRM_RULES.windowMs || tick - hits[0].tick > CONFIRM_RULES.windowTicks)) {
      hits.shift();
    }
    if (!hit) return null;
    const ean = canonicalEan(hit.code, hit.format);
    if (!ean) return null;
    hits.push({ ean, at, tick });
    if (hits.filter((entry) => entry.ean === ean).length < CONFIRM_RULES.needed) return null;
    if (reported.has(ean)) return null;
    reported.add(ean);
    return ean;
  };
}

/** Draws a centre crop of the source, scaled down, into the canvas. */
export function drawBand(
  source: CanvasImageSource,
  width: number,
  height: number,
  canvas: HTMLCanvasElement,
  maxWidth: number,
  crop: CropFraction = SCAN_CROP,
): BandGeometry | null {
  const band = bandGeometry(width, height, maxWidth, crop);
  if (!band) return null;
  canvas.width = band.canvasWidth;
  canvas.height = band.canvasHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(source, band.cropX, band.cropY, band.cropW, band.cropH, 0, 0, canvas.width, canvas.height);
  return band;
}

/** Rotate a decode canvas 90° clockwise so ZXing can read vertical barcodes. */
export function rotateCanvasClockwise(source: HTMLCanvasElement): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = source.height;
  canvas.height = source.width;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.translate(canvas.width, 0);
  context.rotate(Math.PI / 2);
  context.drawImage(source, 0, 0);
  return canvas;
}

export function decodePointsFromRotation(hit: Decoded, sourceHeight: number): Decoded {
  if (!hit.points?.length) return hit;
  return { ...hit, points: mapPointsFromRotatedClockwise(hit.points, sourceHeight) };
}

export function liveCropFor(kind: BarcodeReader["kind"]): CropFraction {
  return kind === "native" ? NATIVE_CROP : SCAN_CROP;
}

/** A barcode in a gallery picture: the whole picture first, scaled down, then the centre band. */
export async function decodeStill(image: HTMLImageElement): Promise<string | null> {
  const reader = await barcodeReader();
  if (!reader) return null;
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, READER_RULES.stillSide / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const attempt of [() => true as const, () => Boolean(drawBand(image, width, height, canvas, READER_RULES.stillSide))]) {
    if (!attempt()) continue;
    const hit = await reader.still(canvas).catch(() => null);
    const ean = hit && canonicalEan(hit.code, hit.format);
    if (ean) return ean;
    if (reader.kind === "zxing") {
      const rotated = rotateCanvasClockwise(canvas);
      const turned = rotated ? await reader.still(rotated).catch(() => null) : null;
      const rotatedEan = turned && canonicalEan(turned.code, turned.format);
      if (rotatedEan) return rotatedEan;
    }
  }
  return null;
}
