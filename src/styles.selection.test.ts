import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(import.meta.dirname, "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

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

function hasDeclaration(selector: string, property: string, value: string): boolean {
  const pattern = new RegExp(`${property}\\s*:\\s*${value}\\s*;`);
  return bodiesFor(selector).some((body) => pattern.test(body));
}

describe("Android long-press selection guards", () => {
  it("disables accidental selection and touch callouts across the PWA UI", () => {
    for (const selector of ["*", "*::before", "*::after"]) {
      expect(hasDeclaration(selector, "user-select", "none")).toBe(true);
      expect(hasDeclaration(selector, "-webkit-user-select", "none")).toBe(true);
      expect(hasDeclaration(selector, "-webkit-touch-callout", "none")).toBe(true);
    }
  });

  it("keeps product cards and their children from starting a native selection", () => {
    for (const selector of [".product-card", ".product-card *", ".product-card-shell *"]) {
      expect(hasDeclaration(selector, "user-select", "none")).toBe(true);
      expect(hasDeclaration(selector, "-webkit-user-select", "none")).toBe(true);
      expect(hasDeclaration(selector, "-webkit-touch-callout", "none")).toBe(true);
    }
  });

  it("stops product-card images from being dragged or selected", () => {
    expect(hasDeclaration(".product-card img", "-webkit-user-drag", "none")).toBe(true);
    expect(hasDeclaration(".product-card img", "pointer-events", "none")).toBe(true);
    expect(hasDeclaration(".product-card img", "user-select", "none")).toBe(true);
  });

  it("keeps category tabs and confirm buttons unselectable", () => {
    for (const selector of [".tab", ".tab *", ".pbtn", ".sheet-actions *"]) {
      expect(hasDeclaration(selector, "user-select", "none")).toBe(true);
      expect(hasDeclaration(selector, "-webkit-user-select", "none")).toBe(true);
      expect(hasDeclaration(selector, "-webkit-touch-callout", "none")).toBe(true);
    }
  });

  it("leaves inputs, textareas, selects, and contenteditable fields selectable", () => {
    for (const selector of [
      "input",
      "textarea",
      "select",
      '[contenteditable="true"]',
      '[contenteditable=""]',
      '[contenteditable="true"] *',
      '[contenteditable=""] *',
    ]) {
      expect(hasDeclaration(selector, "user-select", "text")).toBe(true);
      expect(hasDeclaration(selector, "-webkit-user-select", "text")).toBe(true);
      expect(hasDeclaration(selector, "-webkit-touch-callout", "default")).toBe(true);
    }
  });
});
