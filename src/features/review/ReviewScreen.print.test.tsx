/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { Adventure } from "../../domain/types";
import { MINI_PRINTER_PAIRED_STORAGE_KEY, markMiniPrinterPaired } from "../../services/miniPrinter";
import { ReviewScreen } from "./ReviewScreen";

const dispatch = vi.fn();
const printShoppingList = vi.fn();
const isMiniPrinterSupported = vi.fn(() => true);

const draftAdventure: Adventure = {
  id: "adv",
  name: "Boodschappenlijst",
  phase: "draft",
  createdAt: 1,
  updatedAt: 1,
  categoryOrder: ["dairy"],
  history: [],
  items: [
    {
      id: "item-1",
      productId: "melk",
      name: "Melk",
      icon: "melk",
      category: "dairy",
      quantity: 1,
      status: "pending",
    },
  ],
};

let adventure: Adventure = draftAdventure;

vi.mock("../../state/AdventureContext", () => ({
  useAdventure: () => ({
    dispatch,
    adventure,
    saved: [],
    stickers: [],
    completedAdventures: [],
    settings: { smartDiscovery: false, referenceImages: false, voiceOptInSeen: true, voiceEnabled: false },
    declined: [],
  }),
}));

vi.mock("../../components/ItemArt", () => ({
  ItemArt: () => <span data-testid="row-art" />,
  useArt: () => ({ pick: null }),
  hasPhoto: () => false,
}));

vi.mock("../../storage/offers", () => ({
  offerQueries: () => [],
  offers: { sync: vi.fn() },
  useOfferViews: () => ({ views: new Map(), deals: 0 }),
}));

vi.mock("./useHealthierPreflight", () => ({
  useHealthierPreflight: () => undefined,
}));

vi.mock("../offers/OfferSheet", () => ({
  OfferSheet: () => null,
}));

vi.mock("../photo/PhotoFlow", () => ({
  PhotoFlow: () => null,
}));

vi.mock("../share/ShareListSheet", () => ({
  ShareListSheet: () => null,
}));

vi.mock("./SaveListSheet", () => ({
  SaveListSheet: () => null,
}));

vi.mock("./ItemSheet", () => ({
  ItemSheet: () => null,
}));

vi.mock("../../feedback/sound", () => ({
  unlockAudio: vi.fn(),
}));

vi.mock("../../services/voice/controller", () => ({
  voiceController: { setEnabled: vi.fn(), prefetch: vi.fn() },
}));

vi.mock("../../services/analytics", () => ({
  trackEvent: vi.fn(),
}));

vi.mock("../../services/analyticsMilestones", () => ({
  ensureListReviewed: vi.fn(),
}));

vi.mock("../install/installPrompt", () => ({
  markAppUsed: vi.fn(),
}));

vi.mock("../../services/miniPrinter", async () => {
  const actual = await vi.importActual<typeof import("../../services/miniPrinter")>("../../services/miniPrinter");
  return {
    ...actual,
    isMiniPrinterSupported: () => isMiniPrinterSupported(),
    printShoppingList: (...args: unknown[]) => printShoppingList(...args),
  };
});

function renderReview() {
  return render(
    <MemoryRouter initialEntries={["/controleren"]}>
      <Routes>
        <Route path="/controleren" element={<ReviewScreen />} />
        <Route path="/" element={<p>Home</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  dispatch.mockReset();
  printShoppingList.mockReset();
  isMiniPrinterSupported.mockReset();
  isMiniPrinterSupported.mockReturnValue(true);
  adventure = draftAdventure;
  localStorage.removeItem(MINI_PRINTER_PAIRED_STORAGE_KEY);
});

describe("ReviewScreen print list", () => {
  it("hides the header printer icon until a mini printer has been paired", () => {
    renderReview();
    expect(screen.queryByTestId("print-list-button")).toBeNull();
    expect(screen.queryByText("Print lijstje")).toBeNull();
    expect(screen.getByTestId("share-list-review")).toBeTruthy();
  });

  it("shows a round printer icon next to Share after pairing when the list has items", () => {
    markMiniPrinterPaired({ id: "printer-1", name: "FICHERO CRAFTS&CO|4777" });
    renderReview();
    const print = screen.getByTestId("print-list-button");
    const share = screen.getByTestId("share-list-review");
    expect(print.getAttribute("aria-label")).toBe("Print lijstje");
    expect(print.className).toContain("review-header-icon");
    expect(print.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Print lijstje")).toBeNull();
    expect(screen.getByTestId("start").textContent).toBe("Start speurtocht →");
  });

  it("hides the printer icon when the browser cannot print", () => {
    markMiniPrinterPaired();
    isMiniPrinterSupported.mockReturnValue(false);
    renderReview();
    expect(screen.queryByTestId("print-list-button")).toBeNull();
  });

  it("hides the printer icon when the list is empty", () => {
    markMiniPrinterPaired();
    adventure = { ...draftAdventure, items: [] };
    renderReview();
    expect(screen.queryByTestId("print-list-button")).toBeNull();
  });

  it("prints from the header icon with live progress and a friendly confirmation", async () => {
    markMiniPrinterPaired();
    printShoppingList.mockImplementation(async (_adventure, options?: { onProgress?: (progress: { stage: string; percent: number }) => void }) => {
      options?.onProgress?.({ stage: "connecting", percent: 0 });
      options?.onProgress?.({ stage: "printing", percent: 42 });
      options?.onProgress?.({ stage: "done", percent: 100 });
    });
    renderReview();
    fireEvent.click(screen.getByTestId("print-list-button"));
    await waitFor(() => expect(screen.getByTestId("print-list-status").textContent).toBe("Lijstje geprint!"));
    expect(printShoppingList).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("print-list-button")).toHaveProperty("disabled", false);
  });

  it("disables the printer icon while a job is running", async () => {
    markMiniPrinterPaired();
    let finish: (() => void) | undefined;
    printShoppingList.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    renderReview();
    fireEvent.click(screen.getByTestId("print-list-button"));
    await waitFor(() => expect(screen.getByTestId("print-list-button")).toHaveProperty("disabled", true));
    expect(screen.getByTestId("print-list-status").textContent).toBe("Verbinden…");
    fireEvent.click(screen.getByTestId("print-list-button"));
    expect(printShoppingList).toHaveBeenCalledTimes(1);
    finish?.();
    await waitFor(() => expect(screen.getByTestId("print-list-status").textContent).toBe("Lijstje geprint!"));
  });

  it("quietly resets when the Bluetooth chooser is cancelled", async () => {
    markMiniPrinterPaired();
    printShoppingList.mockRejectedValue(new DOMException("User cancelled the requestDevice() chooser.", "NotFoundError"));
    renderReview();
    fireEvent.click(screen.getByTestId("print-list-button"));
    await waitFor(() => expect(printShoppingList).toHaveBeenCalled());
    expect(screen.queryByTestId("print-list-status")).toBeNull();
    expect(screen.getByTestId("print-list-button")).toHaveProperty("disabled", false);
  });

  it("shows a concise Dutch error when printing fails", async () => {
    markMiniPrinterPaired();
    printShoppingList.mockRejectedValue(new Error("De verbinding met de printer is verbroken."));
    renderReview();
    fireEvent.click(screen.getByTestId("print-list-button"));
    await waitFor(() => expect(screen.getByTestId("print-list-status").textContent).toBe("De verbinding met de printer is verbroken."));
  });
});
