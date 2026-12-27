import {
  BLE_BAND_DELAY_MS,
  BLE_CHUNK_SIZE,
  BLANK_GAP_MIN_ROWS,
  CMD_DENSITY_MEDIUM,
  CMD_ENABLE_AIYIN,
  CMD_ENABLE_LUJIANG,
  CMD_FEED_DOTS,
  CMD_FEED_RECEIPT,
  CMD_FORM_FEED,
  CMD_PAPER_CONTINUOUS,
  CMD_STOP_AIYIN,
  CMD_STOP_LUJIANG,
  CMD_WAKE,
  MAX_FEED_DOTS,
  MAX_RASTER_ROWS,
  PRINTER_BYTES_PER_ROW,
} from "./constants";

export type PrinterProtocol = "lujiang" | "aiyin";

export type PrintStepId = "enable" | "wake" | "density" | "paper" | "raster" | "feed" | "stop";

export type PrintStep = {
  id: PrintStepId;
  label: string;
  bytes: Uint8Array;
  /** Pause after this frame. Raster/feed bands use a shorter catch-up delay. */
  pauseMs?: number;
};

export const PRINTER_PROTOCOL_OPTIONS: ReadonlyArray<{ id: PrinterProtocol; label: string }> = [
  { id: "lujiang", label: "Standaard (F103)" },
  { id: "aiyin", label: "Alternatief (FE01)" },
];

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function step(id: PrintStepId, label: string, bytes: Uint8Array, pauseMs?: number): PrintStep {
  return pauseMs === undefined ? { id, label, bytes } : { id, label, bytes, pauseMs };
}

export function isBlankRasterRow(raster: Uint8Array, row: number, bytesPerRow = PRINTER_BYTES_PER_ROW): boolean {
  const start = row * bytesPerRow;
  const end = start + bytesPerRow;
  if (start < 0 || end > raster.length) throw new Error("Rasterrij valt buiten de bitmap.");
  for (let index = start; index < end; index += 1) {
    if (raster[index] !== 0) return false;
  }
  return true;
}

/** `ESC J n` paper feed, split into steps of at most `MAX_FEED_DOTS`. */
export function buildFeedDotsCommands(dots: number): Uint8Array[] {
  if (dots <= 0) return [];
  const commands: Uint8Array[] = [];
  let remaining = dots;
  while (remaining > 0) {
    const stepDots = Math.min(MAX_FEED_DOTS, remaining);
    commands.push(Uint8Array.of(0x1b, 0x4a, stepDots));
    remaining -= stepDots;
  }
  return commands;
}

/** ESC/POS GS v 0 raster header + packed bits. Mode 0, 48 bytes per row. */
export function buildRasterCommand(raster: Uint8Array, height: number, bytesPerRow = PRINTER_BYTES_PER_ROW): Uint8Array {
  if (height <= 0) throw new Error("Rasterhoogte moet groter dan 0 zijn.");
  if (raster.length !== bytesPerRow * height) throw new Error("Rastergegevens komen niet overeen met de hoogte.");
  const header = Uint8Array.of(0x1d, 0x76, 0x30, 0x00, bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff, height & 0xff, (height >> 8) & 0xff);
  return concatBytes([header, raster]);
}

export function splitRasterCommands(raster: Uint8Array, height: number, bytesPerRow = PRINTER_BYTES_PER_ROW): Uint8Array[] {
  if (height <= 0) throw new Error("Rasterhoogte moet groter dan 0 zijn.");
  if (raster.length !== bytesPerRow * height) throw new Error("Rastergegevens komen niet overeen met de hoogte.");
  const commands: Uint8Array[] = [];
  for (let row = 0; row < height; row += MAX_RASTER_ROWS) {
    const blockHeight = Math.min(MAX_RASTER_ROWS, height - row);
    const start = row * bytesPerRow;
    commands.push(buildRasterCommand(raster.subarray(start, start + blockHeight * bytesPerRow), blockHeight, bytesPerRow));
  }
  return commands;
}

function rasterSteps(raster: Uint8Array, height: number): PrintStep[] {
  return splitRasterCommands(raster, height).map((bytes) => {
    const chunks = Math.max(1, Math.ceil(bytes.length / BLE_CHUNK_SIZE));
    return step("raster", `Stap: raster (${chunks} chunks)`, bytes, BLE_BAND_DELAY_MS);
  });
}

function feedStepsForDots(dots: number): PrintStep[] {
  return buildFeedDotsCommands(dots).map((bytes) => step("feed", `Stap: feed ${bytes[2]}`, bytes, BLE_BAND_DELAY_MS));
}

type InkBand = { start: number; end: number };

