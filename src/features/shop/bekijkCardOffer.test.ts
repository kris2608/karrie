import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(import.meta.dirname, "../../styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function bodiesFor(selector: string): string[] {
  const bodies: string[] = [];
  const rule = /([^{}]+)\{([^{}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = rule.exec(css))) {
    const selectors = match[1].split(",").map((part) => part.trim());
    if (selectors.includes(selector)) bodies.push(match[2]);
  }
  return bodies;
}

describe("Nog te vinden offer badge layout", () => {
  it("keeps Actie? in the tile flow instead of the top-right corner", () => {
    const tag = bodiesFor(".bekijk-card .offer-tag").join("\n");
    expect(tag).toMatch(/position\s*:\s*static/);
    expect(tag).not.toMatch(/position\s*:\s*absolute/);
    expect(tag).not.toMatch(/top\s*:/);
    expect(tag).not.toMatch(/right\s*:/);
    expect(bodiesFor(".bekijk-offer").join("\n")).toMatch(/justify-content\s*:\s*center/);
    expect(bodiesFor(".bekijk-card").join("\n")).toMatch(/height\s*:\s*100%/);
  });
});
