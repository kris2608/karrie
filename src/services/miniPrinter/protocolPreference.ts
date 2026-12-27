import type { PrinterProtocol } from "./protocol";

export const PRINTER_PROTOCOL_STORAGE_KEY = "karrie.miniPrinter.protocol";

export function isPrinterProtocol(value: unknown): value is PrinterProtocol {
  return value === "lujiang" || value === "aiyin";
}

/** Voor ouders protocol, defaulting to the proven Lujiang F103 sequence. */
export function readSavedPrinterProtocol(storage: Pick<Storage, "getItem"> | null = defaultStorage()): PrinterProtocol {
  try {
    const value = storage?.getItem(PRINTER_PROTOCOL_STORAGE_KEY);
    return isPrinterProtocol(value) ? value : "lujiang";
  } catch {
    return "lujiang";
  }
}

export function savePrinterProtocol(
  protocol: PrinterProtocol,
  storage: Pick<Storage, "setItem"> | null = defaultStorage(),
): void {
  try {
    storage?.setItem(PRINTER_PROTOCOL_STORAGE_KEY, protocol);
  } catch {
    // Private mode can refuse storage; printing still defaults to F103.
  }
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
