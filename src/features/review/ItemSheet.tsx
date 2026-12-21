import { useEffect, useRef, useState } from "react";
import { hasPhoto, ItemArt, useArt } from "../../components/ItemArt";
import { NutriScoreMark } from "../../components/NutriScoreLogo";
import { CameraIcon } from "../../components/ui/PhotoButton";
import { PressButton } from "../../components/ui/PressButton";
import { Sheet } from "../../components/ui/Sheet";
import { StarIcon } from "../../components/ui/StarIcon";
import { CATEGORIES, categoryLabel, isCategoryId } from "../../domain/categories";
import { CATEGORY_TINT } from "../../domain/categoryTint";
import { hasSuggestion, missionOn } from "../../domain/discovery";
import { privateLabelLookupKey, privateLabelQuery, wantsPrivateLabels } from "../../domain/imageIdentity";
import { productHeading } from "../../domain/productHeading";
import { retailerName, type RetailerId } from "../../domain/retailers";
import type { AdventureItem, NamePhoto } from "../../domain/types";
import { productById } from "../../data/catalog";
import { confirmPackSize } from "../../services/barcode/pack";
import { namePhotoCredit } from "../../services/images/nameImage";
import { storeCredit } from "../../services/images/storeImage";
import { useAdventure } from "../../state/AdventureContext";
import { privateLabelImages, usePrivateLabelAnswer } from "../../storage/nameImages";
import type { OfferView } from "../../storage/offers";
import { OfferTag, offerLabel } from "../offers/OfferTag";
import { PackConflict } from "../photo/PackConflict";
import { useOffNutrition } from "../add/useOffNutrition";
import { AlternativePreviewSheet } from "./AlternativePreviewSheet";
import { DrawingPicker } from "./DrawingPicker";
import { PictureBlock } from "./PictureBlock";

type ItemSheetProps = {
  item: AdventureItem | null;
  onClose: () => void;
  onRestore: () => void;
  onPhoto: () => void;
  onRemove: () => void;
  /** Deal for this item, when the list has a supermarket selected. */
  offer?: OfferView;
  retailer?: RetailerId;
  onOffer?: () => void;
};

