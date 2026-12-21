import { useEffect, useRef, useSyncExternalStore } from "react";
import { isBundledCatalogId, productById } from "../data/catalog";
import { categoryLabelShort } from "../domain/categories";
import { CATEGORY_EMOJI, CATEGORY_TINT } from "../domain/categoryTint";
import { trackEvent } from "../services/analytics";
import { hasOffPhoto, identityOf, nameImageLookupKey, wantsNameImage, wantsReference, wantsStoreImage } from "../domain/imageIdentity";
import type { CategoryId, ImageSource, NamePhoto, PackInfo } from "../domain/types";
import type { StoreImage } from "../services/images/storeImage";
import { useAdventure } from "../state/AdventureContext";
import { useNameAnswer } from "../storage/nameImages";
import { usePhotoUrl } from "../storage/photos";
import { useReferenceUrl } from "../storage/references";
import { useStoreImage } from "../storage/storeImages";
import { ProductArt } from "./ProductArt";

type ArtItem = Pick<
  PackInfo,
  | "ean"
  | "kind"
  | "imageUrl"
  | "imageKind"
  | "imageSource"
  | "photoId"
  | "imageChoice"
  | "brand"
  | "packageSize"
  | "source"
  | "recognition"
  | "illustrationId"
  | "illustration"
  | "namePhoto"
> & {
  icon: string;
  name: string;
  /** With a productId outside the bundled catalog, a no-photo item gets a department tile instead of a stand-in drawing. */
  productId?: string;
  category?: CategoryId;
};

/** A typed or scanned product the bundled catalog has no drawing for. */
export function wantsTile(item: Pick<ArtItem, "productId" | "category">): item is { productId: string; category: CategoryId } {
  return Boolean(item.category && item.productId && !productById(item.productId));
}

export function hasPhoto(item: Pick<PackInfo, "imageUrl" | "imageKind" | "photoId">): boolean {
  return item.imageKind === "photo" && Boolean(item.photoId || item.imageUrl);
}

/**
 * Where a shown picture came from: Open Food Facts, a retailer via PrijsProfeet (exact barcode), a photo found by a
 * typed product's name, a found reference, or the parent.
 */
export type ArtSource = ImageSource | "name" | "reference";
export type ArtCandidates = Partial<Record<ArtSource, string | null>>;
export type ArtPick = { source: ArtSource; url: string };

/** Without a choice: exact-EAN retailer photo, Open Food Facts, a photo by name, a found reference, the parent's photo. */
export const AUTOMATIC_ORDER: readonly ArtSource[] = ["prijsprofeet", "off", "name", "reference", "parent"];

/**
 * The parent's choice wins; when the chosen picture is missing or broken the automatic order fills in, without
 * changing the choice. "photo" is the item's own photo (the parent's, or the Open Food Facts front it replaced).
 */
export function pickArt(choice: PackInfo["imageChoice"], candidates: ArtCandidates): ArtPick | null {
  if (choice === "drawing") return null;
  const preferred: ArtSource[] =
    choice === "photo"
      ? ["parent", "off"]
      : choice === "off"
        ? ["off"]
        : choice === "reference"
          ? ["prijsprofeet", "name", "reference"]
          : [];
  for (const source of [...preferred, ...AUTOMATIC_ORDER]) {
    const url = candidates[source];
    if (url) return { source, url };
  }
  return null;
}

/** Picture URLs that failed to load in this session; every view of the same item skips them alike. */
const broken = new Set<string>();
const brokenListeners = new Set<() => void>();
let brokenVersion = 0;

export function markBroken(url: string) {
  if (broken.has(url)) return;
  broken.add(url);
  brokenVersion += 1;
  for (const listener of brokenListeners) listener();
}

export function useBroken(): (url: string | null | undefined) => string | null {
  useSyncExternalStore(
    (listener) => {
      brokenListeners.add(listener);
      return () => void brokenListeners.delete(listener);
    },
    () => brokenVersion,
  );
  return (url) => (url && !broken.has(url) ? url : null);
}

/** The photo the parent confirmed, or for typed products the reliable match from its name lookup. */
export function useNamePhoto(item: Pick<PackInfo, "ean" | "kind" | "namePhoto"> & { name: string }): NamePhoto | null {
  const { adventure } = useAdventure();
  const key = wantsNameImage(item) ? nameImageLookupKey(item.name, adventure?.retailer) : undefined;
  const answer = useNameAnswer(key);
  if (item.namePhoto) return item.namePhoto;
  if (!wantsNameImage(item)) return null;
  return answer?.classification === "branded" ? answer.match : null;
}

