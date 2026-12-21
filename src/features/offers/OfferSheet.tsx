import { offerView, type OfferView } from "../../domain/offerView";
import type { Offer, Shown } from "../../domain/offers";
import { retailerName } from "../../domain/retailers";
import { Sheet } from "../../components/ui/Sheet";
import { Attribution, TagIcon } from "./OfferTag";

export type OpenOffer = { itemName: string; offer: Offer; shown: Shown };

export function OfferSheet({ open, onClose }: { open: OpenOffer | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(open)} onClose={onClose} label="Aanbieding">
      {open && <OfferDetails {...open} />}
    </Sheet>
  );
}

function ExternalIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="offer-go-icon">
      <path d="M14 4h6v6M20 4l-9 9M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Hero({ view }: { view: OfferView }) {
  if (view.price) {
    return (
      <div className="offer-hero">
        {view.promo && <p className="offer-promo">{view.promo}</p>}
        <p className="offer-price-line" data-testid="offer-price">
          <strong className="offer-now">{view.price.now}</strong>
          {view.price.was && (
            <del className="offer-was">
              <span className="sr-only">was </span>
              {view.price.was}
            </del>
          )}
        </p>
      </div>
    );
  }
  return (
    <div className="offer-hero">
      <h2 className="offer-deal">{view.promo}</h2>
      {view.normal && <p className="offer-normal">{view.normal}</p>}
    </div>
  );
}

function OfferDetails({ itemName, offer, shown }: OpenOffer) {
  const store = retailerName(offer.retailer);
  const view = offerView(offer);
  return (
    <div className="offer-details" data-testid="offer-sheet">
      <p className={shown === "maybe" ? "offer-kicker is-maybe" : "offer-kicker"}>
        <TagIcon />
        {shown === "deal" ? `Aanbieding bij ${store}` : `Mogelijke aanbieding bij ${store}`}
      </p>
      <Hero view={view} />
      <div className="offer-card" data-testid="offer-card">
        <p className="offer-product">
          {view.productName}
          {view.quantity && <span className="offer-quantity"> · {view.quantity}</span>}
        </p>
        {view.until && <p className="offer-until">Geldig {view.until}</p>}
        {view.conditions.length > 0 && (
          <ul className="offer-conditions">
            {view.conditions.map((condition) => (
              <li key={condition}>{condition}</li>
            ))}
          </ul>
        )}
      </div>
      {offer.sourceUrl && (
        <a className="pbtn pbtn-secondary pbtn-wide offer-go" data-testid="offer-link" href={offer.sourceUrl} target="_blank" rel="noopener noreferrer">
          Bekijk bij {store}
          <ExternalIcon />
        </a>
      )}
      <div className="offer-foot">
        {shown === "maybe" && <p className="offer-note">Controleer in de winkel of dit jouw product is. Op je lijstje staat: {itemName}.</p>}
        <Attribution />
      </div>
    </div>
  );
}
