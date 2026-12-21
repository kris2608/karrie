import { knownStickers, STICKERS } from "../../domain/stickers";

export const VRIENDJE_TOTAL = STICKERS.length;

export function vriendjesCollected(stickers: readonly string[]): number {
  return knownStickers([...stickers]).length;
}

/** True when this hunt reused a vriendje because all 24 were already collected. */
export function isRepeatVriendje(stickers: readonly string[], completedCount: number): boolean {
  return vriendjesCollected(stickers) >= VRIENDJE_TOTAL && completedCount > VRIENDJE_TOTAL;
}

export function finishScratchCopy(stickers: readonly string[], completedCount: number) {
  const count = vriendjesCollected(stickers);
  const repeat = isRepeatVriendje(stickers, completedCount);
  const complete = count >= VRIENDJE_TOTAL;
  return {
    title: "Gelukt!",
    subtitle: repeat ? "Je vriendje staat klaar!" : "Je hebt een nieuw vriendje verdiend!",
    pill: complete ? `${count} van ${VRIENDJE_TOTAL} verzameld` : `Vriendje ${count} van ${VRIENDJE_TOTAL}`,
    hint: repeat ? "Kras om je vriendje te zien" : "Kras om je nieuwe vriendje te zien",
  };
}

export function finishRevealCopy(stickers: readonly string[], completedCount: number) {
  const count = vriendjesCollected(stickers);
  const repeat = isRepeatVriendje(stickers, completedCount);
  const complete = count >= VRIENDJE_TOTAL;
  return {
    title: "Hoera!",
    subtitle: complete ? "Alle vriendjes compleet!" : "Nieuw vriendje erbij!",
    pill: `${count} van ${VRIENDJE_TOTAL} verzameld`,
    added: repeat ? "Je vriendje is er weer!" : "Toegevoegd aan je vriendjes! 🎉",
  };
}
