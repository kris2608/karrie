import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { StickerBadge } from "../../components/StickerBadge";
import { PressButton } from "../../components/ui/PressButton";
import { isStickerId, knownStickers, STICKERS, stickerLabel, type StickerId } from "../../domain/stickers";
import { playStickerSound, stopStickerSound, unlockAudio } from "../../feedback/sound";

/** All 24 vriendjes: earned ones open a spotlight, locked ones stay a mystery. */
export function StickerBook({ stickers, onClose }: { stickers: string[]; onClose: () => void }) {
  const earned = new Set(knownStickers(stickers));
  const [spotlight, setSpotlight] = useState<StickerId | null>(null);
  const [playKey, setPlayKey] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => () => {
    stopStickerSound();
  }, []);

  useEffect(() => {
    if (!spotlight) return;
    closeRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeSpotlight();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [spotlight]);

  function play(id: StickerId) {
    unlockAudio();
    setPlayKey((current) => current + 1);
    playStickerSound(id);
  }

  function openSpotlight(id: string) {
    if (!isStickerId(id) || !earned.has(id)) return;
    setSpotlight(id);
    play(id);
  }

  function replaySpotlight() {
    if (!spotlight) return;
    play(spotlight);
  }

  function closeSpotlight() {
    stopStickerSound();
    setSpotlight(null);
  }

  return (
    <>
      <h2>Vriendjes</h2>
      <ul className="sticker-book" data-testid="sticker-book">
        {STICKERS.map((sticker) => {
          const unlocked = earned.has(sticker.id);
          return (
            <li key={sticker.id} className={unlocked ? "is-earned" : "is-locked"}>
              {unlocked ? (
                <button
                  type="button"
                  className="sticker-play"
                  data-testid={`sticker-${sticker.id}`}
                  aria-label={`Bekijk ${sticker.label}`}
                  onClick={() => openSpotlight(sticker.id)}
                >
                  <span className="sticker-slot sticker-big">
                    <StickerBadge id={sticker.id} />
                  </span>
                </button>
              ) : (
                <span
                  className="sticker-slot sticker-big sticker-locked"
                  data-testid={`sticker-locked-${sticker.id}`}
                  role="img"
                  aria-label="Nog niet verzameld"
                />
              )}
              {unlocked ? <span>{stickerLabel(sticker.id)}</span> : <span className="sticker-locked-name" aria-hidden="true" />}
            </li>
          );
        })}
      </ul>
      <PressButton variant="secondary" wide onClick={onClose}>
        Klaar
      </PressButton>
      {spotlight &&
        createPortal(
          <div
            className="vriendje-spotlight"
            data-testid="vriendje-spotlight"
            onClick={closeSpotlight}
          >
            <div
              className="vriendje-spotlight-card"
              role="dialog"
              aria-modal="true"
              aria-label={stickerLabel(spotlight)}
              onClick={(event) => event.stopPropagation()}
            >
              <button
                ref={closeRef}
                type="button"
                className="vriendje-spotlight-close"
                aria-label="Sluiten"
                data-testid="vriendje-spotlight-close"
                onClick={closeSpotlight}
              >
                ×
              </button>
              <button
                type="button"
                className="vriendje-spotlight-play"
                data-testid="vriendje-spotlight-play"
                aria-label={`Speel ${stickerLabel(spotlight)} opnieuw`}
                onClick={replaySpotlight}
              >
                <span className="vriendje-spotlight-art">
                  <StickerBadge id={spotlight} animated playKey={playKey} />
                </span>
              </button>
              <p className="vriendje-spotlight-name">{stickerLabel(spotlight)}</p>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