/** Merge ink rows separated by fewer than `BLANK_GAP_MIN_ROWS` white lines into one band. */
export function collectInkBands(raster: Uint8Array, height: number, bytesPerRow = PRINTER_BYTES_PER_ROW): InkBand[] {
  const inkRows: number[] = [];
  for (let row = 0; row < height; row += 1) {
    if (!isBlankRasterRow(raster, row, bytesPerRow)) inkRows.push(row);
  }
  if (inkRows.length === 0) return [];

  const bands: InkBand[] = [];
  let start = inkRows[0] ?? 0;
  let previous = start;
  for (let index = 1; index < inkRows.length; index += 1) {
    const row = inkRows[index] ?? previous;
    if (row - previous - 1 >= BLANK_GAP_MIN_ROWS) {
      bands.push({ start, end: previous + 1 });
      start = row;
    }
    previous = row;
  }
  bands.push({ start, end: previous + 1 });
  return bands;
}

/**
 * Encode a tall bitmap as GS v 0 bands of at most 200 rows.
 * White gaps of 10+ rows become ESC J feeds so BLE skips zero-filled raster bytes.
 * A fully blank slip still sends raster so a test print cannot vanish.
 */
export function buildRasterBandSteps(raster: Uint8Array, height: number, bytesPerRow = PRINTER_BYTES_PER_ROW): PrintStep[] {
  if (height <= 0) throw new Error("Rasterhoogte moet groter dan 0 zijn.");
  if (raster.length !== bytesPerRow * height) throw new Error("Rastergegevens komen niet overeen met de hoogte.");

  const bands = collectInkBands(raster, height, bytesPerRow);
  if (bands.length === 0) return rasterSteps(raster, height);

  const steps: PrintStep[] = [];
  const first = bands[0]!;
  const last = bands[bands.length - 1]!;
  if (first.start >= BLANK_GAP_MIN_ROWS) steps.push(...feedStepsForDots(first.start));
  const firstStart = first.start >= BLANK_GAP_MIN_ROWS ? first.start : 0;
  const trailing = height - last.end;
  const lastEnd = trailing >= BLANK_GAP_MIN_ROWS ? last.end : height;

  for (let index = 0; index < bands.length; index += 1) {
    const band = bands[index]!;
    const start = index === 0 ? firstStart : band.start;
    const end = index === bands.length - 1 ? lastEnd : band.end;
    const sliceHeight = end - start;
    const slice = raster.subarray(start * bytesPerRow, end * bytesPerRow);
    steps.push(...rasterSteps(slice, sliceHeight));
    const next = bands[index + 1];
    if (next) {
      const gap = next.start - band.end;
      if (gap >= BLANK_GAP_MIN_ROWS) steps.push(...feedStepsForDots(gap));
    }
  }

  if (trailing >= BLANK_GAP_MIN_ROWS) steps.push(...feedStepsForDots(trailing));
  return steps;
}

/**
 * Crafts & Co. / DP-L1S continuous sequence as separate BLE frames.
 * Lujiang F103 skips `10 FF 84` (label-gap paper select). AiYin FE01 keeps it.
 */
export function buildPrintSteps(raster: Uint8Array, height: number, protocol: PrinterProtocol): PrintStep[] {
  const rasters = buildRasterBandSteps(raster, height);
  if (protocol === "aiyin") {
    return [
      step("density", "Stap: density", CMD_DENSITY_MEDIUM),
      step("paper", "Stap: paper", CMD_PAPER_CONTINUOUS),
      step("wake", "Stap: wake", CMD_WAKE),
      step("enable", "Stap: enable", CMD_ENABLE_AIYIN),
      ...rasters,
      step("feed", "Stap: feed/stop", CMD_FEED_RECEIPT),
      step("feed", "Stap: form feed", CMD_FORM_FEED),
      step("stop", "Stap: stop", CMD_STOP_AIYIN),
    ];
  }
  return [
    step("enable", "Stap: enable", CMD_ENABLE_LUJIANG),
    step("wake", "Stap: wake", CMD_WAKE),
    step("density", "Stap: density", CMD_DENSITY_MEDIUM),
    ...rasters,
    step("feed", "Stap: feed/stop", CMD_FEED_RECEIPT),
    step("stop", "Stap: stop", CMD_STOP_LUJIANG),
  ];
}

/**
 * Mechanical paper-feed only: enable, wake, ESC J 80 dots, stop.
 * No density, raster, or printhead heating.
 */
export function buildFeedSteps(protocol: PrinterProtocol): PrintStep[] {
  if (protocol === "aiyin") {
    return [
      step("enable", "Stap: enable", CMD_ENABLE_AIYIN),
      step("wake", "Stap: wake", CMD_WAKE),
      step("feed", "Stap: feed", CMD_FEED_DOTS),
      step("stop", "Stap: stop", CMD_STOP_AIYIN),
    ];
  }
  return [
    step("enable", "Stap: enable", CMD_ENABLE_LUJIANG),
    step("wake", "Stap: wake", CMD_WAKE),
    step("feed", "Stap: feed", CMD_FEED_DOTS),
    step("stop", "Stap: stop", CMD_STOP_LUJIANG),
  ];
}

export function chunkBytes(data: Uint8Array, size = BLE_CHUNK_SIZE): Uint8Array[] {
  if (size <= 0) throw new Error("Chunkgrootte moet groter dan 0 zijn.");
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < data.length; offset += size) {
    chunks.push(data.subarray(offset, Math.min(offset + size, data.length)));
  }
  return chunks;
}
