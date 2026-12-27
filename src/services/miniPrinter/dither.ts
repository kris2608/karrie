export type GrayImage = {
  width: number;
  height: number;
  /** Row-major luminance, 0 = black, 255 = white. */
  data: Float32Array | number[];
};

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/** Convert an RGBA buffer to grayscale luminance. Transparent pixels become white. */
export function rgbaToGray(data: ArrayLike<number>, width: number, height: number): Float32Array {
  const gray = new Float32Array(width * height);
  for (let index = 0; index < width * height; index += 1) {
    const pixel = index * 4;
    const alpha = data[pixel + 3] ?? 255;
    if (alpha < 128) {
      gray[index] = 255;
      continue;
    }
    gray[index] = luminance(data[pixel] ?? 255, data[pixel + 1] ?? 255, data[pixel + 2] ?? 255);
  }
  return gray;
}

function atkinsonOffset(width: number, x: number, y: number, dx: number, dy: number): number | null {
  const nx = x + dx;
  const ny = y + dy;
  if (nx < 0 || nx >= width || ny < 0) return null;
  return ny * width + nx;
}

/**
 * Atkinson dither: punchy contrast and clean whites on 203 DPI thermal paper.
 * Distributes 6/8 of the error so highlights stay open.
 */
export function atkinsonDither(gray: ArrayLike<number>, width: number, height: number): Uint8Array {
  const work = Float32Array.from(gray);
  const out = new Uint8Array(width * height);
  const neighbors: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [2, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
    [0, 2],
  ];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const old = work[index] ?? 255;
      const next = old < 128 ? 0 : 255;
      out[index] = next;
      const error = (old - next) / 8;
      for (const [dx, dy] of neighbors) {
        const target = atkinsonOffset(width, x, y, dx, dy);
        if (target === null || target >= work.length) continue;
        work[target] = (work[target] ?? 255) + error;
      }
    }
  }
  return out;
}

/** Write a 1-bit Atkinson result back into an RGBA buffer as pure black or white. */
export function writeMonoRgba(target: Uint8ClampedArray | Uint8Array, mono: ArrayLike<number>): void {
  for (let index = 0; index < mono.length; index += 1) {
    const value = (mono[index] ?? 255) < 128 ? 0 : 255;
    const pixel = index * 4;
    target[pixel] = value;
    target[pixel + 1] = value;
    target[pixel + 2] = value;
    target[pixel + 3] = 255;
  }
}

/** Near-white illustration backgrounds stay blank thermal paper. */
export const THERMAL_WHITE_CUTOFF = 238;
/** Mild gamma above 1 darkens pastel edges without crushing already-dark art. */
export const THERMAL_CONTRAST_GAMMA = 1.16;

/**
 * Prep grayscale icon/logo pixels for 203 DPI thermal paper:
 * snap near-white to pure white, then gently darken remaining midtones.
 */
export function enhanceThermalGray(gray: ArrayLike<number>): Float32Array {
  const out = new Float32Array(gray.length);
  const span = THERMAL_WHITE_CUTOFF - 1;
  for (let index = 0; index < gray.length; index += 1) {
    const luma = gray[index] ?? 255;
    if (luma >= THERMAL_WHITE_CUTOFF) {
      out[index] = 255;
      continue;
    }
    const t = Math.max(0, Math.min(1, luma / span));
    out[index] = span * t ** THERMAL_CONTRAST_GAMMA;
  }
  return out;
}

/** Atkinson-dither one RGBA region in place. Used for product icons and the header logo. */
export function ditherRgbaRegion(data: Uint8ClampedArray, width: number, height: number): void {
  const gray = enhanceThermalGray(rgbaToGray(data, width, height));
  writeMonoRgba(data, atkinsonDither(gray, width, height));
}

/** Snap near-black / near-white pixels so text and checkboxes stay sharp 1-bit. */
export function thresholdRgba(data: Uint8ClampedArray, threshold = 160): void {
  for (let pixel = 0; pixel < data.length; pixel += 4) {
    const alpha = data[pixel + 3] ?? 255;
    const black = alpha >= 128 && luminance(data[pixel] ?? 255, data[pixel + 1] ?? 255, data[pixel + 2] ?? 255) < threshold;
    const value = black ? 0 : 255;
    data[pixel] = value;
    data[pixel + 1] = value;
    data[pixel + 2] = value;
    data[pixel + 3] = 255;
  }
}
