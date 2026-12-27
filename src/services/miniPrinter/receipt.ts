import { PRINTER_WIDTH_PX } from "./constants";

export const TEST_RECEIPT_TITLE = "KARRIE";
export const TEST_RECEIPT_SUBTITLE = "Testprint gelukt!";
export const TEST_RECEIPT_ITEMS = ["Bananen", "Melk"] as const;

/** Compact slip so 20-byte BLE chunks finish quickly, with room under the dashed frame. */
export const TEST_RECEIPT_HEIGHT = 228;

export function formatReceiptTimestamp(now: Date): string {
  return new Intl.DateTimeFormat("nl-NL", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);
}

function drawCheckbox(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, size, size);
}

function drawDashedRule(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number): void {
  ctx.save();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

/** Crisp 384 px monochrome test slip for the 58 mm Crafts & Co. printer. */
export function drawTestReceipt(ctx: CanvasRenderingContext2D, now: Date): void {
  const width = PRINTER_WIDTH_PX;
  const height = TEST_RECEIPT_HEIGHT;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 6]);
  ctx.strokeRect(12, 12, width - 24, height - 28);
  ctx.restore();

  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.font = "800 36px Nunito, 'Trebuchet MS', sans-serif";
  ctx.fillText(TEST_RECEIPT_TITLE, width / 2, 40);

  ctx.font = "700 22px Nunito, 'Trebuchet MS', sans-serif";
  ctx.fillText(TEST_RECEIPT_SUBTITLE, width / 2, 74);

  ctx.font = "700 16px Nunito, 'Trebuchet MS', sans-serif";
  ctx.fillText(formatReceiptTimestamp(now), width / 2, 102);

  drawDashedRule(ctx, 36, width - 36, 122);

  ctx.textAlign = "left";
  ctx.font = "700 22px Nunito, 'Trebuchet MS', sans-serif";
  TEST_RECEIPT_ITEMS.forEach((item, index) => {
    const top = 138 + index * 32;
    drawCheckbox(ctx, 36, top, 22);
    ctx.fillText(item, 70, top + 12);
  });

  ctx.textAlign = "center";
  ctx.font = "700 14px Nunito, 'Trebuchet MS', sans-serif";
  ctx.fillText("58 mm · 384 px", width / 2, 196);
}

export async function renderTestReceiptCanvas(now = new Date()): Promise<HTMLCanvasElement> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Canvas still prints with the fallback stack.
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = PRINTER_WIDTH_PX;
  canvas.height = TEST_RECEIPT_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Kan geen printcanvas maken.");
  drawTestReceipt(context, now);
  return canvas;
}
