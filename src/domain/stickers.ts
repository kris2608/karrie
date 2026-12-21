export const STICKERS = [
  { id: "pinguin", label: "Pip Pinguïn", group: "supermarket" },
  { id: "beer", label: "Bram Bakkerbeer", group: "supermarket" },
  { id: "vos", label: "Fien Fruitvos", group: "supermarket" },
  { id: "aap", label: "Bobo Bananenaap", group: "supermarket" },
  { id: "muis", label: "Miep Kaasmuis", group: "supermarket" },
  { id: "kat", label: "Mies Melkkat", group: "supermarket" },
  { id: "konijn", label: "Kees Wortelkonijn", group: "supermarket" },
  { id: "bij", label: "Bibi Honingbij", group: "supermarket" },
  { id: "hond", label: "Bello Koekjeshond", group: "supermarket" },
  { id: "kikker", label: "Kwak Pizzakikker", group: "supermarket" },
  { id: "egel", label: "Prik Pasta-egel", group: "supermarket" },
  { id: "varken", label: "Knor Aardbeivarken", group: "supermarket" },
  { id: "panda", label: "Pim Pannenkoek", group: "supermarket" },
  { id: "uil", label: "Oehoe Bessen-uil", group: "supermarket" },
  { id: "dino", label: "Rex Broccolidino", group: "supermarket" },
  { id: "olifant", label: "Ollie Olifant", group: "supermarket" },
  { id: "luiaard", label: "Luuk Luiaard", group: "supermarket" },
  { id: "schildpad", label: "Sam Soepschildpad", group: "supermarket" },
  { id: "karrie-kroon", label: "Koning Karrie", group: "karrie" },
  { id: "karrie-zonnebril", label: "Coole Karrie", group: "karrie" },
  { id: "karrie-koksmuts", label: "Chef Karrie", group: "karrie" },
  { id: "karrie-feest", label: "Feest-Karrie", group: "karrie" },
  { id: "karrie-super", label: "Super-Karrie", group: "karrie" },
  { id: "karrie-regenboog", label: "Regenboog-Karrie", group: "karrie" },
] as const;

export type StickerId = (typeof STICKERS)[number]["id"];
export type StickerGroup = (typeof STICKERS)[number]["group"];

const STICKER_IDS = new Set<string>(STICKERS.map((sticker) => sticker.id));

export function isStickerId(id: string): id is StickerId {
  return STICKER_IDS.has(id);
}

/** Keep known sticker IDs, in earned order, each once. Unknown legacy IDs are dropped. */
export function knownStickers(earned: readonly string[] | undefined): StickerId[] {
  if (!Array.isArray(earned)) return [];
  const seen = new Set<StickerId>();
  const known: StickerId[] = [];
  for (const id of earned) {
    if (typeof id !== "string" || !isStickerId(id) || seen.has(id)) continue;
    seen.add(id);
    known.push(id);
  }
  return known;
}

export function nextSticker(earned: readonly string[], cycle = 0): StickerId {
  const known = new Set(knownStickers(earned));
  const missing = STICKERS.find((sticker) => !known.has(sticker.id));
  if (missing) return missing.id;
  const index = Math.abs(Math.trunc(cycle)) % STICKERS.length;
  return STICKERS[index].id;
}

export function resolveStickerId(id: string | undefined, earned: readonly string[] = []): StickerId {
  if (id && isStickerId(id)) return id;
  return knownStickers(earned).at(-1) ?? STICKERS[0].id;
}

export function stickerLabel(id: string): string {
  return STICKERS.find((sticker) => sticker.id === id)?.label ?? "Vriendje";
}

export function stickerStaticSrc(id: string): string {
  return `/stickers/static/${id}.webp`;
}

export function stickerAnimSrc(id: string): string {
  return `/stickers/anim/${id}-anim.webp`;
}

export function stickerAudioSrc(id: string): string {
  return `/stickers/audio/${id}.mp3`;
}

/** The home preview: how many different vriendjes there are, the newest few first, and how many more are in the collection. */
export function stickerPreview(earned: string[], max = 5) {
  const unique = knownStickers(earned);
  return { count: unique.length, shown: unique.slice(-max).reverse(), more: Math.max(0, unique.length - max) };
}
