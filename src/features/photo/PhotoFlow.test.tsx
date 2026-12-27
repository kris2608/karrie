/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdventureItem } from "../../domain/types";
import type { BarcodeOutcome, FoundAnswer } from "../../services/barcode/lookup";
import type { ProcessedPhoto } from "./imageProcessing";
import { PhotoFlow, type PhotoFlowHandle } from "./PhotoFlow";

const CALVE = "8710400000006";
const PHOTO: ProcessedPhoto = {
  upload: new Blob(["upload"], { type: "image/jpeg" }),
  saved: new Blob(["saved"], { type: "image/jpeg" }),
};

const OFF: FoundAnswer = {
  ean: CALVE,
  status: "off-exact",
  product: { name: "Pindakaas", brand: "Calvé", quantity: "350 g", imageUrl: "https://images.openfoodfacts.org/x.jpg" },
  source: { kind: "off", name: "Open Food Facts", url: `https://world.openfoodfacts.org/product/${CALVE}`, dataLicense: "ODbL", imageLicense: "CC BY-SA" },
  at: 1,
};

const FOUND: BarcodeOutcome = { status: "found", ean: CALVE, answer: OFF, cached: false, lookupSource: "open_food_facts" };

const recognize = vi.fn();
const lookupBarcode = vi.fn();
const decodeStill = vi.fn();
const decodePhoto = vi.fn();
const savePhoto = vi.fn();
const playBeep = vi.fn();

vi.mock("../../state/AdventureContext", () => ({
  useAdventure: () => ({
    dispatch: vi.fn(),
    adventure: null,
    mine: [],
    declined: [],
    settings: { soundEnabled: false, voiceEnabled: false, referenceImages: false, smartDiscovery: false },
  }),
}));

vi.mock("../../services/vision/client", () => ({
  vision: {
    warmUp: vi.fn(),
    busy: () => false,
    recognize: (...args: unknown[]) => recognize(...args),
  },
}));

vi.mock("../../services/barcode/lookup", () => ({
  lookupBarcode: (...args: unknown[]) => lookupBarcode(...args),
}));

vi.mock("../../services/analytics", () => ({
  latencyBucket: () => "0-1s",
  trackEvent: vi.fn(),
}));

vi.mock("../../feedback/sound", () => ({
  playBeep: (...args: unknown[]) => playBeep(...args),
  playPop: vi.fn(),
}));

vi.mock("../../feedback/haptics", () => ({
  buzz: vi.fn(),
}));

vi.mock("../../storage/photos", () => ({
  savePhoto: (...args: unknown[]) => savePhoto(...args),
  usePhotoUrl: () => null,
}));

vi.mock("../../storage/storeImages", () => ({
  storeImages: { request: vi.fn() },
  useStoreImage: () => null,
}));

vi.mock("./barcodeReader", () => ({
  decodeStill: (...args: unknown[]) => decodeStill(...args),
}));

vi.mock("./imageProcessing", async () => {
  const actual = await vi.importActual<typeof import("./imageProcessing")>("./imageProcessing");
  return {
    ...actual,
    decodePhoto: (...args: unknown[]) => decodePhoto(...args),
    releasePhoto: vi.fn(),
    blobToDataUrl: async () => "data:image/jpeg;base64,xx",
    processPhoto: async () => PHOTO,
  };
});

vi.mock("./PhotoCamera", () => ({
  PhotoCamera: ({
    scanBarcodes,
    localOnly,
    onCapture,
    onBarcode,
    onBarcodePrefetch,
  }: {
    scanBarcodes: boolean;
    localOnly: boolean;
    onCapture: (photo: ProcessedPhoto) => void;
    onBarcode: (ean: string) => void;
    onBarcodePrefetch?: (ean: string) => void;
  }) => (
    <div data-testid="camera-mock">
      <span data-testid="scan-barcodes">{String(scanBarcodes)}</span>
      <span data-testid="local-only">{String(localOnly)}</span>
      <button type="button" data-testid="shutter" onClick={() => onCapture(PHOTO)}>
        shutter
      </button>
      <button type="button" data-testid="prefetch" onClick={() => onBarcodePrefetch?.(CALVE)}>
        prefetch
      </button>
      <button type="button" data-testid="confirm-barcode" onClick={() => onBarcode(CALVE)}>
        confirm
      </button>
    </div>
  ),
}));

