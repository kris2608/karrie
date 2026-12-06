import type { CategoryId } from "./types";

/** Soft background per shop department; shared by the product grid blobs and the no-photo tile. */
export const CATEGORY_TINT: Record<CategoryId, string> = {
  produce: "#dff5cf",
  bakery: "#ffe9c2",
  meat: "#ffd5d0",
  breakfast: "#ffe8c8",
  deli: "#ffe3c8",
  dairy: "#d9f0ff",
  snacks: "#ffd9e8",
  pantry: "#ffe0da",
  meals: "#e8f5d9",
  drinks: "#d4e8ff",
  frozen: "#dcf3f6",
  care: "#e8dff8",
  household: "#ece3ff",
};

/** One big friendly picture per department for products that have no photo or drawing of their own. */
export const CATEGORY_EMOJI: Record<CategoryId, string> = {
  produce: "🥬",
  bakery: "🥖",
  meat: "🥩",
  breakfast: "🍯",
  deli: "🧀",
  dairy: "🥛",
  snacks: "🍪",
  pantry: "🥫",
  meals: "🍲",
  drinks: "🥤",
  frozen: "🧊",
  care: "🧴",
  household: "🧼",
};
