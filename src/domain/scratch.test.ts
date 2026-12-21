import { describe, expect, it } from "vitest";
import { foilClearedRatio, SCRATCH_BRUSH_RADIUS, SCRATCH_REVEAL_RATIO, shouldRevealFoil } from "./scratch";

function foil(width: number, height: number, clear: (x: number, y: number) => boolean) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      data[i] = 200;
      data[i + 1] = 200;
      data[i + 2] = 200;
      data[i + 3] = clear(x, y) ? 0 : 255;
    }
  }
  return data;
}

describe("scratch foil", () => {
  it("uses a 22px brush and reveals at 40%", () => {
    expect(SCRATCH_BRUSH_RADIUS).toBe(22);
    expect(SCRATCH_REVEAL_RATIO).toBe(0.4);
    expect(shouldRevealFoil(0.39)).toBe(false);
    expect(shouldRevealFoil(0.4)).toBe(true);
  });

  it("measures how much foil is gone", () => {
    const intact = foil(8, 8, () => false);
    expect(foilClearedRatio(intact, 8, 8, 1)).toBe(0);
    const half = foil(8, 8, (x) => x < 4);
    expect(foilClearedRatio(half, 8, 8, 1)).toBe(0.5);
  });
});
