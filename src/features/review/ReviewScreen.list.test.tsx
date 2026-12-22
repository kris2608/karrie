/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { Adventure } from "../../domain/types";
import { ReviewScreen } from "./ReviewScreen";

const dispatch = vi.fn();

const draftAdventure: Adventure = {
  id: "adv",
  name: "Boodschappenlijst",
  phase: "draft",
  createdAt: 1,
  updatedAt: 1,
  categoryOrder: ["dairy", "bakery"],
  history: [],
  items: [
    {
      id: "item-1",
      productId: "melk",
      name: "Melk",
      icon: "milk",
      category: "dairy",
      quantity: 1,
      status: "pending",
    },
    {
      id: "item-2",
      productId: "brood",
      name: "Brood",
      icon: "brood",
      category: "bakery",
      quantity: 2,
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
  ShareListSheet: ({ open }: { open: boolean }) => (open ? <div>Deel lijstje</div> : null),
}));

vi.mock("./SaveListSheet", () => ({
  SaveListSheet: ({ open }: { open: boolean }) => (open ? <div>Lijstje bewaren</div> : null),
}));

vi.mock("./ItemSheet", () => ({
  ItemSheet: ({ item }: { item: { id?: string } | null }) => (item ? <div data-testid="item-sheet">{item.id}</div> : null),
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

function AddProbe() {
  return <p>Zoekmodus</p>;
}

function renderReview() {
  return render(
    <MemoryRouter initialEntries={["/controleren"]}>
      <Routes>
        <Route path="/controleren" element={<ReviewScreen />} />
        <Route path="/toevoegen" element={<AddProbe />} />
        <Route path="/" element={<p>Home</p>} />
        <Route path="/winkel" element={<p>Winkel</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  dispatch.mockReset();
  adventure = draftAdventure;
});

describe("ReviewScreen list overview", () => {
  it("uses Boodschappenlijst as the default title and keeps a floating add button", () => {
    renderReview();

    expect(screen.getByRole("heading", { name: "Boodschappenlijst" })).toBeTruthy();
    expect(screen.queryByText("Klopt het lijstje?")).toBeNull();
    expect(screen.getByLabelText("Terug")).toBeTruthy();
    expect(screen.getByTestId("share-list-review").getAttribute("aria-label")).toBe("Delen");
    expect(screen.queryByTestId("list-overflow")).toBeNull();
    expect(screen.queryByLabelText("Meer opties")).toBeNull();
    expect(screen.queryByText("+ Product toevoegen...")).toBeNull();
    expect(screen.queryByTestId("scan-products")).toBeNull();
    expect(screen.queryByLabelText("Scan product")).toBeNull();
    const add = screen.getByTestId("add-products");
    expect(add.className).toContain("review-add-fab");
    expect(add.getAttribute("aria-label")).toBe("Product toevoegen");
    expect(add.getAttribute("title")).toBe("Product toevoegen");
    expect(screen.getByTestId("retailer-jumbo")).toBeTruthy();
    expect(screen.getByTestId("retailer-albert_heijn")).toBeTruthy();
    expect(screen.getByTestId("retailer-lidl")).toBeTruthy();
    expect(screen.getByTestId("retailer-plus")).toBeTruthy();
    expect(screen.queryByTestId("review-context")).toBeNull();
    expect(screen.queryByText("Klaar om te zoeken? Thuis oefenen mag ook.")).toBeNull();
    expect(screen.queryByTestId("review-count")).toBeNull();
    expect(screen.queryByText("2 producten")).toBeNull();
    expect(screen.getByTestId("start").textContent).toBe("Start speurtocht →");
    expect(screen.getByTestId("save-later").textContent).toBe("Bewaar");
    expect(screen.getByTestId("save-later").className).toContain("pbtn-quiet");
    expect(screen.getByTestId("save-later").closest(".dock-review")).toBeTruthy();
    expect(screen.getByTestId("save-later").closest(".dock-review-pair")).toBeTruthy();
    expect(screen.getByTestId("start").closest(".dock-review-pair")).toBeTruthy();
    expect(screen.getByTestId("save-later").compareDocumentPosition(screen.getByTestId("start")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Lijstje leegmaken")).toBeTruthy();
    expect(screen.queryByText("samen naar de winkel")).toBeNull();
  });

  it("places supermarket pills above the department cards and keeps the add button after the footer", () => {
    renderReview();
    const stores = screen.getByTestId("retailer-jumbo");
    const card = screen.getByRole("heading", { name: "Zuivel" });
    const clear = screen.getByTestId("clear-list");
    const start = screen.getByTestId("start");
    const add = screen.getByTestId("add-products");

    expect(stores.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(clear) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(clear.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(start.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("uses a custom list name when the parent saved one", () => {
    adventure = { ...draftAdventure, name: "Zaterdag" };
    renderReview();
    expect(screen.getByRole("heading", { name: "Zaterdag" })).toBeTruthy();
  });

  it("opens the product picker from the floating add button", () => {
    renderReview();
    fireEvent.click(screen.getByTestId("add-products"));
    expect(screen.getByText("Zoekmodus")).toBeTruthy();
  });

  it("opens save from the footer Bewaar button and clears from the bottom link", () => {
    renderReview();
    fireEvent.click(screen.getByTestId("save-later"));
    expect(screen.getByText("Lijstje bewaren")).toBeTruthy();

    cleanup();
    renderReview();
    fireEvent.click(screen.getByTestId("clear-list"));
    expect(dispatch).toHaveBeenCalledWith({ type: "clear-open-items" });
  });

  it("shares from the header and goes home from back", () => {
    renderReview();
    fireEvent.click(screen.getByTestId("share-list-review"));
    expect(screen.getByText("Deel lijstje")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Terug"));
    expect(screen.getByText("Home")).toBeTruthy();
  });

  it("keeps the footer free of a product count on a one-item list", () => {
    adventure = { ...draftAdventure, items: [draftAdventure.items[0]] };
    renderReview();
    expect(screen.queryByTestId("review-count")).toBeNull();
    expect(screen.queryByText("1 product")).toBeNull();
    expect(screen.getByTestId("save-later").textContent).toBe("Bewaar");
    expect(screen.getByTestId("start").textContent).toBe("Start speurtocht →");
  });
});
