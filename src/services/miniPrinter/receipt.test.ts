/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { PRINTER_WIDTH_PX } from "./constants";
import { drawTestReceipt, formatReceiptTimestamp, TEST_RECEIPT_ITEMS, TEST_RECEIPT_SUBTITLE, TEST_RECEIPT_TITLE } from "./receipt";

function mockContext(): CanvasRenderingContext2D & { texts: string[] } {
  const texts: string[] = [];
  const ctx = {
    texts,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fillText(text: string) {
      texts.push(text);
    },
  };
  return ctx as unknown as CanvasRenderingContext2D & { texts: string[] };
}

describe("drawTestReceipt", () => {
  it("draws a Dutch Karrie test slip with sample checklist items", () => {
    const ctx = mockContext();
    const now = new Date("2026-12-27T11:24:00");
    drawTestReceipt(ctx, now);
    expect(ctx.texts).toContain(TEST_RECEIPT_TITLE);
    expect(ctx.texts).toContain(TEST_RECEIPT_SUBTITLE);
    expect(ctx.texts).toContain(formatReceiptTimestamp(now));
    for (const item of TEST_RECEIPT_ITEMS) expect(ctx.texts).toContain(item);
    expect(PRINTER_WIDTH_PX).toBe(384);
  });
});