/** What ItemArt shows for an item, and where it came from; also used for the credit line. */
export function useArt(item: ArtItem): { pick: ArtPick | null; drawing: string | null; store: StoreImage | null; name: NamePhoto | null } {
  const usable = useBroken();
  const local = usePhotoUrl(item.imageKind === "photo" ? item.photoId : undefined);
  const own = hasPhoto(item);
  const store = useStoreImage(wantsStoreImage(item) ? item.ean : undefined);
  const named = useNamePhoto(item);
  const identity = identityOf(item);
  const wanted = wantsReference(identity, item.imageChoice, hasOffPhoto(item), Boolean(store || (named && usable(named.imageUrl))));
  const reference = useReferenceUrl(wanted ? identity : null);
  const pick = pickArt(item.imageChoice, {
    off: usable(own && !item.photoId ? item.imageUrl : null),
    prijsprofeet: usable(store?.imageUrl),
    name: usable(named?.imageUrl),
    reference: usable(reference?.url),
    parent: usable(own && item.photoId ? local : null),
  });
  const drawing = usable(usePhotoUrl(item.illustrationId));
  return { pick, drawing, store: pick?.source === "prijsprofeet" ? store : null, name: pick?.source === "name" ? named : null };
}

/**
 * Neutral stand-in for a typed product whose drawing is not there yet. It names no department on purpose: a lettuce
 * or an apple for "Gember" is wrong for the seconds it takes before the real drawing arrives.
 */
export function ArtPlaceholder({ className, pulsing = true }: { className?: string; pulsing?: boolean }) {
  const classes = ["product-art", "fallback-tile", "art-placeholder", pulsing ? "drawing-pending" : "", className ?? ""].filter(Boolean).join(" ");
  return (
    <span className={classes} data-source={pulsing ? "pending" : "placeholder"}>
      <span className="placeholder-cue" aria-hidden="true">
        {pulsing ? (
          <svg className="placeholder-icon is-sparkle" viewBox="0 0 48 48">
            <path d="M20 6c1.4 8.6 4.4 11.6 13 13-8.6 1.4-11.6 4.4-13 13-1.4-8.6-4.4-11.6-13-13 8.6-1.4 11.6-4.4 13-13z" />
            <path className="placeholder-spark" d="M36 26c.9 5 2.6 6.7 7.6 7.6-5 .9-6.7 2.6-7.6 7.6-.9-5-2.6-6.7-7.6-7.6 5-.9 6.7-2.6 7.6-7.6z" />
          </svg>
        ) : (
          <svg className="placeholder-icon is-picture" viewBox="0 0 48 48">
            <rect x="6" y="9" width="36" height="30" rx="8" fill="none" strokeWidth="3.6" />
            <circle cx="17" cy="20" r="3.6" />
            <path d="M9 34l10-9 7 6 5-4 8 7z" />
          </svg>
        )}
        {pulsing && (
          <span className="placeholder-dots">
            <i />
            <i />
            <i />
          </span>
        )}
      </span>
      <span className="fallback-word">{pulsing ? "Tekening wordt gemaakt…" : ""}</span>
    </span>
  );
}

function FallbackTile({ category, className }: { category: CategoryId; className?: string }) {
  return (
    <span
      className={className ? `product-art fallback-tile ${className}` : "product-art fallback-tile"}
      data-source="tile"
      style={{ ["--tile" as string]: CATEGORY_TINT[category] }}
    >
      <span className="fallback-emoji" aria-hidden="true">
        {CATEGORY_EMOJI[category]}
      </span>
      <span className="fallback-word">{categoryLabelShort(category)}</span>
    </span>
  );
}

export function ItemArt({ item, className }: { item: ArtItem; className?: string }) {
  const { pick, drawing } = useArt(item);
  const pending = !pick && !drawing && item.illustration === "pending";
  const tile = !pick && !drawing && wantsTile(item);
  const shown = pick ? "photo" : drawing ? "drawing" : pending ? "pending" : tile ? "tile" : "stock_drawing";
  const key = item.productId ?? item.icon;
  /** A drawing that arrives after the placeholder fades in; one that was already there just shows. */
  const waited = useRef(false);
  if (pending) waited.current = true;
  useEffect(() => {
    trackEvent({ name: "product_image_shown", data: { kind: shown } }, `image-shown:${shown}:${key}`);
  }, [shown, key]);

  if (pick) {
    return (
      <span className={className ? `product-art item-photo ${className}` : "product-art item-photo"} data-source={pick.source}>
        <img src={pick.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => markBroken(pick.url)} />
      </span>
    );
  }
  if (drawing) {
    return (
      <span className={["product-art item-drawing", waited.current ? "art-arrive" : "", className ?? ""].filter(Boolean).join(" ")}>
        <img src={drawing} alt="" decoding="async" draggable={false} onError={() => markBroken(drawing)} />
      </span>
    );
  }
  if (pending) return <ArtPlaceholder className={className} />;
  if (tile && item.category) return <FallbackTile category={item.category} className={className} />;
  const stockId = item.productId && isBundledCatalogId(item.productId) ? item.productId : item.icon;
  return <ProductArt id={stockId} className={className} />;
}
