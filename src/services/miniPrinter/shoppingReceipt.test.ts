/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRINTER_WIDTH_PX } from "./constants";
import {
  drawShoppingListReceipt,
  formatCompactReceiptDate,
  layoutShoppingReceipt,
  renderShoppingListReceiptCanvas,
  shoppingListPrintTitle,
  shoppingReceiptItemsFromAdventure,
  wrapReceiptName,
  RECEIPT_CHECKBOX_SIZE,
  RECEIPT_ICON_SIZE,
  RECEIPT_LOGO_HEIGHT,
  SHOPPING_RECEIPT_DEFAULT_LIST,
  SHOPPING_RECEIPT_FOOTER,
  SHOPPING_RECEIPT_LOGO_SRC,
  SHOPPING_RECEIPT_TITLE,
  type LoadedReceiptIcon,
  type ShoppingReceiptInput,
} from "./shoppingReceipt";

function mockContext(): CanvasRenderingContext2D & { texts: string[]; strokes: number; images: number } {
  const texts: string[] = [];
  const ctx = {
    texts,
    strokes: 0,
    images: 0,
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
    drawImage() {
      ctx.images += 1;
    },
  };
  return ctx as unknown as CanvasRenderingContext2D & { texts: string[]; strokes: number; images: number };
}

function sampleLogo(): LoadedReceiptIcon {
  const width = 8;
  const height = 8;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < data.length; index += 4) {
    data[index] = 0;
    data[index + 1] = 0;
    data[index + 2] = 0;
    data[index + 3] = 255;
  }
  return { width, height, data };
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
  it("uses toddler-sized 96 px icons, 36 px checkboxes, and an 80 px logo", () => {
    expect(RECEIPT_ICON_SIZE).toBe(96);
    expect(RECEIPT_CHECKBOX_SIZE).toBe(36);
    expect(RECEIPT_LOGO_HEIGHT).toBe(80);
  });

  it("uses the 58 mm printhead width and wraps long names to at most three lines", () => {
    const layout = layoutShoppingReceipt(sample, {
      measure: (text) => text.length * 12,
      icons: [true, false, false],
    });
    expect(layout.width).toBe(PRINTER_WIDTH_PX);
    expect(layout.rows).toHaveLength(3);
    expect(layout.rows[0]?.icon).toBe(true);
    expect(layout.rows[0]?.height).toBeGreaterThanOrEqual(RECEIPT_ICON_SIZE);
    expect(layout.rows[1]?.icon).toBe(false);
    expect(layout.rows[1]?.lines.length).toBeGreaterThan(1);
    expect(layout.rows[1]?.lines.length).toBeLessThanOrEqual(3);
    expect(layout.height).toBeGreaterThan(layout.footerTop);
    expect(layout.rows[0]?.top).toBeLessThanOrEqual(80);
    expect(layout.height).toBeLessThan(520);
  });

  it("gives the product name about 200–210 px beside a 96 px icon", () => {
    const layout = layoutShoppingReceipt(sample, { icons: [true, false, false] });
    expect(layout.rows[0]!.nameWidth).toBeGreaterThanOrEqual(200);
    expect(layout.rows[0]!.nameWidth).toBeLessThanOrEqual(210);
  });

  it("leaves extra header room when the Karrie logo is present", () => {
    const withoutLogo = layoutShoppingReceipt(sample, { icons: [true, false, false] });
    const withLogo = layoutShoppingReceipt(sample, { icons: [true, false, false], logo: true });
    expect(withLogo.rows[0]!.top).toBeGreaterThan(withoutLogo.rows[0]!.top);
    expect(withLogo.height).toBe(withoutLogo.height + (withLogo.rows[0]!.top - withoutLogo.rows[0]!.top));
  });

  it("gives a missing icon the full name width", () => {
    const withIcon = layoutShoppingReceipt(sample, { icons: [true, false, false] });
    const withoutIcon = layoutShoppingReceipt(sample, { icons: [false, false, false] });
    expect(withoutIcon.rows[0]!.nameWidth).toBeGreaterThan(withIcon.rows[0]!.nameWidth);
  });

  it("wraps with an ellipsis when three lines are not enough", () => {
    const lines = wrapReceiptName("Superlange productnaam die echt niet past in drie regels", 80, (text) => text.length * 10);
    expect(lines).toHaveLength(3);
    expect(lines[2]?.endsWith("…")).toBe(true);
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

  it("keeps the KARRIE text header when the logo is missing", () => {
    const ctx = mockContext();
    const layout = drawShoppingListReceipt(ctx, sample, [null, null, null], null);
    expect(ctx.texts[0]).toBe(SHOPPING_RECEIPT_TITLE);
    expect(layout.rows[0]?.top).toBeLessThanOrEqual(80);
    expect(ctx.images).toBe(0);
  });

  it("draws the Karrie logo above KARRIE when the bitmap is available", () => {
    const ctx = mockContext();
    const layout = drawShoppingListReceipt(ctx, sample, [null, null, null], sampleLogo());
    expect(ctx.texts).toContain(SHOPPING_RECEIPT_TITLE);
    expect(layout.rows[0]!.top).toBeGreaterThan(80 + RECEIPT_LOGO_HEIGHT);
    expect(SHOPPING_RECEIPT_LOGO_SRC).toBe("/favicon.svg");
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

function installCanvasMock(): void {
  const createElement = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tagName: string, options?: ElementCreationOptions) => {
    if (tagName !== "canvas") return createElement(tagName, options);
    const canvas = {
      width: 0,
      height: 0,
      getContext() {
        return {
          fillStyle: "",
          strokeStyle: "",
          lineWidth: 1,
          font: "",
          textAlign: "left",
          textBaseline: "alphabetic",
          lineCap: "butt",
          lineJoin: "miter",
          fillRect() {},
          strokeRect() {},
          beginPath() {},
          closePath() {},
          moveTo() {},
          lineTo() {},
          arcTo() {},
          stroke() {},
          save() {},
          restore() {},
          setLineDash() {},
          fillText() {},
          measureText(text: string) {
            return { width: text.length * 12 };
          },
          drawImage() {},
          createImageData(width: number, height: number) {
            return { width, height, data: new Uint8ClampedArray(width * height * 4) };
          },
          getImageData(_x: number, _y: number, width: number, height: number) {
            return { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
          },
          putImageData() {},
        };
      },
    };
    return canvas as unknown as HTMLCanvasElement;
  });
}

describe("renderShoppingListReceiptCanvas", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("falls back to the KARRIE text header when the logo cannot be loaded", async () => {
    installCanvasMock();
    const canvas = await renderShoppingListReceiptCanvas(sample, async () => null, async () => null);
    const fallback = layoutShoppingReceipt(sample, {
      icons: [false, false, false],
      measure: (text) => text.length * 12,
    });
    expect(canvas.width).toBe(PRINTER_WIDTH_PX);
    expect(canvas.height).toBe(fallback.height);
  });

  it("grows the slip when the logo loader returns a bitmap", async () => {
    installCanvasMock();
    const withoutLogo = await renderShoppingListReceiptCanvas(sample, async () => null, async () => null);
    const withLogo = await renderShoppingListReceiptCanvas(sample, async () => null, async () => sampleLogo());
    expect(withLogo.height).toBeGreaterThan(withoutLogo.height);
  });
});
