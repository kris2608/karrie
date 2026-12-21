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

describe("Nog te vinden sheet layout", () => {
  it("scrolls only the product grid and keeps a sticky footer", () => {
    expect(bodiesFor(".sheet-body:has(> .bekijk-lijstje)").join("\n")).toMatch(/overflow\s*:\s*hidden/);
    expect(bodiesFor(".bekijk-lijstje").join("\n")).toMatch(/flex-direction\s*:\s*column/);
    expect(bodiesFor(".bekijk-lijstje").join("\n")).toMatch(/max-height\s*:\s*100%/);
    expect(bodiesFor(".bekijk-lijstje-grid").join("\n")).toMatch(/overflow-y\s*:\s*auto/);
    expect(bodiesFor(".bekijk-lijstje-grid").join("\n")).toMatch(/scrollbar-width\s*:\s*none/);
    expect(bodiesFor(".bekijk-lijstje-foot").join("\n")).toMatch(/flex\s*:\s*none/);
    expect(bodiesFor(".bekijk-stop").join("\n")).toMatch(/min-height\s*:\s*40px/);
  });

  it("styles the hunt Lijst control as a compact pill", () => {
    const chip = bodiesFor(".shop-list-chip").join("\n");
    expect(chip).toMatch(/border-radius\s*:\s*var\(--radius-pill\)/);
    expect(chip).toMatch(/display\s*:\s*inline-flex/);
    expect(chip).not.toMatch(/border-radius\s*:\s*50%/);
  });
});
