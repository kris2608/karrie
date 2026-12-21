import { useEffect, useRef, useState, type ReactNode } from "react";
import { ItemArt, markBroken, useBroken } from "../../components/ItemArt";
import { nutriScoreGrade } from "../../components/NutriScoreLogo";
import { ProductArt } from "../../components/ProductArt";
import { PressButton } from "../../components/ui/PressButton";
import { CATEGORIES, categoryLabel, isCategoryId } from "../../domain/categories";
import { categoryIcon } from "../../domain/categoryIcon";
import { declineKey, missionOn } from "../../domain/discovery";
import { candidateHeading } from "../../domain/candidateLabel";
import { newItemFor, selectIdentityCandidate, type ProductDraft } from "../../domain/productDraft";
import { productHeading } from "../../domain/productHeading";
import type { AdventureItem, AlternativeAssessment, CategoryId } from "../../domain/types";
import { trackEvent } from "../../services/analytics";
import { confirmPackSize } from "../../services/barcode/pack";
import { storeCredit } from "../../services/images/storeImage";
import { useAdventure } from "../../state/AdventureContext";
import { savePhoto, usePhotoUrl } from "../../storage/photos";
import { storeImages, useStoreImage } from "../../storage/storeImages";
import { PackConflict } from "./PackConflict";

type PhotoResultSheetProps = {
  /** Null: nothing usable was found and the parent fills it in. */
  draft: ProductDraft | null;
  /** The new photo, if the parent took one; a barcode alone needs none. */
  photoUrl?: string;
  photo?: Blob;
  items: AdventureItem[];
  onRetake: () => void;
  onCancel: () => void;
  /** scan: straight back to the camera for the next product; done: close the camera. */
  onDone: (message: string, after: "scan" | "done") => void;
};

const MISSION_STATE = {
  on: "Staat aan. Uitzetten kan bij het product.",
  off: "Staat uit. Aanzetten kan bij het product.",
  declined: "Staat uit, want vorige keer kozen jullie deze. Aanzetten kan bij het product.",
};

/** Keep the category drawing visible until the remote packshot actually loads. */
function LoadedProductPhoto({ src, className, fallback }: { src: string; className?: string; fallback: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
  }, [src]);
  return (
    <span className={["product-art item-photo", ready ? "is-loaded" : "is-waiting", className ?? ""].filter(Boolean).join(" ")}>
      <span className="product-art-fallback">{fallback}</span>
      <img
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        onLoad={() => setReady(true)}
        onError={() => markBroken(src)}
      />
    </span>
  );
}

