import { AnimatePresence, motion, useDragControls } from "motion/react";
import { useEffect, useRef, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { sheetUp } from "../../motion/variants";

const DISMISS_OFFSET = 110;
const DISMISS_VELOCITY = 650;

type SheetProps = {
  open: boolean;
  onClose: () => void;
  label: string;
  /** Leave out the top-right close cross when the sheet already ends in a clear cancel button. Escape, a tap beside the card and a drag down still close it. */
  hideClose?: boolean;
  children: ReactNode;
};

/** Keep focused fields above the iOS keyboard inside a scrollable sheet body. */
function keepFieldVisible(event: FocusEvent<HTMLDivElement>) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (!target.matches("input, textarea, select")) return;
  window.setTimeout(() => {
    target.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
  }, 50);
}

export function Sheet({ open, onClose, label, hideClose, children }: SheetProps) {
  const dragControls = useDragControls();
  /** A long-press can open this sheet under a finger that is still down; lifting then must not count as a tap beside the card. */
  const backdropPress = useRef(false);

  useEffect(() => {
    if (open) backdropPress.current = false;
  }, [open]);

  function startDismissDrag(event: PointerEvent) {
    dragControls.start(event);
  }

  function startBodyDrag(event: PointerEvent<HTMLDivElement>) {
    const body = event.currentTarget;
    if (body.scrollHeight > body.clientHeight + 1) return;
    const target = event.target as Element;
    if (target.closest("button, a, input, textarea, select, label, [role='button']")) return;
    startDismissDrag(event);
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="sheet"
          role="dialog"
          aria-modal="true"
          aria-label={label}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onPointerDown={(event) => {
            backdropPress.current = event.target === event.currentTarget;
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget && backdropPress.current) onClose();
            backdropPress.current = false;
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") onClose();
          }}
        >
          <motion.div
            className="sheet-card"
            variants={sheetUp}
            initial="hidden"
            animate="shown"
            exit="gone"
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.72 }}
            dragMomentum={false}
            onDragEnd={(_, info) => {
              if (info.offset.y > DISMISS_OFFSET || info.velocity.y > DISMISS_VELOCITY) onClose();
            }}
          >
            <div className="sheet-handle" onPointerDown={startDismissDrag}>
              <span className="sheet-grip" aria-hidden="true" />
              {!hideClose && (
                <button
                  type="button"
                  className="sheet-close"
                  aria-label="Sluiten"
                  data-testid="sheet-close"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={onClose}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                  </svg>
                </button>
              )}
            </div>
            <div className="sheet-body" onPointerDown={startBodyDrag} onFocusCapture={keepFieldVisible}>
              {children}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
