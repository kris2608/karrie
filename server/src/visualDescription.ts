const BRANDISH = /\b(ah|jumbo|lidl|plus|aldi|heijn|chocomel|coca[- ]?cola|nutella|calv[eé]|unox|campina|arla|optimel)\b/gi;
const GENERIC_PACK = /^(a |an |the )?(plain )?(cardboard box|box|package|packaging|container|bag|pack)$/i;

/** A short packaging description without brand names, logos or empty generic phrases. */
export function tidyVisualDescription(value: string | null | undefined, max = 220): string | null {
  if (!value) return null;
  const text = value
    .replace(BRANDISH, " ")
    .replace(/\b(logo|barcode|merk|brand)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
  if (text.length < 8 || GENERIC_PACK.test(text)) return null;
  return text;
}

export function tidyEnglishName(value: string | null | undefined, max = 40): string | null {
  if (!value) return null;
  const text = value.replace(/\s+/g, " ").trim().toLowerCase().slice(0, max);
  return /^[a-z][a-z\s'-]{1,39}$/.test(text) ? text : null;
}