function MissionNote({ assessment, state }: { assessment?: AlternativeAssessment; state: keyof typeof MISSION_STATE }) {
  if (assessment?.status !== "possible") return null;
  return (
    <div className="photo-mission" data-testid="photo-mission">
      <strong>Bonusmissie: {assessment.alternativeType}</strong>
      {assessment.parentExplanation && <span>{assessment.parentExplanation}</span>}
      <small>{MISSION_STATE[state]}</small>
    </div>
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

function NutriBadge({ grade, compact }: { grade?: string | null; compact?: boolean }) {
  const letter = nutriScoreGrade(grade);
  if (!letter) return null;
  return (
    <span
      className={["nutri-score", "scan-nutri", compact ? "is-compact" : "", `nutri-${letter.toLowerCase()}`].filter(Boolean).join(" ")}
      aria-label={`Nutri-Score ${letter}`}
      data-testid="nutri-score"
    >
      {letter}
    </span>
  );
}

/** Each source says what it is and under which licence; Open Food Facts data and its photos are listed apart. */
export function sourcesLine(draft: ProductDraft | null, hasPhoto: boolean): string {
  if (!draft) return "De foto blijft alleen op dit apparaat.";
  const parts: string[] = [];
  const barcode = draft.from.barcode;
  if (barcode?.source.kind === "off") parts.push(`Gegevens: Open Food Facts (ODbL)${draft.imageUrl && !hasPhoto ? ", foto CC BY-SA" : ""}.`);
  if (barcode?.source.kind === "web") {
    parts.push(`Gevonden op ${barcode.source.name} via de streepjescode.`);
    const offBits = Boolean(draft.pack.nutrition || draft.pack.ingredients || (draft.imageUrl && !hasPhoto));
    if (offBits) parts.push(`Voeding: Open Food Facts (ODbL)${draft.imageUrl && !hasPhoto ? ", foto CC BY-SA" : ""}.`);
  }
  if (draft.from.photo) parts.push("Herkend met OpenAI.");
  if (draft.from.mine && !barcode && !draft.from.photo) return "Uit Mijn producten.";
  parts.push("Controleer het altijd even zelf.");
  return parts.join(" ");
}

export function PhotoResultSheet({ draft: initialDraft, photoUrl, photo, items, onRetake, onCancel, onDone }: PhotoResultSheetProps) {
  const { declined, dispatch } = useAdventure();
  const [draft, setDraft] = useState(initialDraft);
  const [name, setName] = useState(initialDraft?.name ?? "");
  const [category, setCategory] = useState<CategoryId>(initialDraft?.category ?? "pantry");
  const [editing, setEditing] = useState(() => !(initialDraft?.name ?? "").trim());
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [packSize, setPackSize] = useState(initialDraft?.fields.packageSize?.value);
  const [conflictResolved, setConflictResolved] = useState(!initialDraft?.packConflict);
  const [choseIdentity, setChoseIdentity] = useState(false);
  /** Set in the same tap, so a quick second tap (even on the sheet as it slides away) does nothing. */
  const settled = useRef(false);
  const earlier = usePhotoUrl(photoUrl ? undefined : draft?.photoId);
  const open = items.filter((item) => item.status !== "found");
  const candidates = draft?.match ? open.filter((item) => item.productId === draft.match!.id) : [];
  const identityChoices = draft?.needsSelection && !choseIdentity ? draft.identityCandidates ?? [] : [];
  const drawing = draft && !draft.keepPhoto ? draft.match : null;
  const assessment = draft?.pack.alternative;
  const keyed = draft ? { name: draft.name, brand: draft.pack.brand, alternative: assessment } : null;
  const missionDefault = Boolean(keyed && missionOn(keyed, declined));
  const missionState = missionDefault ? "on" : keyed && assessment?.evidence === "label" && declined.includes(declineKey(keyed)) ? "declined" : "off";
  const lookStore = Boolean(draft?.ean);
  useEffect(() => {
    if (lookStore) storeImages.request(draft?.ean);
  }, [lookStore, draft?.ean]);
  const store = useStoreImage(lookStore ? draft?.ean : undefined);
  const usable = useBroken();
  const hinted = draft?.from.barcode?.storeImage?.imageUrl;
  const picture = draft?.omitCapturePhoto
    ? usable(draft.imageUrl) ?? earlier ?? usable(store?.imageUrl) ?? usable(hinted)
    : photoUrl ?? earlier ?? usable(store?.imageUrl) ?? usable(hinted) ?? usable(draft?.imageUrl);
  const storeShown = Boolean((store && picture === store.imageUrl) || (hinted && picture === hinted));
  const nutriScore = draft?.from.barcode?.product.nutriScore ?? draft?.pack.nutrition?.nutriscore?.toUpperCase();
  const heading = productHeading({
    name: name.trim() || draft?.name || "",
    brand: draft?.fields.brand?.value ?? draft?.pack.brand ?? draft?.from.barcode?.product.brand,
    packageSize: packSize ?? draft?.fields.packageSize?.value ?? draft?.pack.packageSize ?? draft?.from.barcode?.product.quantity,
    variant: draft?.fields.variant?.value ?? draft?.pack.recognition?.variant,
  });
  const displayTitle = heading.title || (draft ? "Onbekend product" : "Jouw foto");
  const metaLine = heading.subtitle;

  function chooseIdentity(candidateId: string) {
    if (!draft) return;
    const next = selectIdentityCandidate(draft, candidateId);
    setDraft(next);
    setName(next.name);
    setCategory(next.category);
    setPackSize(next.fields.packageSize?.value);
    setChoseIdentity(true);
    setEditing(!next.name.trim());
    trackEvent({
      name: "recognition_chooser",
      data: { action: "selected", candidate_count: Math.min(draft.identityCandidates?.length ?? 0, 5) },
    });
  }

  function choosePack(quantity: string) {
    setPackSize(quantity);
    setConflictResolved(true);
    if (draft?.ean) void confirmPackSize(draft.ean, quantity);
  }

  /** The new photo is stored when asked for; without one, the parent's earlier photo stays with the product. */
  async function commit(run: (photoId?: string) => string, withPhoto: boolean, after: "scan" | "done" = "scan") {
    if (settled.current) return;
    settled.current = true;
    setSaving(true);
    try {
      const photoId = withPhoto && photo ? await savePhoto(photo) : photo ? undefined : draft?.photoId;
      onDone(run(photoId), after);
    } catch {
      settled.current = false;
      setSaving(false);
    }
  }

  /** withInfo: the parent confirmed this item is the recognised product, so its details may be stored too. */
  function attachTo(item: AdventureItem, withInfo: boolean) {
    const saveCapture = Boolean(photo) && !draft?.omitCapturePhoto;
    void commit((photoId) => {
      if (withInfo && draft) dispatch({ type: "apply-recognition", itemId: item.id, photoId, pack: draft.pack });
      else if (photoId) dispatch({ type: "set-photo", itemId: item.id, photoId });
      return saveCapture ? `Jouw foto staat bij ${item.name}` : `${item.name} is bijgewerkt`;
    }, saveCapture);
  }

  function addOne(item: AdventureItem) {
    void commit(() => {
      dispatch({ type: "set-quantity", itemId: item.id, quantity: item.quantity + 1 });
      return `Nog ${item.name} erbij`;
    }, false);
  }

  function addNew(after: "scan" | "done" = "scan") {
    const finalName = name.trim();
    if (!finalName) return;
    const { item, withPhoto } = newItemFor(draft, finalName, category);
    const pack = item.pack
      ? (() => {
          const { packConflict: _cleared, ...rest } = item.pack;
          if (!packSize || !conflictResolved) return item.pack;
          return { ...rest, packageSize: packSize, fieldSources: { ...item.pack.fieldSources, packageSize: "parent" as const } };
        })()
      : item.pack;
    void commit(
      (photoId) => {
        dispatch({ type: "add-recognized", ...item, pack, photoId });
        return `${finalName} staat op je lijst`;
      },
      withPhoto,
      after,
    );
  }

  const art = drawing ? (
    <ProductArt id={drawing.id} className="scan-card-art" />
  ) : picture ? (
    <LoadedProductPhoto
      src={picture}
      className="scan-card-art"
      fallback={<ProductArt id={draft?.icon ?? categoryIcon(category)} />}
    />
  ) : (
    <ProductArt id={draft?.icon ?? categoryIcon(category)} className="scan-card-art" />
  );

  const card = (
    <div className="scan-card photo-card" data-testid="photo-card">
      {art}
      <div className="scan-card-text">
        <strong>{draft ? draft.name || "Onbekend product" : "Jouw foto"}</strong>
        {metaLine && <span>{metaLine}</span>}
        {packSize && !metaLine?.includes(packSize) && <span>{packSize}</span>}
        {drawing ? (
          <small data-testid="photo-drawing">Karrie gebruikt de tekening van {drawing.name.toLowerCase()}</small>
        ) : (
          draft?.from.photo?.genericName && <small>{draft.from.photo.genericName}</small>
        )}
      </div>
    </div>
  );

  const notes = draft && (
    <>
      {!draft.recognized && draft.from.photo && <p className="sheet-note">Karrie ziet niet goed welk product dit is. Maak een nieuwe foto van één product, of vul het zelf in.</p>}
      {draft.recognized && draft.unsure && !draft.packConflict && <p className="sheet-note">Karrie weet het niet helemaal zeker. Kijk even of het klopt.</p>}
      {draft.packConflict && !conflictResolved && (
        <PackConflict choices={draft.packConflict.choices} raw={draft.packConflict.raw} onConfirm={choosePack} />
      )}
      <MissionNote assessment={assessment} state={missionState} />
    </>
  );

  const footer = (
    <p className="scan-attribution" data-testid="photo-attribution">
      {sourcesLine(draft, Boolean(photoUrl))}
      {storeShown && store && <> {storeCredit(store)}</>}
    </p>
  );
  if (identityChoices.length > 1) {
    return (
      <>
        <h2>Welke bedoel je?</h2>
        <p className="sheet-note">Tik op het product dat je wilt toevoegen.</p>
        <ul className="scan-pick" data-testid="identity-pick">
          {identityChoices.map((choice) => {
            const choiceHeading = candidateHeading({
              productName: choice.productName,
              genericName: choice.genericName,
              brand: choice.brand,
              variant: choice.variant,
              packageSize: choice.packageSize,
            });
            const label = [choiceHeading.title, choiceHeading.subtitle].filter(Boolean).join(" · ");
            const thumb = usable(choice.imageUrl);
            return (
              <li key={choice.observedCandidateId}>
                <button type="button" disabled={saving} onClick={() => chooseIdentity(choice.observedCandidateId)} aria-label={label}>
                  {thumb ? (
                    <LoadedProductPhoto src={thumb} fallback={<ProductArt id={draft?.icon ?? categoryIcon(category)} />} />
                  ) : (
                    <ProductArt id={draft?.icon ?? categoryIcon(category)} />
                  )}
                  <span>
                    <strong>{choiceHeading.title}</strong>
                    {choiceHeading.subtitle && <small>{choiceHeading.subtitle}</small>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="scan-pick-actions">
          <PressButton variant="quiet" wide data-testid="identity-back" onClick={onRetake}>
            Terug
          </PressButton>
        </div>
      </>
    );
  }

  if (picking && photo) {
    return (
      <>
        <h2>Welke afbeelding wil je vervangen?</h2>
        {card}
        <ul className="scan-pick">
          {open.map((item) => (
            <li key={item.id}>
              <button type="button" disabled={saving} onClick={() => attachTo(item, false)}>
                <ItemArt item={item} />
                <span>{item.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <PressButton variant="quiet" wide onClick={() => setPicking(false)}>
          Terug
        </PressButton>
      </>
    );
  }

  if (draft && candidates.length > 0 && draft.recognized && draft.confident) {
    const single = candidates.length === 1 ? candidates[0] : null;
    if (!draft.keepPhoto && single) {
      return (
        <>
          <h2>{single.name} staat al op je lijst</h2>
          {card}
          {notes}
          <PressButton variant="primary" wide data-testid="photo-add-one" disabled={saving} onClick={() => addOne(single)}>
            Nog één erbij
          </PressButton>
          <div className="sheet-actions scan-actions">
            <PressButton variant="quiet" onClick={onCancel}>
              Klaar
            </PressButton>
            <PressButton variant="secondary" data-testid="photo-add-separate" disabled={saving || !name.trim()} onClick={() => addNew()}>
              Als apart product
            </PressButton>
          </div>
          {footer}
        </>
      );
    }
    const question = single ? (photo ? `Wil je deze foto gebruiken voor ${single.name}?` : `Is dit de ${single.name.toLowerCase()} van je lijst?`) : `Bij welk product hoort ${photo ? "deze foto" : "dit"}?`;
    return (
      <>
        <h2>{question}</h2>
        {card}
        {notes}
        {single ? (
          <PressButton variant="primary" wide data-testid="photo-use-existing" disabled={saving} onClick={() => attachTo(single, true)}>
            {photo ? `Gebruik foto voor ${single.name}` : `Ja, werk ${single.name} bij`}
          </PressButton>
        ) : (
          <ul className="scan-pick">
            {candidates.map((item) => (
              <li key={item.id}>
                <button type="button" disabled={saving} onClick={() => attachTo(item, true)}>
                  <ItemArt item={item} />
                  <span>{item.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="sheet-actions scan-actions">
          <PressButton variant="quiet" onClick={onCancel}>
            Annuleren
          </PressButton>
          <PressButton variant="secondary" data-testid="photo-add-separate" disabled={saving || !name.trim()} onClick={() => addNew()}>
            Als apart product
          </PressButton>
        </div>
        {footer}
      </>
    );
  }

  const actions = (
    <div className="scan-confirm-actions">
      <PressButton variant="primary" wide data-testid="photo-add" disabled={saving || !name.trim()} onClick={() => addNew("scan")}>
        Toevoegen en verder scannen
      </PressButton>
      <PressButton variant="quiet" wide data-testid="photo-add-done" disabled={saving || !name.trim()} onClick={() => addNew("done")}>
        Toevoegen en klaar
      </PressButton>
    </div>
  );

  if (editing) {
    return (
      <div className="scan-confirm is-editing" data-testid="photo-card">
        <header className="scan-confirm-edit-head">
          <div className="scan-confirm-art-wrap is-compact">
            {art}
            <NutriBadge grade={nutriScore} compact />
          </div>
          <div className="scan-confirm-edit-copy">
            <h2 className="scan-confirm-title">{displayTitle}</h2>
            {metaLine && <p className="scan-confirm-meta">{metaLine}</p>}
          </div>
          {name.trim() ? (
            <button
              type="button"
              className="scan-confirm-gereed"
              data-testid="photo-edit-done"
              onClick={() => setEditing(false)}
            >
              Gereed
            </button>
          ) : (
            <span />
          )}
        </header>
        {notes}
        <div className="scan-confirm-fields">
          <label className="scan-field">
            <span>Naam</span>
            <input
              data-testid="photo-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Bijvoorbeeld: pindakaas"
              autoComplete="off"
              maxLength={40}
              autoFocus={!name.trim()}
            />
          </label>
          <label className="scan-field">
            <span>Afdeling</span>
            <span className="scan-select">
              <select
                data-testid="photo-category"
                value={category}
                onChange={(event) => {
                  const next = event.target.value;
                  if (isCategoryId(next)) setCategory(next);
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
        </div>
        {actions}
        {footer}
      </div>
    );
  }

  return (
    <div className="scan-confirm" data-testid="photo-card">
      <header className="scan-confirm-hero">
        <div className="scan-confirm-art-wrap">
          {art}
          <NutriBadge grade={nutriScore} />
          <button
            type="button"
            className="scan-confirm-edit"
            data-testid="photo-edit-open"
            aria-label="Aanpassen"
            onClick={() => setEditing(true)}
          >
            <PencilIcon />
          </button>
        </div>
        <h2 className="scan-confirm-title">{displayTitle}</h2>
        {metaLine && <p className="scan-confirm-meta">{metaLine}</p>}
        <span className="pp-pill pp-pill-category" data-testid="photo-category-pill">
          {categoryLabel(category)}
        </span>
        {drawing ? (
          <small className="scan-confirm-note" data-testid="photo-drawing">
            Karrie gebruikt de tekening van {drawing.name.toLowerCase()}
          </small>
        ) : (
          draft?.from.photo?.genericName && <small className="scan-confirm-note">{draft.from.photo.genericName}</small>
        )}
      </header>
      {notes}
      {actions}
      {footer}
    </div>
  );
}
