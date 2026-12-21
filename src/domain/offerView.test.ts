import { describe, expect, it } from "vitest";
import { extraQuantity, offerView, restatesPrice } from "./offerView";
import type { OfferRow } from "./offers";

const MANDARIJN: OfferRow = {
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
};

describe("restatesPrice", () => {
  it("recognises a label that only repeats the promotional price", () => {
    expect(restatesPrice("Voor 3,49", 3.49)).toBe(true);
    expect(restatesPrice("Nu €3.49 per stuk", 3.49)).toBe(true);
    expect(restatesPrice("3,49", 3.49)).toBe(true);
    expect(restatesPrice("Voor € 3,49", 3.49)).toBe(true);
  });

  it("keeps labels that say more", () => {
    expect(restatesPrice("1+1 gratis", 3.49)).toBe(false);
    expect(restatesPrice("25% korting", 3.49)).toBe(false);
    expect(restatesPrice("2e halve prijs", 3.49)).toBe(false);
    expect(restatesPrice("Voor 3,99", 3.49)).toBe(false);
    expect(restatesPrice("Voor 3,49 met Bonuskaart", 3.49)).toBe(false);
  });
});

describe("extraQuantity", () => {
  it("drops a unit the name already contains, whatever the case, comma, dot or spacing", () => {
    expect(extraQuantity("Jumbo Mandarijnen Groot 1,5 kg", "1.5 KG")).toBeUndefined();
    expect(extraQuantity("Arla Melk 1 L", "1l")).toBeUndefined();
    expect(extraQuantity("Pasta 500g", "500 g")).toBeUndefined();
  });

  it("keeps a unit that is not in the name", () => {
    expect(extraQuantity("Jumbo Mandarijnen Groot", "1.5 KG")).toBe("1.5 KG");
    expect(extraQuantity("Jumbo Mandarijnen 11,5 kg", "1.5 KG")).toBe("1.5 KG");
    expect(extraQuantity("Melk 1 liter", "1 l")).toBe("1 l");
    expect(extraQuantity("Banaan", undefined)).toBeUndefined();
  });
});

describe("offerView", () => {
  it("shows one price line when the label repeats the price", () => {
    const view = offerView(MANDARIJN);
    expect(view.promo).toBeUndefined();
    expect(view).toMatchObject({
      price: { now: "€3,49", was: "€4,49" },
      quantity: undefined,
      until: "t/m zondag 27 december",
    });
  });

  it("shows a real promotion next to the price without repeating the number", () => {
    const view = offerView({ ...MANDARIJN, promotionText: "25% korting", promotionMechanism: "percentage" });
    expect(view.promo).toBe("25% korting");
    expect(view.price).toEqual({ now: "€3,49", was: "€4,49" });
  });

  it("has no struck-through price without a higher normal price", () => {
    expect(offerView({ ...MANDARIJN, originalPrice: undefined }).price).toEqual({ now: "€3,49" });
    expect(offerView({ ...MANDARIJN, originalPrice: 3.49 }).price).toEqual({ now: "€3,49" });
  });

  it("leads with the terms of a multi-buy or 1+1 deal and mutes the normal price", () => {
    const multi = offerView({ ...MANDARIJN, promotionMechanism: "multi_buy", promotionText: "2 voor 5.00", multiBuyQuantity: 2, multiBuyPrice: 5 });
    expect(multi).toMatchObject({ promo: "2 voor €5,00", normal: "Normaal €4,49" });
    expect(multi.price).toBeUndefined();
    const plus = offerView({ ...MANDARIJN, promotionMechanism: "one_plus_one", promotionText: "1+1 gratis", promotionalPrice: undefined });
    expect(plus).toMatchObject({ promo: "1+1 gratis", normal: "Normaal €4,49" });
  });

  it("falls back to a plain 'Aanbieding' heading when nothing else is known", () => {
    const view = offerView({ ...MANDARIJN, promotionText: undefined, promotionMechanism: undefined, promotionalPrice: undefined, originalPrice: undefined });
    expect(view).toMatchObject({ promo: "Aanbieding" });
    expect(view.price).toBeUndefined();
    expect(view.normal).toBeUndefined();
  });

  it("does not show a generic 'Aanbieding' pill next to a price", () => {
    expect(offerView({ ...MANDARIJN, promotionText: undefined }).promo).toBeUndefined();
  });

  it("has no validity when the end date is unknown, and keeps the conditions", () => {
    const view = offerView({ ...MANDARIJN, validUntil: undefined, onlineOnly: true, maxPerCustomer: 4 });
    expect(view.until).toBeUndefined();
    expect(view.conditions).toEqual(["Alleen online", "Maximaal 4 per klant"]);
  });
});
