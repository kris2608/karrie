import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { categoryLabel } from "../../domain/categories";
import { productHeading } from "../../domain/productHeading";
import type { AdventureItem } from "../../domain/types";
import { ItemArt } from "../../components/ItemArt";
import { TopBar } from "../../components/TopBar";
import { PressButton } from "../../components/ui/PressButton";
import { StarIcon } from "../../components/ui/StarIcon";
import { Toast, useNotice } from "../../components/ui/Toast";
import { useLongPress } from "../../components/ui/useLongPress";
import { missionOn } from "../../domain/discovery";
import { discoveredCount } from "../../domain/homeAdventure";
import { spring } from "../../motion/variants";
import { useAdventure } from "../../state/AdventureContext";
import { listName } from "../../state/reducer";
import { summaryText } from "../../domain/offers";
import { analyticsRetailer } from "../../domain/retailers";
import { trackEvent } from "../../services/analytics";
import { ensureListReviewed } from "../../services/analyticsMilestones";
import { offerQueries, offers, useOfferViews, type OfferView } from "../../storage/offers";
import { OfferSheet, type OpenOffer } from "../offers/OfferSheet";
import { Attribution, OfferTag, offerLabel, TagIcon } from "../offers/OfferTag";
import { RetailerPicker } from "../offers/RetailerPicker";
import { unlockAudio } from "../../feedback/sound";
import { voiceController } from "../../services/voice/controller";
import { markAppUsed } from "../install/installPrompt";
import { PhotoFlow, type PhotoFlowHandle } from "../photo/PhotoFlow";
import { ShareIcon } from "../../components/ui/ShareIcon";
import { roundWarmupPhrases } from "../shop/useShopVoice";
import { ShareListSheet } from "../share/ShareListSheet";
import { VoiceOptInSheet } from "../shop/VoiceOptInSheet";
import { ItemSheet } from "./ItemSheet";
import { SaveListSheet } from "./SaveListSheet";
import { useHealthierPreflight } from "./useHealthierPreflight";

const NO_ITEMS: AdventureItem[] = [];

