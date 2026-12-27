export const MINI_PRINTER_HEALTH_STORAGE_KEY = "karrie_mini_printer_health";

export const PRINTER_STATUS_COVER_OPEN = 0x02;
export const PRINTER_STATUS_OUT_OF_PAPER = 0x04;
export const PRINTER_STATUS_LOW_BATTERY = 0x08;
export const PRINTER_STATUS_OVERHEAT_A = 0x10;
export const PRINTER_STATUS_CHARGING = 0x20;
export const PRINTER_STATUS_OVERHEAT_B = 0x40;

export const PRINTER_WARNING_COVER_OPEN = "Klep van de printer staat open";
export const PRINTER_WARNING_OUT_OF_PAPER = "Het papier is op";
export const PRINTER_WARNING_LOW_BATTERY = "Batterij bijna leeg";
export const PRINTER_WARNING_OVERHEAT = "Printer is te warm, wacht heel even";
export const PRINTER_NOTE_CHARGING = "Aan het opladen";

export type MiniPrinterHealth = {
  batteryPercent: number | null;
  statusByte: number | null;
};

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function clampBatteryPercent(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** Parse `10 FF 50 F1` notify: 2 bytes `[status, percent]`, percent clamped to 0..100. */
export function parseBatteryPercent(bytes: Uint8Array | null | undefined): number | null {
  if (!bytes || bytes.length < 2) return null;
  return clampBatteryPercent(bytes[1] ?? 0);
}

/** Trailing percent field of a `10 FF 70` all-info ASCII reply, e.g. `...|88`. */
export function parseBatteryFromAllInfo(payload: string | Uint8Array | null | undefined): number | null {
  if (payload == null) return null;
  const text = typeof payload === "string" ? payload : new TextDecoder().decode(payload);
  const last = text.split("|").at(-1)?.trim() ?? "";
  if (!/^\d{1,3}$/.test(last)) return null;
  return clampBatteryPercent(Number(last));
}

function stripStatusPadding(bytes: Uint8Array): Uint8Array {
  let end = bytes.length;
  while (end > 0) {
    const value = bytes[end - 1] ?? 0;
    if (value === 0x00 || value === 0x0a || value === 0x0d) {
      end -= 1;
      continue;
    }
    break;
  }
  return end === bytes.length ? bytes : bytes.subarray(0, end);
}

function isAsciiOkReply(bytes: Uint8Array): boolean {
  const payload = stripStatusPadding(bytes);
  if (payload.length !== 2) return false;
  const first = payload[0] ?? 0;
  const second = payload[1] ?? 0;
  return (first === 0x4f || first === 0x6f) && (second === 0x4b || second === 0x6b);
}

/** Drop a leftover `0x4F` (`"O"`) that PR #74 stored after parsing ASCII `"OK"`. */
function sanitizeSavedStatusByte(statusByte: number): number | null {
  return statusByte === 0x4f ? null : statusByte;
}

/**
 * Parse `10 FF 40` notify.
 * ASCII `"OK"` is ready (`0x00`). `FF xx` is the documented error form.
 * A single byte is the status bitmask. Any other multi-byte payload is ignored.
 */
export function parsePrinterStatusByte(bytes: Uint8Array | null | undefined): number | null {
  if (!bytes || bytes.length === 0) return null;
  if (isAsciiOkReply(bytes)) return 0x00;
  if (bytes.length === 2 && bytes[0] === 0xff) return bytes[1] ?? null;
  if (bytes.length === 1) return bytes[0] ?? null;
  return null;
}

export function printerStatusWarnings(statusByte: number | null | undefined): string[] {
  if (statusByte == null) return [];
  const warnings: string[] = [];
  if ((statusByte & PRINTER_STATUS_COVER_OPEN) !== 0) warnings.push(PRINTER_WARNING_COVER_OPEN);
  if ((statusByte & PRINTER_STATUS_OUT_OF_PAPER) !== 0) warnings.push(PRINTER_WARNING_OUT_OF_PAPER);
  if ((statusByte & PRINTER_STATUS_LOW_BATTERY) !== 0) warnings.push(PRINTER_WARNING_LOW_BATTERY);
  if ((statusByte & PRINTER_STATUS_OVERHEAT_A) !== 0 || (statusByte & PRINTER_STATUS_OVERHEAT_B) !== 0) {
    warnings.push(PRINTER_WARNING_OVERHEAT);
  }
  return warnings;
}

export function printerStatusIsCharging(statusByte: number | null | undefined): boolean {
  return statusByte != null && (statusByte & PRINTER_STATUS_CHARGING) !== 0;
}

/** Faults that must stop a print before raster data is sent. Low battery is a warning only. */
export function printerStatusAbortMessage(statusByte: number | null | undefined): string | null {
  if (statusByte == null) return null;
  if ((statusByte & PRINTER_STATUS_COVER_OPEN) !== 0) return PRINTER_WARNING_COVER_OPEN;
  if ((statusByte & PRINTER_STATUS_OUT_OF_PAPER) !== 0) return PRINTER_WARNING_OUT_OF_PAPER;
  if ((statusByte & PRINTER_STATUS_OVERHEAT_A) !== 0 || (statusByte & PRINTER_STATUS_OVERHEAT_B) !== 0) {
    return PRINTER_WARNING_OVERHEAT;
  }
  return null;
}

export function isPrinterHardwareAbort(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.message === PRINTER_WARNING_COVER_OPEN ||
    error.message === PRINTER_WARNING_OUT_OF_PAPER ||
    error.message === PRINTER_WARNING_OVERHEAT
  );
}

export function readSavedPrinterHealth(
  storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): MiniPrinterHealth {
  try {
    const raw = storage?.getItem(MINI_PRINTER_HEALTH_STORAGE_KEY);
    if (!raw) return { batteryPercent: null, statusByte: null };
    const parsed = JSON.parse(raw) as Partial<MiniPrinterHealth>;
    return {
      batteryPercent: typeof parsed.batteryPercent === "number" ? clampBatteryPercent(parsed.batteryPercent) : null,
      statusByte:
        typeof parsed.statusByte === "number" ? sanitizeSavedStatusByte(parsed.statusByte & 0xff) : null,
    };
  } catch {
    return { batteryPercent: null, statusByte: null };
  }
}

export function savePrinterHealth(
  health: Partial<MiniPrinterHealth>,
  storage: Pick<Storage, "getItem" | "setItem"> | null = defaultStorage(),
): MiniPrinterHealth {
  const current = readSavedPrinterHealth(storage);
  const next: MiniPrinterHealth = {
    batteryPercent: health.batteryPercent === undefined ? current.batteryPercent : health.batteryPercent,
    statusByte: health.statusByte === undefined ? current.statusByte : health.statusByte,
  };
  try {
    storage?.setItem(MINI_PRINTER_HEALTH_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private mode can refuse storage; the live session still has the values.
  }
  return next;
}

export function clearPrinterHealth(storage: Pick<Storage, "removeItem"> | null = defaultStorage()): void {
  try {
    storage?.removeItem(MINI_PRINTER_HEALTH_STORAGE_KEY);
  } catch {
    // Private mode can refuse storage.
  }
}
