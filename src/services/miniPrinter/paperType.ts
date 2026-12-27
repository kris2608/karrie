import { CMD_PAPER_CONTINUOUS, CMD_PAPER_LABELS } from "./constants";

export const MINI_PRINTER_PAPER_STORAGE_KEY = "karrie_mini_printer_paper";

export type MiniPrinterPaperType = "continuous" | "labels";

export const PRINTER_PAPER_OPTIONS: ReadonlyArray<{ id: MiniPrinterPaperType; label: string; code: number }> = [
  { id: "continuous", label: "Doorlopend", code: 0x02 },
  { id: "labels", label: "Stickers / labels", code: 0x00 },
];

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function isMiniPrinterPaperType(value: unknown): value is MiniPrinterPaperType {
  return value === "continuous" || value === "labels";
}

/** Default is continuous roll / sticker rolls without gaps. */
export function readSavedPaperType(storage: Pick<Storage, "getItem"> | null = defaultStorage()): MiniPrinterPaperType {
  try {
    const value = storage?.getItem(MINI_PRINTER_PAPER_STORAGE_KEY);
    return isMiniPrinterPaperType(value) ? value : "continuous";
  } catch {
    return "continuous";
  }
}

export function savePaperType(
  paperType: MiniPrinterPaperType,
  storage: Pick<Storage, "setItem"> | null = defaultStorage(),
): void {
  try {
    storage?.setItem(MINI_PRINTER_PAPER_STORAGE_KEY, paperType);
  } catch {
    // Private mode can refuse storage; printing still uses the proven continuous sequence.
  }
}

export function clearPaperType(storage: Pick<Storage, "removeItem"> | null = defaultStorage()): void {
  try {
    storage?.removeItem(MINI_PRINTER_PAPER_STORAGE_KEY);
  } catch {
    // Private mode can refuse storage.
  }
}

/** `10 FF 84 nn` — `02` continuous, `00` gap / pre-cut labels. */
export function encodePaperTypeCommand(paperType: MiniPrinterPaperType): Uint8Array {
  return paperType === "labels" ? CMD_PAPER_LABELS : CMD_PAPER_CONTINUOUS;
}
