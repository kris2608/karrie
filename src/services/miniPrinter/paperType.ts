export const MINI_PRINTER_PAPER_STORAGE_KEY = "karrie_mini_printer_paper";

export type MiniPrinterPaperType = "continuous" | "labels";

export const PRINTER_PAPER_OPTIONS: ReadonlyArray<{ id: MiniPrinterPaperType; label: string }> = [
  { id: "continuous", label: "Doorlopend" },
  { id: "labels", label: "Stickers / labels" },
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
