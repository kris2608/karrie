import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { artIdOf, catalogIconSrc, isBundledCatalogId, productById, products } from "./catalog";

const ICON_DIR = join(process.cwd(), "public", "icons", "catalog");

describe("catalog WebP icons", () => {
  it("ships one matching file for every built-in catalog product and no orphans", () => {
    const files = readdirSync(ICON_DIR).filter((name) => name.endsWith(".webp"));
    const ids = products.filter((product) => isBundledCatalogId(product.id)).map((product) => product.id);
    const stems = files.map((name) => name.replace(/\.webp$/, ""));

    expect(ids).toHaveLength(102);
    expect(stems.sort()).toEqual([...ids].sort());
    expect(ids.filter((id) => !stems.includes(id))).toEqual([]);
    expect(stems.filter((id) => !ids.includes(id))).toEqual([]);
  });

  it("points bundled products at their own static icon", () => {
    expect(artIdOf(productById("ham")!)).toBe("ham");
    expect(artIdOf(productById("maaltijdsalade")!)).toBe("maaltijdsalade");
    expect(catalogIconSrc("appel")).toBe("/icons/catalog/appel.webp");
    expect(catalogIconSrc("pakket")).toBeUndefined();
  });
});
