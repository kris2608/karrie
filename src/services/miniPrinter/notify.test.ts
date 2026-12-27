import { describe, expect, it } from "vitest";
import { describeStatusByte, formatPrinterPayload } from "./notify";

describe("formatPrinterPayload", () => {
  it("shows ASCII printer info as text", () => {
    const bytes = new TextEncoder().encode("FICHERO CRAFTS&CO|4777|V1.0|88");
    expect(formatPrinterPayload(bytes)).toBe("FICHERO CRAFTS&CO|4777|V1.0|88");
  });

  it("decodes a one-byte status response", () => {
    expect(formatPrinterPayload(Uint8Array.of(0x00))).toBe("00 (klaar)");
    expect(formatPrinterPayload(Uint8Array.of(0x04))).toBe("04 (papier op)");
    expect(describeStatusByte(0x06)).toBe("klep open, papier op");
  });

  it("falls back to hex for binary payloads", () => {
    expect(formatPrinterPayload(Uint8Array.of(0x10, 0xff, 0x70))).toBe("10 ff 70");
  });
});
