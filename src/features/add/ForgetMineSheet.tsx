import { useRef, type ReactNode } from "react";
import { PressButton } from "../../components/ui/PressButton";
import { Sheet } from "../../components/ui/Sheet";
import { CATEGORY_TINT } from "../../domain/categoryTint";
import type { SavedItem } from "../../domain/types";

export type ForgetMineSheetProps = {
  /** The remembered product the parent long-pressed; null keeps the sheet closed. */
  item: SavedItem | null;
  /** A small picture of the product; left out when there is none. */
  art?: ReactNode;
  onCancel: () => void;
  onConfirm: (item: SavedItem) => void;
};

/**
 * Asks before a typed or scanned product leaves the "Mijn producten" shelf on /toevoegen. The parent never sees that
 * shelf name here: the title is the product, the note says it is easy to get back. Cancelling is the Annuleren button,
 * Escape or a tap beside the card, so the sheet has no extra close cross.
 */
export function ForgetMineSheet({ item, art, onCancel, onConfirm }: ForgetMineSheetProps) {
  const last = useRef<SavedItem | null>(null);
  if (item) last.current = item;
  const shown = item ?? last.current;
  const name = shown?.name ?? "";

  return (
    <Sheet open={Boolean(item)} onClose={onCancel} label={`${name} verwijderen`} hideClose>
      <div className="forget-mine" data-testid="forget-mine-sheet">
        <div className="forget-mine-head">
          {art && (
            <div className="forget-mine-art" style={shown ? { ["--fm-tint" as string]: CATEGORY_TINT[shown.category] } : undefined} aria-hidden="true">
              {art}
            </div>
          )}
          <div className="forget-mine-text">
            <h2 className="no-select" data-testid="forget-mine-title">
              {name} verwijderen?
            </h2>
            <p className="sheet-note no-select">Je kunt het later altijd opnieuw toevoegen.</p>
          </div>
        </div>
        <div className="sheet-actions">
          <PressButton variant="quiet" data-testid="forget-mine-cancel" onClick={onCancel}>
            Annuleren
          </PressButton>
          <PressButton variant="destructive" data-testid="confirm-forget-mine" onClick={() => item && onConfirm(item)}>
            Verwijderen
          </PressButton>
        </div>
      </div>
    </Sheet>
  );
}
