import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ItemArt } from "../../components/ItemArt";
import { Sheet } from "../../components/ui/Sheet";
import { Toast, useNotice } from "../../components/ui/Toast";
import type { Adventure, SavedList } from "../../domain/types";
import { listDateLabel } from "../../domain/listDate";
import { useAdventure } from "../../state/AdventureContext";
import { listName } from "../../state/reducer";
import { ForgetListSheet } from "../home/ForgetListSheet";
import { PressButton } from "../../components/ui/PressButton";

export type ListsSheetProps = {
  open: boolean;
  onClose: () => void;
  /** After selecting or creating a list; default navigates to /controleren. */
  onOpened?: () => void;
};

function ListsRow({
  list,
  active,
  selected,
  onSelect,
  onOpen,
  onForget,
}: {
  list: SavedList;
  active: boolean;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
  onForget: () => void;
}) {
  const label = listName(list) ?? list.name;
  const count = `${list.items.length} ${list.items.length === 1 ? "product" : "producten"}`;
  const date = listDateLabel(list.updatedAt);
  const detail = [count, date].filter(Boolean).join(" · ");
  return (
    <li className="lists-row" data-active={active ? "true" : undefined} data-selected={selected ? "true" : undefined}>
      <motion.button
        type="button"
        className="lists-row-main"
        aria-expanded={selected}
        aria-current={active ? "true" : undefined}
        aria-label={`${label}, ${detail}${active ? ", huidig lijstje" : ""}`}
        data-testid="lists-row"
        whileTap={{ scale: 0.985 }}
        onClick={onSelect}
      >
        <span className="lists-row-head">
          <strong>{label}</strong>
          {active && <span className="lists-pill">huidig</span>}
        </span>
        <span className="lists-row-body">
          <span className="lists-row-art">
            {list.items.slice(0, 3).map((item, index) => (
              <ItemArt key={`${item.productId}-${index}`} item={item} />
            ))}
          </span>
          <small>{detail}</small>
        </span>
      </motion.button>
      <AnimatePresence initial={false}>
        {selected && (
          <>
            <motion.button
              key="forget"
              type="button"
              className="lists-row-action lists-row-forget"
              data-testid="lists-forget"
              aria-label={`Wis ${label}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onForget}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
              </svg>
            </motion.button>
            <motion.div
              key="actions"
              className="lists-row-actions"
              data-testid="lists-actions"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              <div className="lists-row-actions-inner">
                <PressButton variant="primary" size="s" className="lists-row-open" data-testid="lists-open" aria-label={`Open ${label}`} onClick={onOpen}>
                  Open
                </PressButton>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </li>
  );
}

function sortedLists(saved: SavedList[], adventure: Adventure | null): SavedList[] {
  const activeId = adventure?.id;
  return [...saved].sort((a, b) => {
    if (a.id === activeId) return -1;
    if (b.id === activeId) return 1;
    return b.updatedAt - a.updatedAt;
  });
}

/** All saved shopping lists: tap a list to reveal Open and delete — the other rows stay quiet. */
export function ListsSheet({ open, onClose, onOpened }: ListsSheetProps) {
  const { adventure, saved, dispatch } = useAdventure();
  const navigate = useNavigate();
  const undo = useNotice();
  const [forgetting, setForgetting] = useState<SavedList | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(adventure?.id ?? null);
  const lists = sortedLists(saved, adventure);
  const activeId = adventure?.id ?? null;

  // Every time the sheet opens, the current list is the one that shows its buttons.
  useEffect(() => {
    if (open) setSelectedId(activeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function afterOpen() {
    onClose();
    if (onOpened) onOpened();
    else navigate("/controleren");
  }

  function openList(list: SavedList) {
    dispatch({ type: "open-saved", id: list.id });
    afterOpen();
  }

  function forgetList(list: SavedList) {
    setForgetting(null);
    const index = saved.findIndex((entry) => entry.id === list.id);
    dispatch({ type: "forget-saved", id: list.id });
    undo.show("Lijstje gewist", { label: "Ongedaan maken", run: () => dispatch({ type: "restore-saved", list, index }) });
  }

  return (
    <>
      <Sheet open={open} onClose={onClose} label="Lijstjes">
        <div className="lists-sheet" data-testid="lists-sheet">
          <h2>Lijstjes</h2>
          <div className="lists-panel" data-testid="lists-panel">
            {lists.length === 0 ? (
              <p className="lists-empty">Nog geen bewaarde lijstjes.</p>
            ) : (
              <ul className="lists-sheet-list" aria-label="Bewaarde lijstjes">
                {lists.map((list) => (
                  <ListsRow
                    key={list.id}
                    list={list}
                    active={activeId === list.id}
                    selected={selectedId === list.id}
                    onSelect={() => setSelectedId((current) => (current === list.id ? null : list.id))}
                    onOpen={() => openList(list)}
                    onForget={() => setForgetting(list)}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      </Sheet>
      <ForgetListSheet list={forgetting} onCancel={() => setForgetting(null)} onConfirm={forgetList} />
      <Toast notice={undo.notice} onDismiss={undo.dismiss} />
    </>
  );
}
