import { catalogIconSrc, isBundledCatalogId, productById } from "../../data/catalog";
import { productHeading } from "../../domain/productHeading";
import { retailerName } from "../../domain/retailers";
import type { Adventure, AdventureItem } from "../../domain/types";
import { listName } from "../../state/reducer";
import { photoUrl } from "../../storage/photos";
import { PRINTER_WIDTH_PX } from "./constants";
import { ditherRgbaRegion, thresholdRgba } from "./dither";

export const SHOPPING_RECEIPT_TITLE = "KARRIE";
export const SHOPPING_RECEIPT_FOOTER = "Veel speurplezier!";
export const SHOPPING_RECEIPT_DEFAULT_LIST = "Boodschappenlijstje";
/** Existing Karrie mascot, rasterized for the thermal header. */
export const SHOPPING_RECEIPT_LOGO_SRC = "/favicon.svg";
export const RECEIPT_ICON_SIZE = 96;
export const RECEIPT_LOGO_HEIGHT = 80;
export const RECEIPT_CHECKBOX_SIZE = 36;
export const RECEIPT_ICON_TIMEOUT_MS = 800;

const PAD_X = 16;
const HEADER_BOTTOM = 80;
const HEADER_TITLE_Y = 18;
const HEADER_LIST_Y = 42;
const HEADER_META_Y = 62;
const HEADER_RULE_Y = 74;
const LOGO_TOP = 4;
const LOGO_HEADER_SHIFT = RECEIPT_LOGO_HEIGHT + LOGO_TOP + 2;
const ROW_GAP = 10;
const ROW_PAD = 8;
const FOOTER_HEIGHT = 40;
const FOOTER_TEXT_Y = 18;
const NAME_SIZE = 24;
const NAME_LINE = 28;
const META_BLOCK = 20;
const ICON_GAP = 8;
const CHECKBOX_GAP = 8;
const NO_ICON_TEXT_GAP = 10;
const NAME_MAX_LINES = 3;
const FONT = "Nunito, 'Trebuchet MS', sans-serif";

export type ShoppingReceiptItem = {
  name: string;
  quantity: number;
  checked?: boolean;
  offer?: boolean;
  iconUrl?: string | null;
};

export type ShoppingReceiptInput = {
  title: string;
  store?: string;
  items: readonly ShoppingReceiptItem[];
  now?: Date;
};

export type LoadedReceiptIcon = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

export type ReceiptIconLoader = (url: string) => Promise<LoadedReceiptIcon | null>;

export type ReceiptRowLayout = {
  item: ShoppingReceiptItem;
  top: number;
  height: number;
  icon: boolean;
  nameX: number;
  nameWidth: number;
  lines: string[];
};

export type ShoppingReceiptLayout = {
  width: number;
  height: number;
  rows: ReceiptRowLayout[];
  footerTop: number;
};

export function formatCompactReceiptDate(now: Date): string {
  return new Intl.DateTimeFormat("nl-NL", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(now);
}

export function shoppingListPrintTitle(adventure: Pick<Adventure, "name">): string {
  return listName(adventure) ?? SHOPPING_RECEIPT_DEFAULT_LIST;
}

export function shoppingListPrintStore(adventure: Pick<Adventure, "store" | "retailer">): string | undefined {
  const typed = adventure.store?.trim();
  if (typed) return typed;
  return adventure.retailer ? retailerName(adventure.retailer) : undefined;
}

/** Catalog drawing, then a generated Karrie illustration. Pack photos stay off the thermal slip. */
export function shoppingReceiptIconUrl(item: Pick<AdventureItem, "productId" | "icon" | "illustrationId">): string | null {
  if (item.illustrationId) {
    const drawing = photoUrl(item.illustrationId);
    if (drawing) return drawing;
  }
  const catalogId = item.productId && isBundledCatalogId(item.productId) ? item.productId : item.icon;
  if (catalogId && isBundledCatalogId(catalogId)) return catalogIconSrc(catalogId) ?? null;
  const illustration = item.productId ? productById(item.productId)?.illustration : undefined;
  return illustration ? (catalogIconSrc(illustration) ?? null) : null;
}

export function shoppingReceiptItemsFromAdventure(
  adventure: Pick<Adventure, "items" | "categoryOrder">,
  offers: ReadonlyMap<string, boolean> = new Map(),
): ShoppingReceiptItem[] {
  const ordered = adventure.categoryOrder.flatMap((category) => adventure.items.filter((item) => item.category === category));
  const leftover = adventure.items.filter((item) => !adventure.categoryOrder.includes(item.category));
  const items = [...ordered, ...leftover];
  const open = items.filter((item) => item.status !== "found");
  const checked = items.filter((item) => item.status === "found");
  return [...open, ...checked].map((item) => ({
    name: productHeading({ name: item.name, brand: item.brand, packageSize: item.packageSize }).title,
    quantity: item.quantity,
    checked: item.status === "found",
    offer: Boolean(offers.get(item.id)),
    iconUrl: shoppingReceiptIconUrl(item),
  }));
}

export function wrapReceiptName(name: string, maxWidth: number, measure: (text: string) => number, maxLines = NAME_MAX_LINES): string[] {
  const words = name.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (measure(next) <= maxWidth || !current) {
      current = next;
      continue;
    }
    lines.push(current);
    current = word;
    if (lines.length === maxLines - 1) break;
  }
  if (lines.length < maxLines && current) lines.push(current);
  if (lines.length === maxLines) {
    const used = lines.join(" ");
    if (used.length < name.replace(/\s+/g, " ").trim().length) {
      let clipped = lines[maxLines - 1] ?? "";
      while (clipped.length > 1 && measure(`${clipped}…`) > maxWidth) clipped = clipped.slice(0, -1);
      lines[maxLines - 1] = `${clipped}…`;
    }
  }
  return lines.slice(0, maxLines);
}

