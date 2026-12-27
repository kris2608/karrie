/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { PRINTER_WIDTH_PX } from "./constants";
import {
  drawShoppingListReceipt,
  formatCompactReceiptDate,
  layoutShoppingReceipt,
  shoppingListPrintTitle,
  shoppingReceiptItemsFromAdventure,
  wrapReceiptName,
  SHOPPING_RECEIPT_DEFAULT_LIST,
  SHOPPING_RECEIPT_FOOTER,
  SHOPPING_RECEIPT_TITLE,
  type ShoppingReceiptInput,
} from "./shoppingReceipt";

function mockContext(): CanvasRenderingContext2D & { texts: string[]; strokes: number } {
  const texts: string[] = [];
  const ctx = {
    texts,
    strokes: 0,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    lineCap: "butt",
    lineJoin: "miter",
    fillRect() {},
    strokeRect() {
      ctx.strokes += 1;
    },
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    stroke() {
      ctx.strokes += 1;
    },
    save() {},
    restore() {},
    setLineDash() {},
    fillText(text: string) {
      texts.push(text);
    },
    measureText(text: string) {
      return { width: text.length * 12 };
    },
    getImageData() {
      throw new Error("no pixels");
    },
    drawImage() {},
  };
  return ctx as unknown as CanvasRenderingContext2D & { texts: string[]; strokes: number };
}

const sample: ShoppingReceiptInput = {
  title: "Boodschappenlijstje",
  store: "Jumbo",
  now: new Date("2026-12-27T11:24:00"),
  items: [
    { name: "Melk", quantity: 1, iconUrl: "/icons/catalog/melk.webp" },
    { name: "Volkorenbrood met zaden en pitten extra lang", quantity: 2, offer: true },
    { name: "Bananen", quantity: 1, checked: true },
  ],
};

describe("shopping receipt layout", () => {
  it("uses the 58 mm printhead width and wraps long names to two lines", () => {
    const layout = layoutShoppingReceipt(sample, {
      measure: (text) => text.length * 12,
      icons: [true, false, false],
    });
    expect(layout.width).toBe(PRINTER_WIDTH_PX);
    expect(layout.rows).toHaveLength(3);
    expect(layout.rows[0]?.icon).toBe(true);
    expect(layout.rows[1]?.icon).toBe(false);
    expect(layout.rows[1]?.lines.length).toBeGreaterThan(1);
    expect(layout.rows[1]?.lines.length).toBeLessThanOrEqual(2);
    expect(layout.height).toBeGreaterThan(layout.footerTop);
    expect(layout.rows[0]?.top).toBeLessThanOrEqual(80);
    expect(layout.height).toBeLessThan(360);
  });

  it("gives a missing icon the full name width", () => {
    const withIcon = layoutShoppingReceipt(sample, { icons: [true, false, false] });
    const withoutIcon = layoutShoppingReceipt(sample, { icons: [false, false, false] });
    expect(withoutIcon.rows[0]!.nameWidth).toBeGreaterThan(withIcon.rows[0]!.nameWidth);
  });

  it("wraps with an ellipsis when two lines are not enough", () => {
    const lines = wrapReceiptName("Superlange productnaam die echt niet past", 80, (text) => text.length * 10);
    expect(lines).toHaveLength(2);
    expect(lines[1]?.endsWith("…")).toBe(true);
  });
});

describe("drawShoppingListReceipt", () => {
  it("draws a Dutch checklist with quantity, Actie, and checked items", () => {
    const ctx = mockContext();
    drawShoppingListReceipt(ctx, sample, [null, null, null]);
    expect(ctx.texts).toContain(SHOPPING_RECEIPT_TITLE);
    expect(ctx.texts).toContain("Boodschappenlijstje");
    expect(ctx.texts).toContain("Jumbo  ·  " + formatCompactReceiptDate(sample.now!));
    expect(ctx.texts).toContain("Melk");
    expect(ctx.texts).toContain("2×");
    expect(ctx.texts).toContain("Actie");
    expect(ctx.texts).toContain("Bananen");
    expect(ctx.texts).toContain(SHOPPING_RECEIPT_FOOTER);
    expect(ctx.strokes).toBeGreaterThan(0);
  });

  it("still draws product names when every icon is missing", () => {
    const ctx = mockContext();
    drawShoppingListReceipt(
      ctx,
      {
        title: "Zaterdag",
        items: [{ name: "Kaas", quantity: 1, iconUrl: "/broken.webp" }],
      },
      [null],
    );
    expect(ctx.texts).toContain("Kaas");
    expect(ctx.texts).toContain("Zaterdag");
  });
});

describe("shoppingReceiptItemsFromAdventure", () => {
  it("prints open items first and checked items at the bottom", () => {
    const items = shoppingReceiptItemsFromAdventure({
      categoryOrder: ["dairy", "bakery"],
      items: [
        {
          id: "found-1",
          productId: "melk",
          name: "Melk",
          icon: "melk",
          category: "dairy",
          quantity: 1,
          status: "found",
        },
        {
          id: "open-1",
          productId: "brood",
          name: "Brood",
          icon: "brood",
          category: "bakery",
          quantity: 2,
          status: "pending",
        },
      ],
    });
    expect(items.map((item) => item.name)).toEqual(["Brood", "Melk"]);
    expect(items[0]?.checked).toBe(false);
    expect(items[1]?.checked).toBe(true);
    expect(items[0]?.quantity).toBe(2);
  });

  it("falls back to Boodschappenlijstje for the default list name", () => {
    expect(shoppingListPrintTitle({ name: "Boodschappenlijst" })).toBe(SHOPPING_RECEIPT_DEFAULT_LIST);
    expect(shoppingListPrintTitle({ name: "Zaterdag" })).toBe("Zaterdag");
  });
});
