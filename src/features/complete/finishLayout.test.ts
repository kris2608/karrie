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

describe("finish screen scratch layout", () => {
  it("makes the scratch circle the large hero and drops the tall chest stack", () => {
    expect(css).not.toMatch(/\.chest-wrap/);
    expect(css).not.toMatch(/\.complete-stage/);
    const scratch = bodiesFor(".scratch-card").join("\n");
    expect(scratch).toMatch(/min\(248px,\s*70vw\)/);
    expect(bodiesFor(".complete-mascot").join("\n")).toMatch(/min\(84px,\s*22vw\)/);
    expect(bodiesFor(".complete-celebrate-mascot").join("\n")).toMatch(/min\(240px,\s*62vw\)/);
    expect(bodiesFor(".vriendje-spotlight-art").join("\n")).toMatch(/min\(240px,\s*68vw\)/);
  });

  it("centers a rounded scratch card without pinning a bottom action", () => {
    expect(bodiesFor(".complete.is-scratch").join("\n")).toMatch(/justify-content:\s*center/);
    expect(bodiesFor(".complete-scratch").join("\n")).toMatch(/justify-content:\s*center/);
    expect(bodiesFor(".sticker-prize").join("\n")).toMatch(/border-radius:\s*28px/);
    expect(bodiesFor(".complete-actions").join("\n")).not.toMatch(/margin-top:\s*auto/);
    expect(css).not.toMatch(/\.scratch-hint/);
  });
});