export function ReviewScreen() {
  const { adventure, saved, stickers = [], completedAdventures = [], settings, dispatch } = useAdventure();
  const navigate = useNavigate();
  const location = useLocation();
  const [editId, setEditId] = useState<string | null>(() => (location.state as { editItem?: string } | null)?.editItem ?? null);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [voiceAsk, setVoiceAsk] = useState(false);
  const [offerOpen, setOfferOpen] = useState<OpenOffer | null>(null);
  const photo = useRef<PhotoFlowHandle>(null);
  const { notice, show, dismiss } = useNotice();
  const items = adventure?.items ?? NO_ITEMS;
  const retailer = adventure?.phase === "draft" ? adventure.retailer : undefined;
  const { views, deals } = useOfferViews(items, retailer);
  const editingFavorite = Boolean(adventure && saved.some((list) => list.id === adventure.id && list.favorite));
  useHealthierPreflight(adventure, settings.smartDiscovery, dispatch);

  useEffect(() => {
    markAppUsed();
  }, []);

  useEffect(() => {
    if (!adventure || adventure.items.length === 0) return;
    ensureListReviewed(adventure.id);
  }, [adventure]);

  useEffect(() => {
    if ((location.state as { editItem?: string } | null)?.editItem) navigate(".", { replace: true, state: null });
  }, [location.state, navigate]);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointer(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const openedWith = useRef(false);
  useEffect(() => {
    if (openedWith.current || !retailer) return;
    openedWith.current = true;
    offers.sync(offerQueries(items, retailer));
  }, [items, retailer]);

  if (!adventure || adventure.phase === "done") return <Missing />;

  function openOffer(item: AdventureItem, view: OfferView) {
    const offer = view.answer.offer;
    if (!offer || !retailer) return;
    setOfferOpen({ itemName: item.name, offer, shown: view.shown });
    trackEvent({ name: "offer_opened", data: { retailer: analyticsRetailer(retailer), match_type: offer.matchType } });
  }

  const groups = adventure.categoryOrder
    .map((category) => ({
      category,
      items: adventure.items.filter((item) => item.category === category && item.status !== "found"),
    }))
    .filter((group) => group.items.length);

  const openCount = adventure.items.filter((item) => item.status !== "found").length;
  const hasOpen = openCount > 0;
  const named = listName(adventure);
  const title = named ?? "Boodschappenlijst";
  const countLabel = `${openCount} ${openCount === 1 ? "product" : "producten"}`;
  const editing = adventure.items.find((item) => item.id === editId) ?? null;
  const canManage = adventure.phase === "draft" && hasOpen;

  function saveForLater(name: string, store: string) {
    dispatch({ type: "save-favorite", name, store });
    navigate("/", { state: { notice: "Lijstje bewaard" } });
  }

  function updateFavorite() {
    dispatch({ type: "save-favorite" });
    navigate("/", { state: { notice: "Lijstje bijgewerkt!" } });
  }

  function saveAsNew(name: string, store: string) {
    dispatch({ type: "save-favorite-as-new", name, store });
    navigate("/", { state: { notice: "Lijstje bewaard" } });
  }

  function start() {
    if (!adventure) return;
    trackEvent({ name: "adventure_start_clicked", data: { from: "review" } });
    if (!settings.voiceOptInSeen) {
      setVoiceAsk(true);
      return;
    }
    beginHunt();
  }

  function beginHunt(voiceEnabled = settings.voiceEnabled) {
    if (!adventure) return;
    const fresh = adventure.phase !== "shopping";
    // User gesture unlocks Web Audio / HTMLAudio for voice guidance on iOS.
    unlockAudio();
    if (voiceEnabled) {
      voiceController.setEnabled(true);
      // Warm first product clips during navigation / intro so speech is ready on arrival.
      // Current + next product only — max 1 background generate via scheduler.
      voiceController.prefetch(roundWarmupPhrases(adventure.id, adventure.items));
    }
    if (fresh) dispatch({ type: "start-shopping" });
    navigate("/winkel", fresh && discoveredCount(adventure) > 0 ? { state: { intro: true } } : undefined);
  }

  function remove(item: AdventureItem) {
    if (!adventure) return;
    const index = adventure.items.findIndex((entry) => entry.id === item.id);
    dispatch({ type: "remove-item", itemId: item.id });
    setEditId(null);
    show(`${item.name} verwijderd`, { label: "Ongedaan maken", run: () => dispatch({ type: "insert-item", item, index }) });
  }

  function clearList() {
    if (!adventure) return;
    const removed = adventure.items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => item.status !== "found");
    if (!removed.length) return;
    const savedIndex = saved.findIndex((list) => list.id === adventure.id);
    const forgotten = savedIndex >= 0 ? saved[savedIndex] : null;
    dispatch({ type: "clear-open-items" });
    if (forgotten) dispatch({ type: "forget-saved", id: forgotten.id });
    setEditId(null);
    show(forgotten ? "Lijstje geleegd en gewist" : "Lijstje geleegd", {
      label: "Ongedaan maken",
      run: () => {
        removed.forEach(({ item, index }) => dispatch({ type: "insert-item", item, index }));
        if (forgotten) dispatch({ type: "restore-saved", list: forgotten, index: savedIndex });
      },
    });
  }

  return (
    <main className="screen screen-review">
      <TopBar
        className="topbar-review"
        title={title}
        to="/"
        action={
          <div className="review-header-actions">
            {hasOpen && (
              <button type="button" className="round-button review-header-icon" data-testid="share-list-review" aria-label="Delen" onClick={() => setSharing(true)}>
                <ShareIcon />
              </button>
            )}
            {canManage && (
              <div className="review-overflow" ref={menuRef}>
                <button
                  type="button"
                  className="round-button review-header-icon"
                  data-testid="list-overflow"
                  aria-label="Meer opties"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((open) => !open)}
                >
                  <span aria-hidden="true">···</span>
                </button>
                {menuOpen && (
                  <div className="review-overflow-menu" role="menu" data-testid="list-overflow-menu">
                    <button
                      type="button"
                      role="menuitem"
                      className="review-overflow-item"
                      data-testid="save-later"
                      onClick={() => {
                        setMenuOpen(false);
                        setSaving(true);
                      }}
                    >
                      Bewaar lijstje
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="review-overflow-item is-danger"
                      data-testid="clear-list"
                      onClick={() => {
                        setMenuOpen(false);
                        clearList();
                      }}
                    >
                      Lijstje leegmaken
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        }
      />
      {adventure.phase === "draft" && saved.length === 0 && stickers.length === 0 && completedAdventures.length === 0 && hasOpen && (
        <p className="review-context" data-testid="review-context">
          Klaar om te zoeken? Thuis oefenen mag ook.
        </p>
      )}
      {adventure.store && (
        <p className="list-name" data-testid="list-store">
          {adventure.store}
        </p>
      )}
      <div className="review-quick-add">
        <button type="button" className="review-quick-add-search" data-testid="add-products" onClick={() => navigate("/toevoegen")}>
          + Product toevoegen...
        </button>
        <button
          type="button"
          className="review-quick-add-scan"
          data-testid="scan-products"
          aria-label="Scan product"
          onClick={() => navigate("/toevoegen", { state: { scan: true } })}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4.5 5.5v13" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M8 5.5v13" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            <path d="M11 5.5v13" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M14.4 5.5v13" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            <path d="M17.2 5.5v13" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M20 5.5v13" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      {adventure.phase === "draft" && (
        <section className="offer-bar" aria-label="Aanbiedingen">
          <div className="offer-bar-row">
            <RetailerPicker value={adventure.retailer} onChange={(retailer) => dispatch({ type: "set-retailer", retailer })} />
          </div>
          {adventure.retailer && deals > 0 && (
            <p className="offer-summary" data-testid="offer-summary">
              <TagIcon />
              <span>{summaryText(deals, adventure.retailer)}</span>
            </p>
          )}
          {adventure.retailer && views.size > 0 && <Attribution />}
        </section>
      )}
      {groups.length === 0 && (
        <p className="empty">
          Nog geen producten. <Link to="/toevoegen">Voeg er een paar toe.</Link>
        </p>
      )}
      {groups.map((group) => (
        <motion.section key={group.category} layout="position" transition={spring} className="category-block">
          <header>
            <h2>{categoryLabel(group.category)}</h2>
          </header>
          <ul>
            <AnimatePresence initial={false}>
              {group.items.map((item) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  offer={views.get(item.id)}
                  onEdit={() => setEditId(item.id)}
                  onRemove={() => remove(item)}
                  onOffer={(view) => openOffer(item, view)}
                />
              ))}
            </AnimatePresence>
          </ul>
        </motion.section>
      ))}
      <div className="dock dock-fixed dock-review">
        <p className="review-dock-count" data-testid="review-count">
          {adventure.phase === "shopping" ? `${openCount} nog te zoeken` : countLabel}
        </p>
        <PressButton variant="primary" className="review-dock-start" data-testid="start" disabled={!hasOpen} onClick={start}>
          {adventure.phase === "shopping" ? "Verder speuren →" : "Start speurtocht →"}
        </PressButton>
      </div>

      <ItemSheet
        item={editing}
        offer={editing ? views.get(editing.id) : undefined}
        retailer={retailer}
        onOffer={() => {
          if (!editing) return;
          const view = views.get(editing.id);
          if (view) openOffer(editing, view);
        }}
        onClose={() => setEditId(null)}
        onRestore={() => {
          if (!editing) return;
          dispatch({ type: "restore-generic", itemId: editing.id });
          show(`${editing.name} heeft weer een Karrie-tekening`);
        }}
        onPhoto={() => {
          if (!editing) return;
          photo.current?.open(editing);
          setEditId(null);
        }}
        onRemove={() => editing && remove(editing)}
      />
      <OfferSheet open={offerOpen} onClose={() => setOfferOpen(null)} />
      <SaveListSheet
        open={saving}
        adventure={adventure}
        editingFavorite={editingFavorite}
        onClose={() => setSaving(false)}
        onSave={saveForLater}
        onUpdate={updateFavorite}
        onSaveAsNew={saveAsNew}
      />
      <ShareListSheet open={sharing} source={adventure} onClose={() => setSharing(false)} />
      <VoiceOptInSheet
        open={voiceAsk}
        onAnswer={(enabled) => {
          dispatch({ type: "set-voice", enabled });
          setVoiceAsk(false);
          beginHunt(enabled);
        }}
      />
      <PhotoFlow ref={photo} items={adventure.items} onDone={show} />
      <Toast notice={notice} onDismiss={dismiss} />
    </main>
  );
}

type ItemRowProps = {
  item: AdventureItem;
  offer?: OfferView;
  onEdit: () => void;
  onRemove: () => void;
  onOffer: (view: OfferView) => void;
};

function ItemRow({ item, offer, onEdit, onRemove, onOffer }: ItemRowProps) {
  const { adventure, settings, declined, dispatch } = useAdventure();
  const retailer = adventure?.retailer;
  /** Long-press steps quantity down; only the last unit leaves the list. */
  const { pressing, handlers } = useLongPress(() => {
    if (item.quantity > 1) {
      dispatch({ type: "set-quantity", itemId: item.id, quantity: item.quantity - 1 });
      return;
    }
    onRemove();
  });
  const heading = productHeading({ name: item.name, brand: item.brand, packageSize: item.packageSize });
  const mission = settings.smartDiscovery && missionOn(item, declined);
  const showOffer = Boolean(offer && retailer);
  return (
    <motion.li
      layout="position"
      className={["item-row", pressing ? "is-pressing" : ""].filter(Boolean).join(" ")}
      data-testid="item-row"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, x: -40, transition: { duration: 0.16 } }}
      transition={spring}
      {...handlers}
    >
      <button type="button" className="item-art-button" aria-label={`Bewerk ${heading.title}`} data-testid="edit-item" onClick={onEdit}>
        <ItemArt item={item} />
        {mission && (
          <span className="mission-badge" role="img" aria-label="Bonusmissie" data-testid="mission-badge">
            <StarIcon />
          </span>
        )}
      </button>
      <div className="item-copy">
        <button type="button" className="item-text-button" aria-label={`Bewerk ${heading.title}`} data-testid="edit-item-text" onClick={onEdit}>
          <strong>{heading.title}</strong>
          {heading.subtitle && <small className="item-detail">{heading.subtitle}</small>}
        </button>
        {showOffer && offer && retailer && (
          <button
            type="button"
            className="offer-tag-button item-offer"
            data-no-long-press
            aria-label={`${offer.shown === "maybe" ? "Mogelijk in de aanbieding" : offerLabel(offer.shown, retailer)}: details`}
            title={offer.shown === "maybe" ? "Mogelijk in de aanbieding" : offerLabel(offer.shown, retailer)}
            data-testid="offer-button"
            onClick={() => onOffer(offer)}
          >
            <OfferTag shown={offer.shown} retailer={retailer} />
          </button>
        )}
      </div>
      <div className="item-controls">
        <div className="stepper" data-no-long-press>
          <button type="button" aria-label="Minder" disabled={item.quantity <= 1} onClick={() => dispatch({ type: "set-quantity", itemId: item.id, quantity: item.quantity - 1 })}>
            −
          </button>
          <span>{item.quantity}</span>
          <button type="button" aria-label="Meer" onClick={() => dispatch({ type: "set-quantity", itemId: item.id, quantity: item.quantity + 1 })}>
            +
          </button>
        </div>
        <div className="row-actions" data-no-long-press>
          <button type="button" className="round-button round-s round-danger" aria-label="Verwijder" onClick={onRemove}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 7l10 10M17 7L7 17" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>
    </motion.li>
  );
}

function Missing() {
  return (
    <main className="screen">
      <TopBar title="Lijstje" />
      <p className="empty">Er is nog geen lijstje.</p>
    </main>
  );
}