const ITEM: AdventureItem = {
  id: "item-1",
  productId: "melk",
  name: "Melk",
  icon: "melk",
  category: "dairy",
  quantity: 1,
  status: "pending",
};

beforeEach(() => {
  recognize.mockReset();
  lookupBarcode.mockReset();
  decodeStill.mockReset();
  decodePhoto.mockReset();
  savePhoto.mockReset();
  playBeep.mockReset();
  recognize.mockResolvedValue({ status: "aborted" });
  lookupBarcode.mockResolvedValue({ status: "none", ean: CALVE });
  decodeStill.mockResolvedValue(null);
  decodePhoto.mockResolvedValue({ naturalWidth: 100, naturalHeight: 100 } as HTMLImageElement);
  savePhoto.mockResolvedValue("photo-1");
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => cleanup());

async function openCamera(target?: AdventureItem) {
  const ref = createRef<PhotoFlowHandle>();
  render(<PhotoFlow ref={ref} items={target ? [target] : []} onDone={vi.fn()} />);
  ref.current?.open(target);
  await screen.findByTestId("shutter");
  return ref;
}

describe("PhotoFlow shutter barcode safety net", () => {
  it("opens a known barcode from the still and does not call OpenAI", async () => {
    decodeStill.mockResolvedValue(CALVE);
    lookupBarcode.mockResolvedValue(FOUND);
    await openCamera();
    fireEvent.click(screen.getByTestId("shutter"));
    await screen.findByTestId("photo-card");
    expect(decodeStill).toHaveBeenCalled();
    expect(lookupBarcode).toHaveBeenCalledWith(CALVE, []);
    expect(recognize).not.toHaveBeenCalled();
    expect(playBeep).toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Pindakaas" })).toBeTruthy();
    fireEvent.click(screen.getByTestId("photo-edit-open"));
    expect(screen.getByTestId("photo-name")).toHaveProperty("value", "Pindakaas");
  });

  it("falls back to OpenAI when the still has no barcode", async () => {
    decodeStill.mockResolvedValue(null);
    await openCamera();
    fireEvent.click(screen.getByTestId("shutter"));
    await waitFor(() => expect(recognize).toHaveBeenCalled());
    expect(lookupBarcode).not.toHaveBeenCalled();
  });

  it("falls back to OpenAI when the still barcode is unknown", async () => {
    decodeStill.mockResolvedValue(CALVE);
    lookupBarcode.mockResolvedValue({ status: "none", ean: CALVE });
    await openCamera();
    fireEvent.click(screen.getByTestId("shutter"));
    await waitFor(() => expect(recognize).toHaveBeenCalled());
    expect(lookupBarcode).toHaveBeenCalledWith(CALVE, []);
    expect(screen.queryByTestId("photo-card")).toBeNull();
  });

  it("awaits an in-flight lookup and opens a known barcode without OpenAI", async () => {
    let finish: (outcome: BarcodeOutcome) => void = () => undefined;
    lookupBarcode.mockReturnValue(
      new Promise<BarcodeOutcome>((resolve) => {
        finish = resolve;
      }),
    );
    await openCamera();
    fireEvent.click(screen.getByTestId("prefetch"));
    await waitFor(() => expect(lookupBarcode).toHaveBeenCalledWith(CALVE, []));
    fireEvent.click(screen.getByTestId("shutter"));
    expect(recognize).not.toHaveBeenCalled();
    finish(FOUND);
    await screen.findByTestId("photo-card");
    expect(decodeStill).not.toHaveBeenCalled();
    expect(recognize).not.toHaveBeenCalled();
    expect(playBeep).toHaveBeenCalled();
  });

  it("does not scan or recognise when taking a photo for an existing item", async () => {
    const onDone = vi.fn();
    const ref = createRef<PhotoFlowHandle>();
    render(<PhotoFlow ref={ref} items={[ITEM]} onDone={onDone} />);
    ref.current?.open(ITEM);
    await screen.findByTestId("shutter");
    expect(screen.getByTestId("scan-barcodes").textContent).toBe("false");
    expect(screen.getByTestId("local-only").textContent).toBe("true");
    fireEvent.click(screen.getByTestId("shutter"));
    await waitFor(() => expect(savePhoto).toHaveBeenCalled());
    expect(decodeStill).not.toHaveBeenCalled();
    expect(decodePhoto).not.toHaveBeenCalled();
    expect(lookupBarcode).not.toHaveBeenCalled();
    expect(recognize).not.toHaveBeenCalled();
  });
});
