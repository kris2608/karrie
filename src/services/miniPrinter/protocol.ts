import {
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

export function enableCommand(protocol: PrinterProtocol): Uint8Array {
  return protocol === "aiyin" ? CMD_ENABLE_AIYIN : CMD_ENABLE_LUJIANG;
}

export function stopCommand(protocol: PrinterProtocol): Uint8Array {
  return protocol === "aiyin" ? CMD_STOP_AIYIN : CMD_STOP_LUJIANG;
}

export function feedCommands(protocol: PrinterProtocol): Uint8Array[] {
  return protocol === "aiyin" ? [CMD_FEED_DOTS, CMD_FORM_FEED] : [CMD_FEED_DOTS];
}

/**
 * Full LuckPrinter job: enable, density, continuous paper, wake, raster, feed, stop.
 * Wrong enable/stop pairs are accepted over BLE but never printed, so the variant is explicit.
 */
export function buildPrintJob(raster: Uint8Array, height: number, protocol: PrinterProtocol): Uint8Array {
  return concatBytes([
    enableCommand(protocol),
    CMD_DENSITY_MEDIUM,
    CMD_PAPER_CONTINUOUS,
    CMD_WAKE,
    ...splitRasterCommands(raster, height),
    ...feedCommands(protocol),
    stopCommand(protocol),
  ]);
}

export function chunkBytes(data: Uint8Array, size = 100): Uint8Array[] {
  if (size <= 0) throw new Error("Chunkgrootte moet groter dan 0 zijn.");
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < data.length; offset += size) {
    chunks.push(data.subarray(offset, Math.min(offset + size, data.length)));
  }
  return chunks;
}
