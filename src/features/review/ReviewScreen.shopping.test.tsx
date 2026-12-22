/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { Adventure } from "../../domain/types";
import { ReviewScreen } from "./ReviewScreen";

const dispatch = vi.fn();

const adventure: Adventure = {
  id: "adv",
  name: "Zaterdag",
  phase: "shopping",
  createdAt: 1,
  updatedAt: 1,
  categoryOrder: ["dairy", "bakery"],
  history: [],
  items: [
    {
      id: "found-1",
      productId: "melk",
      name: "Melk",
      icon: "milk",
      category: "dairy",
      quantity: 1,
      status: "found",
    },
    {
      id: "open-1",
      productId: "brood",
      name: "Brood",
      icon: "brood",
      category: "bakery",
      quantity: 1,
      status: "pending",
    },
  ],
};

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

vi.mock("../offers/OfferTag", () => ({
  OfferTag: () => <span>Aanbieding</span>,
  offerLabel: () => "Aanbieding",
  TagIcon: () => null,
  Attribution: () => null,
}));

vi.mock("../offers/OfferSheet", () => ({
  OfferSheet: () => null,
}));

vi.mock("../offers/RetailerPicker", () => ({
  RetailerPicker: () => null,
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

function renderReview() {
  return render(
    <MemoryRouter initialEntries={["/controleren"]}>
      <Routes>
        <Route path="/controleren" element={<ReviewScreen />} />
        <Route path="/winkel" element={<p>Winkel</p>} />
        <Route path="/toevoegen" element={<p>Toevoegen</p>} />
        <Route path="/" element={<p>Home</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  dispatch.mockReset();
});

describe("ReviewScreen during a paused hunt", () => {
  it("stays on the list, keeps found progress, and lets the parent edit remaining items", () => {
    renderReview();

    expect(screen.queryByText("Er is nog geen lijstje.")).toBeNull();
    expect(screen.getByText("Zaterdag")).toBeTruthy();
    expect(screen.getByText("Brood")).toBeTruthy();
    expect(screen.queryByText("Melk")).toBeNull();
    expect(screen.getByTestId("add-products").className).toContain("review-add-fab");
    expect(screen.queryByTestId("scan-products")).toBeNull();
    expect(screen.queryByText("+ Product toevoegen...")).toBeNull();
    expect(screen.queryByTestId("review-count")).toBeNull();
    expect(screen.queryByText("1 nog te zoeken")).toBeNull();
    expect(screen.getByTestId("start").textContent).toContain("Verder speuren");
    expect(screen.getByTestId("start").closest(".dock-review")).toBeTruthy();
    expect(screen.getByTestId("start").closest(".dock-review-pair")).toBeNull();
    expect(screen.queryByTestId("list-overflow")).toBeNull();
    expect(screen.queryByTestId("save-later")).toBeNull();
    expect(screen.queryByTestId("clear-list")).toBeNull();

    fireEvent.click(screen.getByTestId("edit-item"));
    expect(screen.getByTestId("item-sheet").textContent).toBe("open-1");
    expect(dispatch).not.toHaveBeenCalledWith({ type: "start-shopping" });
  });

  it("adds products without leaving the shopping phase", () => {
    renderReview();
    fireEvent.click(screen.getByTestId("add-products"));
    expect(screen.getByText("Toevoegen")).toBeTruthy();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("resumes the hunt without restarting shopping or clearing found items", () => {
    renderReview();
    fireEvent.click(screen.getByTestId("start"));
    expect(screen.getByText("Winkel")).toBeTruthy();
    expect(dispatch).not.toHaveBeenCalledWith({ type: "start-shopping" });
  });
});
