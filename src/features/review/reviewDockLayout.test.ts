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

describe("review dock button balance", () => {
  it("gives Bewaar and Start speurtocht equal columns, height, and a single-line label", () => {
    const pair = bodiesFor(".dock-review.dock-fixed.dock-review-pair").join("\n");
    expect(pair).toMatch(/display:\s*grid/);
    expect(pair).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/);

    const buttons = [
      ...bodiesFor(".dock-review.dock-fixed > .pbtn"),
      ...bodiesFor(".dock-review.dock-fixed .review-dock-save"),
      ...bodiesFor(".dock-review.dock-fixed .review-dock-start"),
    ].join("\n");
    expect(buttons).toMatch(/min-height:\s*52px/);
    expect(buttons).toMatch(/height:\s*52px/);
    expect(buttons).toMatch(/white-space:\s*nowrap/);
    expect(buttons).toMatch(/border-radius:\s*var\(--radius-pill\)/);
    expect(bodiesFor(".dock-review.dock-fixed .review-dock-save").join("\n")).not.toMatch(/flex:\s*none/);
  });

  it("keeps Start speurtocht on one line on narrow phones", () => {
    expect(css).toMatch(
      /@media \(max-width: 380px\) \{[\s\S]*?\.dock-review\.dock-fixed\.dock-review-pair \{[\s\S]*?grid-template-columns:\s*minmax\(0,\s*0\.92fr\)\s+minmax\(0,\s*1\.08fr\)/,
    );
  });
});