export function ItemSheet({ item, onClose, onRestore, onPhoto, onRemove, offer, retailer, onOffer }: ItemSheetProps) {
  return (
    <Sheet open={Boolean(item)} onClose={onClose} label={item ? `Bewerk ${item.name}` : "Product"}>
      {item && (
        <ItemEditor
          key={item.id}
          item={item}
          onClose={onClose}
          onRestore={onRestore}
          onPhoto={onPhoto}
          onRemove={onRemove}
          offer={offer}
          retailer={retailer}
          onOffer={onOffer}
        />
      )}
    </Sheet>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4 20h4.2L19.4 8.8a1.8 1.8 0 0 0 0-2.5l-1.7-1.7a1.8 1.8 0 0 0-2.5 0L4 15.8V20z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M13.6 6.2l4.2 4.2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SelectChevron() {
  return (
    <svg className="scan-select-chevron" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MissionBlock({ item }: { item: AdventureItem }) {
  const { settings, declined, dispatch } = useAdventure();
  const assessment = item.alternative;
  if (!assessment || !hasSuggestion(item)) return null;
  const on = missionOn(item, declined);
  const hint = on ? "Je kind krijgt deze missie in de winkel" : assessment.evidence === "label" ? "Uit" : "Uit: niet op het etiket gezien";
  return (
    <section className="mission-block" data-testid="mission-block">
      <header>
        <StarIcon />
        <strong>Bonusmissie: {assessment.alternativeType}</strong>
      </header>
      {assessment.parentExplanation && <p>{assessment.parentExplanation}</p>}
      <button
        type="button"
        role="switch"
        aria-checked={on}
        className={on ? "switch-row is-on" : "switch-row"}
        data-testid="mission-switch"
        onClick={() => dispatch({ type: "set-mission", itemId: item.id, enabled: !on })}
      >
        <span className="switch-label">
          <strong>Bonusmissie {on ? "aan" : "uit"}</strong>
          <small>{hint}</small>
        </span>
        <span className="switch-track" aria-hidden="true">
          <span className="switch-thumb" />
        </span>
      </button>
      {!settings.smartDiscovery && <small>Bonusmissies staan uit voor de hele app.</small>}
      <small>Een suggestie van OpenAI. Kijk altijd zelf even op het etiket.</small>
    </section>
  );
}

function ItemEditor({ item, onClose, onRestore, onPhoto, onRemove, offer, retailer, onOffer }: ItemSheetProps & { item: AdventureItem }) {
  const { dispatch, adventure } = useAdventure();
  const [name, setName] = useState(item.name);
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState<NamePhoto | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const parentPhoto = item.imageSource === "parent" && Boolean(item.photoId);
  const art = useArt(item);
  const heading = productHeading({
    name: item.name,
    brand: item.brand,
    packageSize: item.packageSize,
    variant: item.recognition?.variant,
  });
  const listRetailer = adventure?.retailer;
  const crossRetailer =
    item.privateLabelRetailer && listRetailer && item.privateLabelRetailer !== listRetailer ? item.privateLabelRetailer : undefined;
  const plQuery = crossRetailer && listRetailer && wantsPrivateLabels(item, listRetailer) ? privateLabelQuery(item) : null;
  const plKey = plQuery && listRetailer ? privateLabelLookupKey(plQuery, listRetailer) : undefined;
  const altAnswer = usePrivateLabelAnswer(plKey);
  const jumboAlt = altAnswer?.privateLabelAlternatives?.[0] ?? null;
  const nutrition = useOffNutrition(item.ean, item.nutrition);
  const photoCredit =
    art.pick?.source === "prijsprofeet" && art.store
      ? storeCredit(art.store)
      : art.pick?.source === "name" && art.name
        ? namePhotoCredit(art.name)
        : null;
  const offLine = item.offAttribution
    ? `Gegevens: Open Food Facts (ODbL)${art.pick?.source === "off" ? ", foto's CC BY-SA" : ""}`
    : art.pick?.source === "off"
      ? "Foto: Open Food Facts (CC BY-SA)."
      : null;
  const attribution = [offLine, photoCredit].filter(Boolean).join(" ");

  useEffect(() => {
    if (plKey) privateLabelImages.request(plKey);
  }, [plKey]);

  useEffect(() => {
    if (!editing) return;
    const main = rootRef.current?.querySelector(".item-sheet-main");
    if (main instanceof HTMLElement) main.scrollTop = 0;
    const body = rootRef.current?.closest(".sheet-body");
    if (body instanceof HTMLElement) body.scrollTop = 0;
  }, [editing]);

  function saveName() {
    const next = name.trim();
    if (next && next !== item.name) dispatch({ type: "edit-item", itemId: item.id, name: next });
    else setName(item.name);
  }

  function done() {
    saveName();
    onClose();
  }

  function adopt(photo: NamePhoto) {
    if (!listRetailer) return;
    dispatch({
      type: "adopt-commercial",
      itemId: item.id,
      name: photo.productName.slice(0, 40),
      ...(photo.brand && { brand: photo.brand.slice(0, 40) }),
      privateLabelRetailer: listRetailer,
      photo,
    });
    setPreview(null);
  }

  const hasNutri = Boolean(nutrition?.nutriscore);

  return (
    <div ref={rootRef} className={editing ? "item-sheet-panel is-editing" : "item-sheet-panel"} data-testid="item-detail">
      <div className="item-sheet-main">
      <header className="pp-hero item-sheet-hero">
        <div className="pp-art-wrap" style={{ ["--pp-tint" as string]: CATEGORY_TINT[item.category] }}>
          <ItemArt item={item} className="item-sheet-art product-preview-art pp-art" />
          {hasNutri && (
            <div className="pp-nutri">
              <NutriScoreMark grade={nutrition?.nutriscore} />
            </div>
          )}
          {!editing && (
            <button
              type="button"
              className="item-sheet-edit"
              data-testid="item-edit-open"
              aria-label="Aanpassen"
              onClick={() => setEditing(true)}
            >
              <PencilIcon />
            </button>
          )}
        </div>
        <h2 className="pp-title">{heading.title}</h2>
        {heading.subtitle && <p className="pp-subtitle">{heading.subtitle}</p>}
        <div className="pp-pills">
          <span className="pp-pill pp-pill-category">{categoryLabel(item.category)}</span>
          {offer && retailer && (
            <button
              type="button"
              className="offer-tag-button"
              data-testid="item-offer"
              aria-label={`${offerLabel(offer.shown, retailer)}: details`}
              onClick={onOffer}
            >
              <OfferTag shown={offer.shown} retailer={retailer} />
            </button>
          )}
        </div>
      </header>
      {attribution && (
        <p className="scan-attribution pp-attribution" data-testid="item-attribution">
          {attribution}
        </p>
      )}
      {item.packConflict && item.fieldSources?.packageSize !== "parent" && (
        <PackConflict
          choices={item.packConflict.choices}
          raw={item.packConflict.raw}
          onConfirm={(quantity) => {
            dispatch({ type: "confirm-pack-size", itemId: item.id, packageSize: quantity });
            if (item.ean) void confirmPackSize(item.ean, quantity);
          }}
        />
      )}
      {crossRetailer && listRetailer && (
        <p className="item-sheet-note" data-testid="cross-retailer-note">
          Dit is een {retailerName(crossRetailer)}-product. Je hebt nu {retailerName(listRetailer)} geselecteerd.
          {jumboAlt && (
            <>
              {" "}
              <button type="button" className="text-button" data-testid="view-retailer-alternative" onClick={() => setPreview(jumboAlt)}>
                Bekijk {retailerName(listRetailer)}-alternatief
              </button>
            </>
          )}
        </p>
      )}

      <MissionBlock item={item} />

      {editing && (
        <div className="item-edit" data-testid="item-edit">
          <label className="scan-field">
            <span>Naam</span>
            <input
              data-testid="item-name"
              value={name}
              maxLength={40}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
              onBlur={saveName}
              onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            />
          </label>
          <label className="scan-field">
            <span>Afdeling</span>
            <span className="scan-select">
              <select
                data-testid="item-category"
                value={item.category}
                onChange={(event) => {
                  const next = event.target.value;
                  if (isCategoryId(next) && next !== item.category) {
                    dispatch({ type: "edit-item", itemId: item.id, category: next });
                  }
                }}
              >
                {CATEGORIES.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </select>
              <SelectChevron />
            </span>
          </label>
          {!item.ean && (
            <DrawingPicker
              name={name}
              category={item.category}
              icon={item.icon}
              onPick={(id) => dispatch({ type: "edit-item", itemId: item.id, icon: id, productId: productById(id) ? id : undefined })}
            />
          )}
          <PictureBlock item={item} />
          <div className="item-sheet-actions">
            {!item.ean && (
              <PressButton variant="quiet" wide data-testid="photo-pack" onClick={onPhoto}>
                <CameraIcon />
                {parentPhoto ? "Nieuwe foto" : "Maak foto"}
              </PressButton>
            )}
            {!item.ean && hasPhoto(item) && (
              <PressButton variant="quiet" wide data-testid="restore-generic" onClick={onRestore}>
                Gebruik Karrie-tekening
              </PressButton>
            )}
            <PressButton variant="quiet" wide className="pbtn-danger" data-testid="remove-item" onClick={onRemove}>
              Verwijder van lijst
            </PressButton>
          </div>
        </div>
      )}
      </div>

      <PressButton variant="primary" size="l" wide onClick={done}>
        Klaar
      </PressButton>

      <AlternativePreviewSheet open={Boolean(preview)} photo={preview} retailer={listRetailer} onClose={() => setPreview(null)} onConfirm={adopt} />
    </div>
  );
}