function defaultMeasure(text: string): number {
  return text.length * (NAME_SIZE * 0.56);
}

function headerMetrics(hasLogo: boolean): {
  titleY: number;
  listY: number;
  metaY: number;
  ruleY: number;
  bottom: number;
} {
  const shift = hasLogo ? LOGO_HEADER_SHIFT : 0;
  return {
    titleY: HEADER_TITLE_Y + shift,
    listY: HEADER_LIST_Y + shift,
    metaY: HEADER_META_Y + shift,
    ruleY: HEADER_RULE_Y + shift,
    bottom: HEADER_BOTTOM + shift,
  };
}

export function layoutShoppingReceipt(
  input: ShoppingReceiptInput,
  options: { measure?: (text: string) => number; icons?: ReadonlyArray<boolean>; logo?: boolean } = {},
): ShoppingReceiptLayout {
  const measure = options.measure ?? defaultMeasure;
  const rows: ReceiptRowLayout[] = [];
  let top = headerMetrics(Boolean(options.logo)).bottom;
  input.items.forEach((item, index) => {
    const icon = options.icons?.[index] ?? Boolean(item.iconUrl);
    const nameX = icon
      ? PAD_X + RECEIPT_CHECKBOX_SIZE + CHECKBOX_GAP + RECEIPT_ICON_SIZE + ICON_GAP
      : PAD_X + RECEIPT_CHECKBOX_SIZE + NO_ICON_TEXT_GAP;
    const nameWidth = PRINTER_WIDTH_PX - PAD_X - nameX;
    const lines = wrapReceiptName(item.name, nameWidth, measure);
    const textHeight = lines.length * NAME_LINE + (item.quantity > 1 || item.offer ? META_BLOCK : 0);
    const height = Math.max(icon ? RECEIPT_ICON_SIZE : 0, RECEIPT_CHECKBOX_SIZE, textHeight) + ROW_PAD;
    rows.push({ item, top, height, icon, nameX, nameWidth, lines });
    top += height + ROW_GAP;
  });
  const footerTop = top + 2;
  return {
    width: PRINTER_WIDTH_PX,
    height: footerTop + FOOTER_HEIGHT,
    rows,
    footerTop,
  };
}

