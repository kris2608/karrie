import { describe, expect, it } from "vitest";
import { CONFIRM_RULES, createConfirmation, decodePointsFromRotation, liveCropFor, READER_RULES } from "./barcodeReader";

describe("barcode confirmation", () => {
  it("reports a valid code once it is read twice, even with a blank frame in between", () => {
    const confirm = createConfirmation();
    expect(confirm({ code: "8710400000006", format: "ean-13" })).toBeNull();
    expect(confirm(null)).toBeNull();
    expect(confirm({ code: "8710400000006", format: "ean-13" })).toBe("8710400000006");
  });

  it("still confirms two matching reads when another code sits between them", () => {
    const confirm = createConfirmation();
    expect(confirm({ code: "8710400000006", format: "ean-13" })).toBeNull();
    expect(confirm({ code: "8710400000007", format: "ean-13" })).toBeNull();
    expect(confirm({ code: "8710400000006", format: "ean-13" })).toBe("8710400000006");
    expect(confirm({ code: "8710400000006", format: "ean-13" })).toBeNull();
  });

  it("forgets a first read after the short confirmation window", () => {
    let time = 1_000;
    const confirm = createConfirmation(() => time);
    expect(confirm({ code: "8710400000006", format: "ean-13" })).toBeNull();
    time += CONFIRM_RULES.windowMs + 1;
    expect(confirm({ code: "8710400000006", format: "ean-13" })).toBeNull();
    expect(confirm({ code: "8710400000006", format: "ean-13" })).toBe("8710400000006");
  });

  it("brings UPC codes into the Open Food Facts form", () => {
    const confirm = createConfirmation();
    confirm({ code: "036000291452", format: "upc-a" });
    expect(confirm({ code: "036000291452", format: "upc-a" })).toBe("0036000291452");
  });
});

describe("barcode reader rules", () => {
  it("scans about twice as often as before and gives native detection the full frame", () => {
    expect(READER_RULES.intervalMs).toBe(150);
    expect(liveCropFor("native")).toEqual({ width: 1, height: 1 });
    expect(liveCropFor("zxing").height).toBeGreaterThan(0.7);
  });

  it("maps points from a 90° clockwise pass back onto the original canvas", () => {
    const mapped = decodePointsFromRotation(
      { code: "87331028", format: "ean-8", points: [{ x: 10, y: 4 }, { x: 30, y: 4 }] },
      40,
    );
    expect(mapped.points).toEqual([
      { x: 4, y: 30 },
      { x: 4, y: 10 },
    ]);
  });
});
