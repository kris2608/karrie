import { euro, mechanismText, validUntilText, type OfferRow } from "./offers";

/** Words that only introduce a price ("Voor 3,49", "Nu slechts € 3.49 per stuk"); they carry no extra promotion. */
const PRICE_FILLER = new Set(["voor", "nu", "alleen", "slechts", "van", "prijs", "per", "stuk", "aanbieding", "actie", "euro", "eur", "de", "je", "bij"]);

/** True when a promotion label does nothing but repeat the promotional price. */
export function restatesPrice(label: string, price: number): boolean {
  const target = Math.round(price * 100);
  let found = false;
  const rest = label
    .toLowerCase()
    .replace(/€/g, " ")
    .replace(/\d+(?:[.,]\d+)?/g, (match) => {
      if (Math.round(Number(match.replace(",", ".")) * 100) === target) {
        found = true;
        return " ";
      }
      return match;
    })
    .split(/[^\p{L}\p{N}%+]+/u)
    .filter(Boolean);
  return found && rest.every((word) => PRICE_FILLER.has(word));
}

const compactUnit = (text: string) => text.toLowerCase().replace(/,/g, ".").replace(/\s+/g, "");

/** The quantity to show next to a product name; nothing when the name already says it ("1,5 kg" vs "1.5 KG"). */
export function extraQuantity(productName: string, quantity: string | undefined): string | undefined {
  const unit = quantity?.trim();
  if (!unit) return undefined;
  const escaped = compactUnit(unit).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(?<![\\d.])" + escaped + "(?![\\p{L}\\d])", "u").test(compactUnit(productName)) ? undefined : unit;
}

export type OfferView = {
  /** Real promotion info beyond a repeated price: "1 + 1 gratis", "25% korting", "2 voor €5". */
  promo?: string;
  /** The one price line: what it costs now, and what it was when that is higher. */
  price?: { now: string; was?: string };
  /** Shown muted under a deal without a single price, e.g. "Normaal €1,79". */
  normal?: string;
  productName: string;
  quantity?: string;
  until?: string;
  conditions: string[];
};

/** What the offer sheet shows: one hero price or promotion, never the same number twice. */
export function offerView(offer: OfferRow): OfferView {
  const { headline, conditions } = mechanismText(offer);
  const kind = offer.promotionMechanism;
  const perItem = kind === "multi_buy" || kind === "one_plus_one" || kind === "volume";
  const view: OfferView = {
    productName: offer.productName,
    quantity: extraQuantity(offer.productName, offer.quantity),
    until: validUntilText(offer),
    conditions,
  };
  const now = offer.promotionalPrice;
  if (!perItem && now !== undefined) {
    view.price = { now: euro(now) };
    if (offer.originalPrice !== undefined && offer.originalPrice > now) view.price.was = euro(offer.originalPrice);
    if (headline !== "Aanbieding" && !restatesPrice(headline, now)) view.promo = headline;
  } else {
    view.promo = headline;
    if (offer.originalPrice !== undefined) view.normal = "Normaal " + euro(offer.originalPrice);
  }
  return view;
}
