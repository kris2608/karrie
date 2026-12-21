/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { OfferAnswer } from "../../domain/offers";
import type { Adventure } from "../../domain/types";
import { ShopScreen } from "./ShopScreen";

const adventure: Adventure = {
  id: "adv",
  name: "Test",
  phase: "shopping",
  createdAt: 1,
  updatedAt: 1,
  categoryOrder: ["produce"],
  history: [],
  retailer: "jumbo",
  items: [
    {
      id: "item-appel",
      productId: "appel",
      name: "Appel",
      icon: "appel",
      category: "produce",
      quantity: 1,
      status: "pending",
    },
    {
      id: "item-banaan",
      productId: "banaan",
      name: "Banaan",
      icon: "banaan",
      category: "produce",
      quantity: 1,
      status: "pending",
    },
  ],
};

const maybeAnswer: OfferAnswer = {
  matchType: "likely",
  fetchedAt: "2026-12-21T10:00:00.000Z",
  offer: {
    retailer: "jumbo",
    sourceProductId: "jumbo_appel",
    productName: "Appel",
    promotionStatus: "active",
    matchType: "likely",
    matchConfidence: "medium",
    fetchedAt: "2026-12-21T10:00:00.000Z",
  },
};

vi.mock("../../state/AdventureContext", () => ({
  useAdventure: () => ({
    dispatch: vi.fn(),
    adventure,
    settings: { soundEnabled: false, voiceEnabled: false, voiceOptInSeen: true, smartDiscovery: false, referenceImages: false },
  }),
}));

vi.mock("../../storage/offers", () => ({
  useOfferViews: () => ({
    views: new Map([["item-appel", { answer: maybeAnswer, shown: "maybe" }]]),
    deals: 0,
  }),
}));

vi.mock("./useShopVoice", () => ({
  useShopVoice: () => ({
    replay: vi.fn(),
    onFoundSuccess: vi.fn(),
    onGuessCorrect: vi.fn(),
    onGuessWrong: vi.fn(),
    prepareOptIn: vi.fn(),
  }),
}));

vi.mock("../../hooks/useScreenWakeLock", () => ({
  useScreenWakeLock: () => undefined,
}));

vi.mock("../../services/analytics", () => ({
  trackEvent: vi.fn(),
}));

vi.mock("../../services/analyticsMilestones", () => ({
  ensureAdventureStarted: () => true,
}));

vi.mock("../../feedback/sound", () => ({
  unlockAudio: vi.fn(),
}));

afterEach(() => cleanup());

describe("ShopScreen Nog te vinden offers", () => {
  it("places Actie? under the product name and keeps a matching slot on the neighbor tile", () => {
    render(
      <MemoryRouter initialEntries={["/winkel"]}>
        <Routes>
          <Route path="/winkel" element={<ShopScreen />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("bekijk-lijstje").textContent).toContain("Lijst");
    fireEvent.click(screen.getByTestId("bekijk-lijstje"));
    const list = screen.getByTestId("bekijk-lijstje-sheet");
    expect(list.querySelector(".bekijk-lijstje-head h2")?.textContent).toBe("Nog te vinden");
    expect(
      [...(list.querySelectorAll(".bekijk-lijstje-tools button") ?? [])].map((button) => button.getAttribute("aria-label")),
    ).toEqual(["Lijst aanpassen", "Sluiten"]);
    const cards = screen.getAllByTestId("bekijk-card");
    expect(cards).toHaveLength(2);

    const appel = cards[0];
    const tag = appel.querySelector("[data-testid='offer-tag']");
    expect(tag?.textContent).toContain("Actie?");
    expect(appel.querySelector(".bekijk-offer")?.contains(tag)).toBe(true);
    const children = [...appel.children].map((node) => node.className || node.tagName.toLowerCase());
    expect(children.indexOf("bekijk-offer")).toBeGreaterThan(children.findIndex((name) => name === "strong"));

    const banaan = cards[1];
    expect(banaan.querySelector("[data-testid='offer-tag']")).toBeNull();
    expect(banaan.querySelector(".bekijk-offer")).toBeTruthy();
  });
});
