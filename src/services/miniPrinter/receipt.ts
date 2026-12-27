import { PRINTER_WIDTH_PX } from "./constants";

export const TEST_RECEIPT_TITLE = "KARRIE";
export const TEST_RECEIPT_SUBTITLE = "Testprint gelukt!";
export const TEST_RECEIPT_ITEMS = ["Bananen", "Melk"] as const;

const RECEIPT_HEIGHT = 332;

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
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, size, size);
}

/** Crisp 384 px monochrome test slip for the 58 mm Crafts & Co. printer. */
export function drawTestReceipt(ctx: CanvasRenderingContext2D, now: Date): void {
  const width = PRINTER_WIDTH_PX;
  const height = RECEIPT_HEIGHT;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#000";
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, width - 16, height - 16);

  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.font = "900 46px Nunito, 'Trebuchet MS', sans-serif";
  ctx.fillText(TEST_RECEIPT_TITLE, width / 2, 52);

  ctx.font = "800 28px Nunito, 'Trebuchet MS', sans-serif";
  ctx.fillText(TEST_RECEIPT_SUBTITLE, width / 2, 98);

  ctx.font = "700 18px Nunito, 'Trebuchet MS', sans-serif";
  ctx.fillText(formatReceiptTimestamp(now), width / 2, 136);

  ctx.beginPath();
  ctx.moveTo(28, 164);
  ctx.lineTo(width - 28, 164);
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.font = "800 28px Nunito, 'Trebuchet MS', sans-serif";
  TEST_RECEIPT_ITEMS.forEach((item, index) => {
    const top = 188 + index * 48;
    drawCheckbox(ctx, 36, top, 28);
    ctx.fillText(item, 80, top + 16);
  });

  ctx.textAlign = "center";
  ctx.font = "700 16px Nunito, 'Trebuchet MS', sans-serif";
  ctx.fillText("58 mm · 384 px", width / 2, 304);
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
  canvas.height = RECEIPT_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Kan geen printcanvas maken.");
  drawTestReceipt(context, now);
  return canvas;
}