function drawDashedRule(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number): void {
  ctx.save();
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function drawCheckbox(ctx: CanvasRenderingContext2D, x: number, y: number, checked: boolean): void {
  ctx.save();
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, RECEIPT_CHECKBOX_SIZE, RECEIPT_CHECKBOX_SIZE);
  if (checked) {
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 19);
    ctx.lineTo(x + 15, y + 27);
    ctx.lineTo(x + 28, y + 10);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number): void {
  ctx.save();
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let point = 0; point < 5; point += 1) {
    const angle = -Math.PI / 2 + (point * 2 * Math.PI) / 5;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (point === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
    const inner = angle + Math.PI / 5;
    ctx.lineTo(cx + Math.cos(inner) * radius * 0.42, cy + Math.sin(inner) * radius * 0.42);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawOfferPill(ctx: CanvasRenderingContext2D, x: number, y: number): number {
  const label = "Actie";
  ctx.save();
  ctx.font = `800 12px ${FONT}`;
  const width = Math.ceil(ctx.measureText(label).width) + 12;
  const height = 16;
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const radius = 8;
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = "#000000";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + 6, y + height / 2 + 0.5);
  ctx.restore();
  return width;
}

function paintDitheredBitmap(
  ctx: CanvasRenderingContext2D,
  icon: LoadedReceiptIcon,
  x: number,
  y: number,
  width: number,
  height: number,
): boolean {
  try {
    const tile = document.createElement("canvas");
    tile.width = width;
    tile.height = height;
    const tileCtx = tile.getContext("2d", { willReadFrequently: true });
    if (!tileCtx) return false;
    tileCtx.fillStyle = "#ffffff";
    tileCtx.fillRect(0, 0, width, height);
    const image = tileCtx.createImageData(icon.width, icon.height);
    image.data.set(icon.data);
    const source = document.createElement("canvas");
    source.width = icon.width;
    source.height = icon.height;
    const sourceCtx = source.getContext("2d");
    if (!sourceCtx) return false;
    sourceCtx.putImageData(image, 0, 0);
    tileCtx.drawImage(source, 0, 0, width, height);
    const pixels = tileCtx.getImageData(0, 0, width, height);
    ditherRgbaRegion(pixels.data, width, height);
    tileCtx.putImageData(pixels, 0, 0);
    ctx.drawImage(tile, x, y);
    return true;
  } catch {
    return false;
  }
}

function paintIcon(
  ctx: CanvasRenderingContext2D,
  icon: LoadedReceiptIcon,
  x: number,
  y: number,
): boolean {
  return paintDitheredBitmap(ctx, icon, x, y, RECEIPT_ICON_SIZE, RECEIPT_ICON_SIZE);
}

function receiptLogoSize(logo: LoadedReceiptIcon): { width: number; height: number } {
  const height = RECEIPT_LOGO_HEIGHT;
  const width = Math.max(1, Math.round((Math.max(1, logo.width) / Math.max(1, logo.height)) * height));
  return { width, height };
}

function paintReceiptLogo(ctx: CanvasRenderingContext2D, logo: LoadedReceiptIcon, canvasWidth: number): boolean {
  const size = receiptLogoSize(logo);
  const x = Math.round((canvasWidth - size.width) / 2);
  return paintDitheredBitmap(ctx, logo, x, LOGO_TOP, size.width, size.height);
}

export function drawShoppingListReceipt(
  ctx: CanvasRenderingContext2D,
  input: ShoppingReceiptInput,
  icons: ReadonlyArray<LoadedReceiptIcon | null> = [],
  logo: LoadedReceiptIcon | null = null,
): ShoppingReceiptLayout {
  const now = input.now ?? new Date();
  const measure = (text: string) => {
    ctx.font = `800 ${NAME_SIZE}px ${FONT}`;
    return ctx.measureText(text).width;
  };
  const layout = layoutShoppingReceipt(input, {
    measure,
    icons: input.items.map((_, index) => Boolean(icons[index])),
    logo: Boolean(logo),
  });
  const header = headerMetrics(Boolean(logo));

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  let logoPainted = false;
  if (logo) logoPainted = paintReceiptLogo(ctx, logo, layout.width);

  ctx.font = `800 28px ${FONT}`;
  ctx.fillText(SHOPPING_RECEIPT_TITLE, layout.width / 2, header.titleY);

  ctx.font = `800 18px ${FONT}`;
  ctx.fillText(input.title || SHOPPING_RECEIPT_DEFAULT_LIST, layout.width / 2, header.listY);

  const meta = [input.store?.trim(), formatCompactReceiptDate(now)].filter(Boolean).join("  ·  ");
  ctx.font = `700 13px ${FONT}`;
  ctx.fillText(meta, layout.width / 2, header.metaY);

  drawDashedRule(ctx, PAD_X, layout.width - PAD_X, header.ruleY);

  layout.rows.forEach((row, index) => {
    const boxY = row.top + Math.max(0, (row.height - RECEIPT_CHECKBOX_SIZE) / 2);
    drawCheckbox(ctx, PAD_X, boxY, Boolean(row.item.checked));

    let textX = row.nameX;
    const icon = icons[index];
    if (row.icon && icon) {
      const iconY = row.top + Math.max(0, (row.height - RECEIPT_ICON_SIZE) / 2);
      const painted = paintIcon(ctx, icon, PAD_X + RECEIPT_CHECKBOX_SIZE + CHECKBOX_GAP, iconY);
      if (!painted) textX = PAD_X + RECEIPT_CHECKBOX_SIZE + NO_ICON_TEXT_GAP;
    }

    ctx.fillStyle = "#000000";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `800 ${NAME_SIZE}px ${FONT}`;
    const hasMeta = row.item.quantity > 1 || Boolean(row.item.offer);
    const textBlock = row.lines.length * NAME_LINE + (hasMeta ? META_BLOCK : 0);
    const textTop = row.top + Math.max(0, (row.height - textBlock) / 2);
    row.lines.forEach((line, lineIndex) => {
      ctx.fillText(line, textX, textTop + lineIndex * NAME_LINE);
    });

    let metaX = textX;
    const metaY = textTop + row.lines.length * NAME_LINE + 1;
    if (row.item.quantity > 1) {
      ctx.font = `800 14px ${FONT}`;
      const qty = `${row.item.quantity}×`;
      ctx.fillText(qty, metaX, metaY);
      metaX += ctx.measureText(qty).width + 8;
    }
    if (row.item.offer) drawOfferPill(ctx, metaX, metaY);

    if (index < layout.rows.length - 1) {
      drawDashedRule(ctx, PAD_X, layout.width - PAD_X, row.top + row.height + ROW_GAP / 2);
    }
  });

  drawStar(ctx, layout.width / 2 - 92, layout.footerTop + FOOTER_TEXT_Y, 7);
  drawStar(ctx, layout.width / 2 + 92, layout.footerTop + FOOTER_TEXT_Y, 7);
  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 16px ${FONT}`;
  ctx.fillText(SHOPPING_RECEIPT_FOOTER, layout.width / 2, layout.footerTop + FOOTER_TEXT_Y);

  try {
    const pixels = ctx.getImageData(0, 0, layout.width, layout.height);
    thresholdRgba(pixels.data);
    ctx.putImageData(pixels, 0, 0);
    // Restore dithered icon tiles: thresholding after the fact would flatten Atkinson.
    layout.rows.forEach((row, index) => {
      const icon = icons[index];
      if (!row.icon || !icon) return;
      const iconY = Math.round(row.top + Math.max(0, (row.height - RECEIPT_ICON_SIZE) / 2));
      const iconX = PAD_X + RECEIPT_CHECKBOX_SIZE + CHECKBOX_GAP;
      paintIcon(ctx, icon, iconX, iconY);
    });
    if (logo && logoPainted) paintReceiptLogo(ctx, logo, layout.width);
  } catch {
    // Mock contexts in unit tests skip pixel post-processing.
  }

  return layout;
}

const RECEIPT_LOGO_RASTER_PX = 240;

/** Rasterize the Karrie mascot onto a square white tile so SVG viewBox size cannot squash it. */
export async function loadReceiptLogo(timeoutMs = RECEIPT_ICON_TIMEOUT_MS): Promise<LoadedReceiptIcon | null> {
  if (typeof Image === "undefined") return null;
  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = (value: LoadedReceiptIcon | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    image.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = RECEIPT_LOGO_RASTER_PX;
        canvas.height = RECEIPT_LOGO_RASTER_PX;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) {
          finish(null);
          return;
        }
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        finish({ width: canvas.width, height: canvas.height, data: pixels.data });
      } catch {
        finish(null);
      }
    };
    image.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };
    image.src = SHOPPING_RECEIPT_LOGO_SRC;
  });
}

export async function loadReceiptIcon(url: string, timeoutMs = RECEIPT_ICON_TIMEOUT_MS): Promise<LoadedReceiptIcon | null> {
  if (typeof Image === "undefined") return null;
  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = (value: LoadedReceiptIcon | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    image.crossOrigin = "anonymous";
    image.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, image.naturalWidth || image.width);
        canvas.height = Math.max(1, image.naturalHeight || image.height);
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) {
          finish(null);
          return;
        }
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        finish({ width: canvas.width, height: canvas.height, data: pixels.data });
      } catch {
        finish(null);
      }
    };
    image.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };
    image.src = url;
  });
}

export async function renderShoppingListReceiptCanvas(
  input: ShoppingReceiptInput,
  loadIcon: ReceiptIconLoader = loadReceiptIcon,
  loadLogo: () => Promise<LoadedReceiptIcon | null> = loadReceiptLogo,
): Promise<HTMLCanvasElement> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Canvas still prints with the fallback stack.
    }
  }

  const [icons, logo] = await Promise.all([
    Promise.all(
      input.items.map(async (item) => {
        if (!item.iconUrl) return null;
        try {
          return await loadIcon(item.iconUrl);
        } catch {
          return null;
        }
      }),
    ),
    loadLogo().catch(() => null),
  ]);

  const probe = document.createElement("canvas").getContext("2d");
  const measure = (text: string) => {
    if (!probe) return defaultMeasure(text);
    probe.font = `800 ${NAME_SIZE}px ${FONT}`;
    return probe.measureText(text).width;
  };
  const layout = layoutShoppingReceipt(input, {
    measure,
    icons: icons.map((icon) => Boolean(icon)),
    logo: Boolean(logo),
  });

  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Kan geen printcanvas maken.");
  drawShoppingListReceipt(context, input, icons, logo);
  return canvas;
}
