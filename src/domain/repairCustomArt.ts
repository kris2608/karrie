import { productById } from "../data/catalog";
import { categoryIcon } from "./categoryIcon";
import { singularKey } from "./customProduct";
import type { Adventure, SavedItem, SavedList } from "./types";

const BROKEN: Record<string, { category: SavedItem["category"]; drawings: string[] }> = {
  bosui: { category: "produce", drawings: ["sla", "ui"] },
  dragon: { category: "produce", drawings: ["sla", "ui"] },
  chocolademelk: { category: "dairy", drawings: ["sinaasappelsap"] },
  chocomelk: { category: "dairy", drawings: ["sinaasappelsap"] },
};

function repairItem<T extends SavedItem>(item: T): T {
  if (item.kind !== "custom_generic" || item.brand) return item;
  const key = singularKey(item.canonicalName || item.name);
  const broken = BROKEN[key];
  if (broken && (broken.drawings.includes(item.icon) || item.category !== broken.category)) {
    const { illustrationId: _drawing, illustration: _state, ...rest } = item;
    return {
      ...rest,
      category: item.categorySource === "parent" ? item.category : broken.category,
      icon: item.categorySource === "parent" ? item.icon : categoryIcon(broken.category),
      enrichment: { status: "pending", tries: 0 },
    } as T;
  }
  const fallback = categoryIcon(item.category);
  const exactCatalogDrawing = item.icon !== fallback && Boolean(productById(item.icon));
  if (!item.illustrationId && item.illustration !== "pending" && item.enrichment?.status === "done" && !exactCatalogDrawing) {
    return { ...item, illustration: "pending" };
  }
  return item;
}

/** Re-open known wrong custom drawings after load, and ask again for a generated icon when none is stored. */
export function repairCustomArt(data: { adventure: Adventure | null; saved: SavedList[]; mine: SavedItem[] }) {
  return {
    adventure: data.adventure ? { ...data.adventure, items: data.adventure.items.map(repairItem) } : null,
    saved: data.saved.map((list) => ({ ...list, items: list.items.map(repairItem) })),
    mine: data.mine.map(repairItem),
  };
}
