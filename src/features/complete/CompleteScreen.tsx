import { animate, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Karrie } from "../../components/mascot/Karrie";
import { celebrate } from "../../components/rewards/confetti";
import { PressButton } from "../../components/ui/PressButton";
import { StarIcon } from "../../components/ui/StarIcon";
import { feedbackUrl, wantsFeedbackInvite } from "../../domain/feedback";
import { foundCount } from "../../domain/shopQueue";
import { starTotal } from "../../domain/scoring";
import { resolveStickerId, stickerLabel } from "../../domain/stickers";
import { ScratchCard } from "./ScratchCard";
import { buzz } from "../../feedback/haptics";
import { playFanfare } from "../../feedback/sound";
import { softSpring } from "../../motion/variants";
import { trackEvent } from "../../services/analytics";
import { ensureAdventureCompleted } from "../../services/analyticsMilestones";
import { useAdventure } from "../../state/AdventureContext";

const STAR_AT = 0.2;
/** Brief joyful beat before the scratch card takes the stage. */
export const CELEBRATION_MS = 1900;
/** After the vriendje has appeared, so the child's celebration is never interrupted. */
const FEEDBACK_AT = 1.7;

export function CompleteScreen() {
  const { adventure, completedAdventures, feedbackAsked, stickers, dispatch } = useAdventure();
  const navigate = useNavigate();
  const reduced = useReducedMotion() ?? false;
  const stars = adventure ? starTotal(adventure.items) : 0;
  const bonus = adventure ? stars - foundCount(adventure.items) : 0;
  const [shown, setShown] = useState(reduced ? stars : 0);
  const [inviteReady, setInviteReady] = useState(false);
  const [stickerRevealed, setStickerRevealed] = useState(false);
  const [scratchReady, setScratchReady] = useState(reduced);
  const fired = useRef(false);
  const invite = wantsFeedbackInvite(completedAdventures, feedbackAsked);

  useEffect(() => {
    if (!adventure || adventure.phase !== "done" || fired.current) return;
    fired.current = true;
    celebrate();
    playFanfare();
    buzz([20, 60, 30]);
  }, [adventure]);

  /** Catch-up adventure_started + adventure_completed when Umami missed the reducer transition. */
  useEffect(() => {
    if (!adventure || adventure.phase !== "done") return;
    const target = adventure;
    if (ensureAdventureCompleted(target)) return;
    const tick = window.setInterval(() => {
      if (ensureAdventureCompleted(target)) window.clearInterval(tick);
    }, 500);
    const stop = window.setTimeout(() => window.clearInterval(tick), 16_000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(stop);
    };
  }, [adventure?.id, adventure?.phase, adventure?.items.length]);

  useEffect(() => {
    if (reduced) {
      setShown(stars);
      return;
    }
    const controls = animate(0, stars, {
      delay: STAR_AT,
      duration: Math.min(1.2, 0.25 + stars * 0.12),
      ease: "easeOut",
      onUpdate: (value) => setShown(Math.round(value)),
    });
    return () => controls.stop();
  }, [reduced, stars]);

  useEffect(() => {
    if (reduced) {
      setScratchReady(true);
      return;
    }
    if (scratchReady) return;
    const timer = window.setTimeout(() => setScratchReady(true), CELEBRATION_MS);
    return () => window.clearTimeout(timer);
  }, [reduced, scratchReady]);

  useEffect(() => {
    if (!invite || !scratchReady || !stickerRevealed) {
      setInviteReady(false);
      return;
    }
    if (reduced) {
      setInviteReady(true);
      return;
    }
    const timer = window.setTimeout(() => setInviteReady(true), FEEDBACK_AT * 1000);
    return () => window.clearTimeout(timer);
  }, [invite, reduced, scratchReady, stickerRevealed]);

  if (!adventure || adventure.phase !== "done") return <Navigate to="/" replace />;

  const sticker = resolveStickerId(adventure.stickerId, stickers);

  function askFeedback() {
    dispatch({ type: "feedback-asked" });
  }

  function showScratch() {
    setScratchReady(true);
  }

  const starsLine = (
    <p className="stars-line" aria-label={`${stars} ${stars === 1 ? "ster" : "sterren"}`}>
      <StarIcon />
      <strong>{shown}</strong> {stars === 1 ? "ster" : "sterren"}
    </p>
  );

  return (
    <main className={`screen complete${scratchReady ? " is-scratch" : " is-celebrate"}`}>
      <div className="complete-sky" aria-hidden="true" />

      {!scratchReady ? (
        <section
          className="complete-celebrate"
          data-testid="complete-celebrate"
          onClick={showScratch}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              showScratch();
            }
          }}
        >
          <Karrie mood="complete" enter="pop" className="complete-celebrate-mascot" />
          <motion.h1 initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...softSpring, delay: 0.12 }}>
            Gelukt!
          </motion.h1>
          {starsLine}
          {bonus > 0 && <p className="bonus-line">Waarvan {bonus} extra sterren van bonusmissies!</p>}
          <button type="button" className="complete-continue" data-testid="complete-continue" onClick={showScratch}>
            Tik om verder te gaan
          </button>
        </section>
      ) : (
        <motion.div
          className="complete-scratch"
          data-testid="complete-scratch"
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.28, ease: "easeOut" }}
        >
          <section className="complete-hero" data-testid="complete-hero">
            <Karrie mood="complete" enter="none" className="complete-mascot" />
            <h1>Gelukt!</h1>
            {starsLine}
            {bonus > 0 && <p className="bonus-line">Waarvan {bonus} extra sterren van bonusmissies!</p>}
          </section>

          <div className="sticker-prize" data-testid="sticker-prize">
            <ScratchCard stickerId={sticker} onRevealed={() => setStickerRevealed(true)} />
            <p>{stickerRevealed ? <strong>{stickerLabel(sticker)}</strong> : <>Kras en kijk wie er is!</>}</p>
          </div>

          {invite && inviteReady && (
            <motion.aside
              className="feedback-invite"
              data-testid="feedback-invite"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: "easeOut" }}
            >
              <strong>Wat vonden jullie van Karrie? 💛</strong>
              <p>Met jouw feedback maken we boodschappen doen nóg leuker!</p>
              <div className="feedback-invite-actions">
                <a
                  className="pbtn pbtn-secondary pbtn-m pbtn-wide"
                  href={feedbackUrl("completed")}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="feedback-open"
                  onClick={() => {
                    trackEvent({ name: "feedback_opened", data: { source: "completed" } });
                    askFeedback();
                  }}
                >
                  Geef feedback
                </a>
                <PressButton variant="quiet" wide data-testid="feedback-later" onClick={askFeedback}>
                  Niet nu
                </PressButton>
              </div>
            </motion.aside>
          )}

          <div className="complete-actions">
            <PressButton variant="primary" size="l" wide data-testid="complete-home" onClick={() => navigate("/")}>
              Naar het begin
            </PressButton>
          </div>
        </motion.div>
      )}
    </main>
  );
}
