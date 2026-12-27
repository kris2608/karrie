import {
  BLE_CHUNK_SIZE,
  CMD_DENSITY_MEDIUM,
  CMD_ENABLE_AIYIN,
  CMD_ENABLE_LUJIANG,
  CMD_FEED_DOTS,
  CMD_FORM_FEED,
  CMD_PAPER_CONTINUOUS,
  CMD_STOP_AIYIN,
  CMD_STOP_LUJIANG,
  CMD_WAKE,
  MAX_RASTER_ROWS,
  PRINTER_BYTES_PER_ROW,
} from "./constants";

export type PrinterProtocol = "lujiang" | "aiyin";

export type PrintStepId = "enable" | "wake" | "density" | "paper" | "raster" | "feed" | "stop";

export type PrintStep = {
  id: PrintStepId;
  label: string;
  bytes: Uint8Array;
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

function step(id: PrintStepId, label: string, bytes: Uint8Array): PrintStep {
  return { id, label, bytes };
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
    return step("raster", `Stap: raster (${chunks} chunks)`, bytes);
  });
}

/**
 * Crafts & Co. / DP-L1S continuous sequence as separate BLE frames.
 * Lujiang F103 skips `10 FF 84` (label-gap paper select). AiYin FE01 keeps it.
 */
export function buildPrintSteps(raster: Uint8Array, height: number, protocol: PrinterProtocol): PrintStep[] {
  const rasters = rasterSteps(raster, height);
  if (protocol === "aiyin") {
    return [
      step("density", "Stap: density", CMD_DENSITY_MEDIUM),
      step("paper", "Stap: paper", CMD_PAPER_CONTINUOUS),
      step("wake", "Stap: wake", CMD_WAKE),
      step("enable", "Stap: enable", CMD_ENABLE_AIYIN),
      ...rasters,
      step("feed", "Stap: feed/stop", CMD_FEED_DOTS),
      step("feed", "Stap: form feed", CMD_FORM_FEED),
      step("stop", "Stap: stop", CMD_STOP_AIYIN),
    ];
  }
  return [
    step("enable", "Stap: enable", CMD_ENABLE_LUJIANG),
    step("wake", "Stap: wake", CMD_WAKE),
    step("density", "Stap: density", CMD_DENSITY_MEDIUM),
    ...rasters,
    step("feed", "Stap: feed/stop", CMD_FEED_DOTS),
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
