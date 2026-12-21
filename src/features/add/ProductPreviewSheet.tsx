import { useState, type ReactNode } from "react";
import { useArt } from "../../components/ItemArt";
import { NutriScoreMark } from "../../components/NutriScoreLogo";
import { PressButton } from "../../components/ui/PressButton";
import { Sheet } from "../../components/ui/Sheet";
import { categoryLabel } from "../../domain/categories";
import { CATEGORY_TINT } from "../../domain/categoryTint";
import { productHeading } from "../../domain/productHeading";
import type { RetailerId } from "../../domain/retailers";
import type { CategoryId, PackInfo } from "../../domain/types";
import { namePhotoCredit } from "../../services/images/nameImage";
import { storeCredit } from "../../services/images/storeImage";
import { OfferTag } from "../offers/OfferTag";
import { useOffNutrition } from "./useOffNutrition";

/** Enough pack fields for art, Nutri-Score, barcode and facts when the tile has a remembered or listed item. */
export type PreviewPack = Pick<PackInfo, "brand" | "packageSize" | "source" | "recognition" | "nutrition" | "ean" | "barcode" | "offAttribution" | "namePhoto" | "imageChoice" | "imageUrl" | "imageKind" | "photoId" | "imageSource"> & {
  name: string;
  icon?: string;
  productId?: string;
  category?: CategoryId;
};

export type ProductPreviewSheetProps = {
  open: boolean;
  name: string;
  category: CategoryId;
  art: ReactNode;
  pack?: PreviewPack;
  mine?: boolean;
  offer?: RetailerId;
  quantity: number;
  onAdd: () => void;
  /** Accessible quantity decrease without long-press. */
  onDecrease?: () => void;
  /** Explicit forget from Mijn producten (never from long-press). */
  onForgetMine?: () => void;
  onClose: () => void;
};

function PreviewAttribution({ pack }: { pack: PreviewPack }) {
  const art = useArt({
    name: pack.name,
    icon: pack.icon ?? "unknown",
    ean: pack.ean,
    brand: pack.brand,
    packageSize: pack.packageSize,
    source: pack.source,
    recognition: pack.recognition,
    namePhoto: pack.namePhoto,
    imageChoice: pack.imageChoice,
    imageUrl: pack.imageUrl,
    imageKind: pack.imageKind,
    photoId: pack.photoId,
    imageSource: pack.imageSource,
  });
  const photoCredit =
    art.pick?.source === "prijsprofeet" && art.store
      ? storeCredit(art.store)
      : art.pick?.source === "name" && art.name
        ? namePhotoCredit(art.name)
        : null;
  const offLine = pack.offAttribution
    ? `Gegevens: Open Food Facts (ODbL)${art.pick?.source === "off" ? ", foto's CC BY-SA" : ""}`
    : pack.barcode?.sourceName === "Open Food Facts"
      ? "Gegevens: Open Food Facts (ODbL)"
      : art.pick?.source === "off"
        ? "Foto: Open Food Facts (CC BY-SA)."
        : null;
  const line = [offLine, photoCredit].filter(Boolean).join(" ");
  if (!line) return null;
  return (
    <p className="scan-attribution pp-attribution" data-testid="preview-attribution">
      {line}
    </p>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18">
      <path
        d="M5 7h14M10 7V5h4v2m-7 0 .8 11a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L17 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Calm look at a product: art, name, a few facts and one clear action. Editing stays on Controleren;
 * the only change made here is forgetting a remembered product.
 */
export function ProductPreviewSheet({
  open,
  name,
  category,
  art,
  pack,
  mine,
  offer,
  quantity,
  onAdd,
  onDecrease,
  onForgetMine,
  onClose,
}: ProductPreviewSheetProps) {
  const [forgetConfirm, setForgetConfirm] = useState(false);
  const heading = productHeading({
    name,
    brand: pack?.brand,
    packageSize: pack?.packageSize,
    variant: pack?.recognition?.variant,
  });
  const nutrition = useOffNutrition(pack?.ean, pack?.nutrition);
  const hasNutri = Boolean(nutrition?.nutriscore);

  return (
    <Sheet
      open={open}
      onClose={() => {
        setForgetConfirm(false);
        onClose();
      }}
      label={`Informatie over ${heading.title}`}
    >
      <div className="product-preview" data-testid="product-preview">
        <header className="pp-hero">
          <div className="pp-art-wrap" style={{ ["--pp-tint" as string]: CATEGORY_TINT[category] }}>
            <div className="item-sheet-art product-preview-art pp-art">{art}</div>
            {hasNutri && (
              <div className="pp-nutri">
                <NutriScoreMark grade={nutrition?.nutriscore} />
              </div>
            )}
          </div>
          <h2 className="pp-title">{heading.title}</h2>
          {heading.subtitle && <p className="pp-subtitle">{heading.subtitle}</p>}
          <div className="pp-pills">
            <span className="pp-pill pp-pill-category" data-testid="preview-category">
              {categoryLabel(category)}
            </span>
            {mine && <span className="pp-pill pp-pill-mine">Mijn product</span>}
            {offer && <OfferTag shown="deal" retailer={offer} />}
          </div>
        </header>

        {quantity > 0 && onDecrease && (
          <div className="pp-qty" data-testid="preview-qty-stepper">
            <span className="pp-qty-label" data-testid="preview-qty">
              Op je lijstje
            </span>
            <div className="qty-stepper">
              <button type="button" className="qty-btn" data-testid="preview-qty-minus" aria-label="Eén minder" onClick={onDecrease}>
                −
              </button>
              <span aria-live="polite">{quantity}</span>
              <button type="button" className="qty-btn" data-testid="preview-qty-plus" aria-label="Nog één" onClick={onAdd}>
                +
              </button>
            </div>
          </div>
        )}

        {quantity > 0 ? (
          <PressButton variant="primary" size="l" wide data-testid="preview-done" onClick={onClose}>
            Klaar
          </PressButton>
        ) : (
          <PressButton
            variant="primary"
            size="l"
            wide
            data-testid="preview-add"
            onClick={() => {
              onAdd();
              onClose();
            }}
          >
            Op de lijst
          </PressButton>
        )}

        {mine && onForgetMine && !forgetConfirm && (
          <button type="button" className="pp-forget" data-testid="preview-forget-mine" onClick={() => setForgetConfirm(true)}>
            <TrashIcon />
            Verwijder uit Mijn producten
          </button>
        )}
        {mine && onForgetMine && forgetConfirm && (
          <div className="pp-confirm" role="group" aria-label="Verwijderen uit Mijn producten">
            <p>Verdwijnt uit Mijn producten op dit apparaat.</p>
            <div className="pp-confirm-actions">
              <PressButton variant="quiet" size="s" onClick={() => setForgetConfirm(false)}>
                Annuleren
              </PressButton>
              <PressButton variant="quiet" size="s" className="pbtn-danger" data-testid="preview-forget-confirm" onClick={onForgetMine}>
                Verwijderen
              </PressButton>
            </div>
          </div>
        )}

        {pack && <PreviewAttribution pack={pack} />}
      </div>
    </Sheet>
  );
}
