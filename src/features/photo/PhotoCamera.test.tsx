/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BarcodeSighting } from "./useBarcode";
import { PhotoCamera, type BarcodeStatus } from "./PhotoCamera";

const capturePhoto = vi.fn();
let reportSighting: ((sighting: BarcodeSighting | null) => void) | undefined;

vi.mock("./useCamera", () => ({
  useCamera: ({ onReady }: { onReady: () => void }) => {
    const ready = useRef(onReady);
    ready.current = onReady;
    useEffect(() => {
      ready.current();
    }, []);
    return { current: null };
  },
}));

vi.mock("./useBarcode", () => ({
  useBarcode: ({ active, onSighting }: { active: boolean; onSighting?: (sighting: BarcodeSighting | null) => void }) => {
    reportSighting = onSighting;
    useEffect(() => {
      if (!active) onSighting?.(null);
    }, [active, onSighting]);
  },
}));

vi.mock("./imageProcessing", () => ({
  capturePhoto: (...args: unknown[]) => capturePhoto(...args),
}));

vi.mock("../../feedback/haptics", () => ({
  buzz: vi.fn(),
}));

const SIGHTING: BarcodeSighting = {
  points: [
    { x: 10, y: 10 },
    { x: 80, y: 10 },
    { x: 80, y: 30 },
    { x: 10, y: 30 },
  ],
  band: { cropX: 0, cropY: 0, cropW: 100, cropH: 50, canvasWidth: 100, canvasHeight: 50 },
};

afterEach(() => {
  cleanup();
  capturePhoto.mockReset();
  reportSighting = undefined;
});

function renderCamera(overrides: Partial<Parameters<typeof PhotoCamera>[0]> = {}) {
  const props = {
    title: "Maak een foto",
    localOnly: false,
    busy: false,
    slow: false,
    preview: null,
    scanBarcodes: true,
    barcodeStatus: null as BarcodeStatus,
    onBarcode: vi.fn(),
    onManual: vi.fn(),
    onCapture: vi.fn(),
    onGallery: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  return { ...render(<PhotoCamera {...props} />), props };
}

function shutter() {
  return screen.getByTestId("shutter") as HTMLButtonElement;
}

describe("PhotoCamera shutter during barcode detection", () => {
  it("keeps the shutter ready when no barcode is in view", () => {
    renderCamera();
    expect(shutter().disabled).toBe(false);
    expect(shutter().className).toBe("shutter");
    expect(screen.getByTestId("camera-hint").textContent).toBe("Scan streepjescode of maak foto");
  });

  it("quietly disables and dims the shutter while a barcode is sighted", () => {
    renderCamera();
    const hint = screen.getByTestId("camera-hint").textContent;
    act(() => reportSighting?.(SIGHTING));
    expect(shutter().disabled).toBe(true);
    expect(shutter().className).toContain("is-held");
    expect(screen.getByTestId("camera-hint").textContent).toBe(hint);
    expect(screen.queryByTestId("camera-barcode")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.click(shutter());
    expect(capturePhoto).not.toHaveBeenCalled();
  });

  it("quietly disables the shutter while a barcode lookup is running", () => {
    renderCamera({ barcodeStatus: "looking" });
    expect(shutter().disabled).toBe(true);
    expect(shutter().className).toContain("is-held");
    expect(screen.getByTestId("camera-barcode").textContent).toContain("Streepjescode gevonden…");
    expect(screen.queryByText(/foto maken/i)).toBeNull();
  });

  it("enables the shutter again when the lookup is unknown or failed and no barcode is in view", () => {
    const { rerender, props } = renderCamera({ barcodeStatus: "looking" });
    expect(shutter().disabled).toBe(true);

    rerender(<PhotoCamera {...props} barcodeStatus="unknown" />);
    expect(shutter().disabled).toBe(false);
    expect(shutter().className).toBe("shutter");
    expect(screen.getByTestId("camera-barcode").textContent).toContain("Onbekende streepjescode");

    rerender(<PhotoCamera {...props} barcodeStatus="failed" />);
    expect(shutter().disabled).toBe(false);
    expect(shutter().className).toBe("shutter");
    expect(screen.getByTestId("camera-barcode").textContent).toContain("Opzoeken lukt nu niet");
  });

  it("leaves the item-sheet camera shutter alone", () => {
    renderCamera({ localOnly: true, scanBarcodes: false, barcodeStatus: "looking", title: "Foto voor melk" });
    expect(shutter().disabled).toBe(false);
    expect(shutter().className).toBe("shutter");
    expect(screen.getByTestId("camera-hint").textContent).toBe("Zet één product in het kader");
  });
});

describe("PhotoCamera live scanning indicator", () => {
  it("shows the live pill and scan line while scanning idle", () => {
    renderCamera();
    expect(screen.getByTestId("camera-live").textContent).toContain("Zoekt streepjescode…");
    expect(screen.getByTestId("camera-scanline")).toBeTruthy();
  });

  it("hides the live pill and scan line when a barcode is sighted", () => {
    renderCamera();
    act(() => reportSighting?.(SIGHTING));
    expect(screen.queryByTestId("camera-live")).toBeNull();
    expect(screen.queryByTestId("camera-scanline")).toBeNull();
  });

  it("hides the live pill and scan line while a barcode lookup is running", () => {
    renderCamera({ barcodeStatus: "looking" });
    expect(screen.queryByTestId("camera-live")).toBeNull();
    expect(screen.queryByTestId("camera-scanline")).toBeNull();
  });
});
