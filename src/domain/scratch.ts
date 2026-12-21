export const SCRATCH_BRUSH_RADIUS = 22;
export const SCRATCH_REVEAL_RATIO = 0.4;

/** Share of sampled foil pixels whose alpha is cleared. */
export function foilClearedRatio(data: ArrayLike<number>, width: number, height: number, step = 4): number {
  if (width <= 0 || height <= 0 || data.length < 4) return 0;
  let cleared = 0;
  let total = 0;
  const stride = Math.max(1, Math.floor(step));
  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      total += 1;
      if ((data[(y * width + x) * 4 + 3] ?? 255) < 128) cleared += 1;
    }
  }
  return total ? cleared / total : 0;
}

export function shouldRevealFoil(ratio: number): boolean {
  return ratio >= SCRATCH_REVEAL_RATIO;
}
