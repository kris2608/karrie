import { CMD_SET_SHUTDOWN } from "./constants";

export const MINI_PRINTER_SHUTDOWN_STORAGE_KEY = "karrie_mini_printer_shutdown";
export const DEFAULT_SHUTDOWN_MINUTES = 30;
export const MAX_SHUTDOWN_MINUTES = 1440;
export const SHUTDOWN_PILL_MINUTES = [10, 20, 30, 60] as const;

export type ShutdownPrinterRef = {
  id?: string;
  name?: string;
};

const PAIRED_DEVICE_STORAGE_KEY = "karrie_mini_printer_device";

export type SavedShutdownPreference = {
  printerKey: string;
  applied: boolean;
  minutes: number | null;
};

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function printerShutdownKey(printer: ShutdownPrinterRef | null | undefined): string {
  const id = printer?.id?.trim();
  if (id) return id;
  return printer?.name?.trim() || "";
}

function currentPrinterKey(
  printer?: ShutdownPrinterRef | null,
  storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): string {
  const fromPrinter = printerShutdownKey(printer);
  if (fromPrinter) return fromPrinter;
  try {
    const raw = storage?.getItem(PAIRED_DEVICE_STORAGE_KEY);
    if (!raw) return "";
    const parsed = JSON.parse(raw) as Partial<ShutdownPrinterRef>;
    return printerShutdownKey(parsed);
  } catch {
    return "";
  }
}

function plausibleMinutes(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  const minutes = Math.round(value);
  if (minutes <= 0 || minutes > MAX_SHUTDOWN_MINUTES) return null;
  return minutes;
}

function stripShutdownPrefix(bytes: Uint8Array): Uint8Array {
  if (bytes.length >= 3 && bytes[0] === 0x10 && bytes[1] === 0xff && bytes[2] === 0x13) {
    return bytes.subarray(3);
  }
  return bytes;
}

function isAsciiLetter(value: number): boolean {
  return (value >= 0x41 && value <= 0x5a) || (value >= 0x61 && value <= 0x7a);
}

function isOkOrErReply(bytes: Uint8Array): boolean {
  if (bytes.length < 2) return false;
  const text = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0).toUpperCase();
  return text === "OK" || text === "ER";
}

function isAsciiLetterPayload(payload: Uint8Array): boolean {
  if (payload.length === 1) return isAsciiLetter(payload[0] ?? 0);
  if (payload.length === 2) return isAsciiLetter(payload[0] ?? 0) && isAsciiLetter(payload[1] ?? 0);
  return false;
}

/** Encode `10 FF 12 HH LL` with big-endian minutes. 30 min is `10 FF 12 00 1E`. */
export function encodeShutdownCommand(minutes: number): Uint8Array {
  const value = Math.max(0, Math.min(0xffff, Math.round(minutes)));
  return Uint8Array.of(CMD_SET_SHUTDOWN[0]!, CMD_SET_SHUTDOWN[1]!, CMD_SET_SHUTDOWN[2]!, (value >> 8) & 0xff, value & 0xff);
}

/**
 * Parse a `10 FF 13` notify payload.
 * After an optional `10 FF 13` prefix, 2 bytes are big-endian minutes and 1 byte is used as-is.
 * ASCII `"OK"` / `"ER"`, stray letters such as `'R'` (`0x52` = 82), and multi-chunk strings become `null`.
 */
export function parseShutdownMinutes(bytes: Uint8Array | null | undefined): number | null {
  if (!bytes || bytes.length === 0) return null;
  const payload = stripShutdownPrefix(bytes);
  if (payload.length === 0 || payload.length > 2) return null;
  if (isOkOrErReply(payload) || isAsciiLetterPayload(payload)) return null;
  if (payload.length === 2) {
    return plausibleMinutes(((payload[0] ?? 0) << 8) | (payload[1] ?? 0));
  }
  return plausibleMinutes(payload[0] ?? 0);
}

export function readSavedShutdownPreference(
  storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): SavedShutdownPreference | null {
  try {
    const raw = storage?.getItem(MINI_PRINTER_SHUTDOWN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedShutdownPreference>;
    if (typeof parsed.printerKey !== "string" || !parsed.printerKey.trim()) return null;
    const minutes = typeof parsed.minutes === "number" ? plausibleMinutes(parsed.minutes) : null;
    return {
      printerKey: parsed.printerKey,
      applied: parsed.applied === true,
      minutes,
    };
  } catch {
    return null;
  }
}

export function readSavedShutdownMinutes(
  printer?: ShutdownPrinterRef | null,
  storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): number | null {
  const saved = readSavedShutdownPreference(storage);
  if (!saved) return null;
  const key = currentPrinterKey(printer, storage);
  if (key && saved.printerKey !== key) return null;
  return saved.minutes;
}

/** True after the one-time 30-minute default or a parent pill choice for this printer. */
export function hasShutdownPreference(
  printer?: ShutdownPrinterRef | null,
  storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): boolean {
  const saved = readSavedShutdownPreference(storage);
  if (!saved?.applied) return false;
  const key = currentPrinterKey(printer, storage);
  return !key || saved.printerKey === key;
}

export function saveShutdownPreference(
  printer: ShutdownPrinterRef | null | undefined,
  minutes: number | null,
  applied: boolean,
  storage: Pick<Storage, "getItem" | "setItem"> | null = defaultStorage(),
): void {
  try {
    const printerKey = currentPrinterKey(printer, storage);
    if (!printerKey) return;
    storage?.setItem(
      MINI_PRINTER_SHUTDOWN_STORAGE_KEY,
      JSON.stringify({
        printerKey,
        applied,
        minutes: minutes == null ? null : plausibleMinutes(minutes),
      } satisfies SavedShutdownPreference),
    );
  } catch {
    // Private mode can refuse storage; the printer still keeps its own timer.
  }
}

export function clearShutdownPreference(storage: Pick<Storage, "removeItem"> | null = defaultStorage()): void {
  try {
    storage?.removeItem(MINI_PRINTER_SHUTDOWN_STORAGE_KEY);
  } catch {
    // Private mode can refuse storage.
  }
}
