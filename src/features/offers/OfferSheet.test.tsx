/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Offer } from "../../domain/offers";
import { OfferSheet, type OpenOffer } from "./OfferSheet";

afterEach(cleanup);

const OFFER: Offer = {
  retailer: "jumbo",
  sourceProductId: "jumbo_1",
  productName: "Jumbo Mandarijnen Groot 1,5 kg",
  quantity: "1.5 KG",
  promotionStatus: "active",
  promotionalPrice: 3.49,
  originalPrice: 4.49,
  promotionMechanism: "fixed_price",
  promotionText: "Voor 3,49",
  validUntil: "2026-12-27",
  sourceUrl: "https://www.jumbo.com/producten/mandarijnen",
  matchType: "likely",
  matchConfidence: "medium",
  fetchedAt: "2026-12-21T10:00:00.000Z",
};

function open(overrides: Partial<Offer> = {}, shown: OpenOffer["shown"] = "maybe") {
  const onClose = vi.fn();
  render(<OfferSheet open={{ itemName: "Mandarijn", offer: { ...OFFER, ...overrides }, shown }} onClose={onClose} />);
  return onClose;
}

describe("the offer sheet", () => {
  it("shows the price once, with the old price struck through", () => {
    open();
    const sheet = screen.getByTestId("offer-sheet");
    expect(screen.getByTestId("offer-price").textContent).toBe("€3,49was €4,49");
    expect(screen.getByText("€4,49").tagName).toBe("DEL");
    expect(sheet.textContent?.match(/3,49/g)).toHaveLength(1);
    expect(sheet.textContent).not.toContain("Voor 3,49");
  });

  it("shows a real promotion label as a pill next to the price", () => {
    open({ promotionText: "25% korting", promotionMechanism: "percentage" });
    expect(screen.getByText("25% korting").className).toContain("offer-promo");
    expect(screen.getByText("€3,49")).toBeTruthy();
  });

  it("leads with the terms of a 1+1 deal", () => {
    open({ promotionText: "1+1 gratis", promotionMechanism: "one_plus_one", promotionalPrice: undefined });
    expect(screen.getByRole("heading", { name: "1+1 gratis" })).toBeTruthy();
    expect(screen.getByText("Normaal €4,49")).toBeTruthy();
    expect(screen.queryByTestId("offer-price")).toBeNull();
  });

  it("puts the product and validity in one card and does not repeat a unit the name has", () => {
    open();
    const card = screen.getByTestId("offer-card");
    expect(card.textContent).toBe("Jumbo Mandarijnen Groot 1,5 kgGeldig t/m zondag 27 december");
  });

  it("keeps the unit when the name does not have it", () => {
    open({ productName: "Jumbo Mandarijnen Groot" });
    expect(screen.getByTestId("offer-card").textContent).toContain("Jumbo Mandarijnen Groot · 1.5 KG");
  });

  it("links to the store as a full-width button in a new tab", () => {
    open();
    const link = screen.getByTestId("offer-link");
    expect(link.textContent).toBe("Bekijk bij Jumbo");
    expect(link.getAttribute("href")).toBe("https://www.jumbo.com/producten/mandarijnen");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.className).toContain("pbtn-wide");
  });

  it("has no store button without a link", () => {
    open({ sourceUrl: undefined });
    expect(screen.queryByTestId("offer-link")).toBeNull();
  });

  it("has no extra Sluiten button, only the × in the corner, and it closes", () => {
    const onClose = open();
    expect(screen.getAllByRole("button", { name: "Sluiten" })).toHaveLength(1);
    fireEvent.click(screen.getByTestId("sheet-close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape", () => {
    const onClose = open();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks to check a doubtful match as a footnote, and credits PrijsProfeet", () => {
    open();
    expect(screen.getByText("Mogelijke aanbieding bij Jumbo")).toBeTruthy();
    expect(screen.getByText("Controleer in de winkel of dit jouw product is. Op je lijstje staat: Mandarijn.")).toBeTruthy();
    expect(screen.getByText("PrijsProfeet").getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("is straightforward for a sure match", () => {
    open({}, "deal");
    expect(screen.getByText("Aanbieding bij Jumbo")).toBeTruthy();
    expect(screen.queryByText(/Controleer in de winkel/)).toBeNull();
  });

  it("lists the conditions inside the card", () => {
    open({ onlineOnly: true, loyaltyPrice: 2.99, loyaltyProgram: "Bonuskaart" });
    expect(screen.getByTestId("offer-card").textContent).toContain("Alleen online");
    expect(screen.getByTestId("offer-card").textContent).toContain("€2,99 met Bonuskaart");
  });
});
