export const MINI_PRINTER_PAIRED_STORAGE_KEY = "karrie_mini_printer_paired";
export const MINI_PRINTER_DEVICE_STORAGE_KEY = "karrie_mini_printer_device";

export type PairedPrinter = {
  id: string;
  name: string;
};

/** True after a successful mini-printer BLE connection, print, or paper feed. */
export function hasConnectedMiniPrinter(storage: Pick<Storage, "getItem"> | null = defaultStorage()): boolean {
  try {
    return storage?.getItem(MINI_PRINTER_PAIRED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function readPairedPrinter(storage: Pick<Storage, "getItem"> | null = defaultStorage()): PairedPrinter | null {
  try {
    const raw = storage?.getItem(MINI_PRINTER_DEVICE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PairedPrinter>;
    if (typeof parsed.id !== "string" || !parsed.id.trim()) return null;
    return { id: parsed.id, name: typeof parsed.name === "string" ? parsed.name : "" };
  } catch {
    return null;
  }
}

export function markMiniPrinterPaired(
  device?: { id?: string; name?: string } | null,
  storage: Pick<Storage, "setItem"> | null = defaultStorage(),
): void {
  try {
    storage?.setItem(MINI_PRINTER_PAIRED_STORAGE_KEY, "1");
    const id = device?.id?.trim();
    if (!id) return;
    storage?.setItem(
      MINI_PRINTER_DEVICE_STORAGE_KEY,
      JSON.stringify({ id, name: device?.name?.trim() || "" } satisfies PairedPrinter),
    );
  } catch {
    // Private mode can refuse storage; printing still works for this session.
  }
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
