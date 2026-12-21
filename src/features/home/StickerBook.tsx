import { useEffect, useRef, useState } from "react";
import { StickerBadge } from "../../components/StickerBadge";
import { PressButton } from "../../components/ui/PressButton";
import { isStickerId, knownStickers, STICKERS, stickerLabel } from "../../domain/stickers";
import { playStickerSound, stopStickerSound, unlockAudio } from "../../feedback/sound";

const PLAY_MS = 2200;

/** All 24 stickers: earned ones play, locked ones stay a mystery. */
export function StickerBook({ stickers, onClose }: { stickers: string[]; onClose: () => void }) {
  const earned = new Set(knownStickers(stickers));
  const [playing, setPlaying] = useState<string | null>(null);
  const timer = useRef<number>(0);

  useEffect(() => () => {
    window.clearTimeout(timer.current);
    stopStickerSound();
  }, []);

  function play(id: string) {
    if (!isStickerId(id) || !earned.has(id)) return;
    unlockAudio();
    window.clearTimeout(timer.current);
    setPlaying(id);
    playStickerSound(id);
    timer.current = window.setTimeout(() => {
      setPlaying((current) => (current === id ? null : current));
    }, PLAY_MS);
  }

  return (
    <>
      <h2>Mijn stickers</h2>
      <p className="sheet-note">
        {earned.size} van {STICKERS.length} stickers verzameld
      </p>
      <ul className="sticker-book" data-testid="sticker-book">
        {STICKERS.map((sticker) => {
          const unlocked = earned.has(sticker.id);
          const active = playing === sticker.id;
          return (
            <li key={sticker.id} className={unlocked ? "is-earned" : "is-locked"}>
              {unlocked ? (
                <button
                  type="button"
                  className="sticker-play"
                  data-testid={`sticker-${sticker.id}`}
                  aria-label={`Speel ${sticker.label}`}
                  onClick={() => play(sticker.id)}
                >
                  <span className="sticker-slot sticker-big">
                    <StickerBadge id={sticker.id} animated={active} />
                  </span>
                </button>
              ) : (
                <span className="sticker-slot sticker-big sticker-locked" data-testid={`sticker-locked-${sticker.id}`} aria-hidden="true">
                  ?
                </span>
              )}
              <span>{unlocked ? stickerLabel(sticker.id) : "???"}</span>
            </li>
          );
        })}
      </ul>
      <PressButton variant="secondary" wide onClick={onClose}>
        Klaar
      </PressButton>
    </>
  );
}
