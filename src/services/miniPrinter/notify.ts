const STATUS_FLAGS: ReadonlyArray<{ mask: number; label: string }> = [
  { mask: 0x01, label: "bezig met printen" },
  { mask: 0x02, label: "klep open" },
  { mask: 0x04, label: "papier op" },
  { mask: 0x08, label: "batterij bijna leeg" },
  { mask: 0x10, label: "oververhit" },
  { mask: 0x20, label: "opladen" },
  { mask: 0x40, label: "oververhit" },
];

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(" ");
}

function isPrintableAscii(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  return bytes.every((byte) => byte === 0x09 || byte === 0x0a || byte === 0x0d || (byte >= 0x20 && byte <= 0x7e));
}

function asciiText(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => String.fromCharCode(byte)).join("").replace(/\0/g, "").trim();
}

export function describeStatusByte(value: number): string {
  if (value === 0) return "klaar";
  const labels = STATUS_FLAGS.filter((flag) => (value & flag.mask) !== 0).map((flag) => flag.label);
  return labels.length > 0 ? labels.join(", ") : `onbekend (${value})`;
}

/** Compact ASCII when the printer talks text, otherwise a short hex dump. */
export function formatPrinterPayload(bytes: Uint8Array): string {
  if (bytes.length === 0) return "(leeg)";
  if (bytes.length === 1) {
    const value = bytes[0] ?? 0;
    if (value === 0xaa) return "aa (klaar)";
    if (value >= 0x20 && value <= 0x7e) return asciiText(bytes);
    return `${bytesToHex(bytes)} (${describeStatusByte(value)})`;
  }
  if (bytes.length === 2 && bytes[0] === 0xff) {
    return `${bytesToHex(bytes)} (fout ${describeStatusByte(bytes[1] ?? 0)})`;
  }
  if (isPrintableAscii(bytes)) return asciiText(bytes);
  return bytesToHex(bytes);
}

export function dataViewToBytes(view: DataView): Uint8Array {
  const bytes = new Uint8Array(view.byteLength);
  bytes.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
  return bytes;
}
