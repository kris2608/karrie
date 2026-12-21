import { PRODUCT_CATEGORIES, type ProductCategory } from "./offers/match.js";

/** PrijsProfeet unified categories with one clear shop department. */
const PP_DEPARTMENT: Record<string, ProductCategory> = {
  "groente-fruit": "produce",
  "zuivel-eieren": "dairy",
  kaas: "deli",
  vlees: "meat",
  vis: "meat",
  vega: "meat",
  "brood-bakkerij": "bakery",
  ontbijt: "breakfast",
  "pasta-rijst-wereldkeuken": "pantry",
  "soepen-conserven-sauzen": "pantry",
  "snoep-koek-chips": "snacks",
  frisdrank: "drinks",
  "koffie-thee": "drinks",
  bier: "drinks",
  wijn: "drinks",
  "sterke-drank": "drinks",
  "bier-wijn-sterke-drank": "drinks",
  diepvries: "frozen",
  maaltijden: "meals",
  huishouden: "household",
  drogisterij: "care",
  huidverzorging: "care",
  haarverzorging: "care",
  deodorant: "care",
  mondverzorging: "care",
  "baby-kind": "care",
  huisdier: "household",
};

const SHELF_STABLE_MILK =
  /\b((?:houdbare|houdbaar|langhoudbare|langhoudbaar|haltbare|haltbar|uht|gesteriliseerde|gesteriliseerd|sterilised|sterilized)(?:\s+\w+){0,4}\s+(?:melk|milch|milk|lait)|houdbare chocolademelk)\b/i;
const CHOCOLATE_MILK = /\b(chocolademelk|chocolade melk|chocomelk|chocomelken|chocolate milk)\b/i;
const FRESH_HERB = /\b(dragon|bosui|bosuien|bieslook|peterselie|koriander|basilicum|dille|verse munt)\b/i;
const DAIRY_NAME =
  /\b(\w*vla|yoghurt|yogurt|kwark|karnemelk|slagroom|drinkyoghurt|eieren|boter|chocolademelk|verse melk|halfvolle melk|volle melk|magere melk|melk|milch|milk|lait|skyr|kefir)\b/i;
const DELI_NAME = /\b(kaas|roomkaas|kaasplakken|ham|salami|kipfilet|vleeswaren|filet\s*americain|boterhamworst)\b/i;
const SNACK_NAME = /\b(chips|snoep|chocolade(?!\s*pasta)|chocoladereep|zoutjes|koekjes|drop|winegums)\b/i;
const BREAKFAST_NAME = /\b(ontbijtkoek|peperkoek|hagelslag|pindakaas|chocopasta|chocoladepasta|jam|confiture|confituur|honing|muesli|cruesli|havermout)\b/i;
const CARE_NAME = /\b(tandpasta|shampoo|deodorant|luiers?|douchegel|bodylotion|handzeep)\b/i;
const MEAL_NAME = /\b(maaltijdsalade|maaltijd|kant-en-klaar|eiersalade|huzarensalade|wraps?)\b/i;
const BABY_FOOD_NAME = /\b(olvarit|babyvoeding|babypotje|fruithapje|groentehapje)\b/i;
const PANTRY_NAME =
  /\b(ketchup|curryketchup|mayonaise|mayonnaise|mayo|mosterd|mustard|hummus|houmous|pesto|tapenade|pastasaus|tomatensaus|currypasta|sambal|ketjap|sojasaus|olijfolie|pasta|spaghetti|macaroni|penne|rijst|couscous|tomatenpuree|soep|bouillon|augurk|olijven|appelmoes|conserven)\b/i;
const DRINK_NAME =
  /\b(cola|coca[\s-]?cola|pepsi|frisdrank|limonade|sinas|sap|jus|sinaasappelsap|appelsap|water|bronwater|spa|koffie|thee|bier|wijn|ranja|siroop|iced\s*tea|energydrink|energy\s*drink)\b/i;
const FROZEN_NAME = /\b(diepvries|ijsjes?|ijslolly|pizza\s*diepvries)\b/i;
const PLANT_DRINK_NAME = /\b((?:haver|soja|amandel|rijst|kokos)melk|(?:oat|soy|almond|rice|coconut) milk)\b/i;

export type ResolveCategoryInput = { tags?: string[]; name?: string; brand?: string };

function tagId(tag: string): string {
  return tag
    .trim()
    .toLowerCase()
    .replace(/^[a-z]{2,3}:/, "")
    .replace(/[_\s/]+/g, "-");
}

function idsOf(tags: string[]): string[] {
  return tags.map(tagId).filter(Boolean);
}

function anyId(ids: string[], match: RegExp | ((id: string) => boolean)): boolean {
  return ids.some((id) => (typeof match === "function" ? match(id) : match.test(id)));
}

/** Parent buckets such as plant-based-foods-and-beverages are foods, not drinks. */
function isFoodAndBeverageParent(id: string): boolean {
  return /foods?-and-beverages?|foods-and-drinks|aliments-et-boissons/.test(id);
}

function isPlantDrinkId(id: string): boolean {
  return /(?:oat|soy|soya|almond|rice|coconut|plant-based|haver|soja|amandel).*(?:milk|melk|beverage|drink)/.test(id);
}

function isMilkId(id: string): boolean {
  if (isFoodAndBeverageParent(id) || isPlantDrinkId(id)) return false;
  return /(?:^|-)(?:milks?|milch|melk|fresh-milks|pasteurised-milks|pasteurized-milks|semi-skimmed-milks|skimmed-milks|whole-milks|homogenized-milks|esl-milks|uht-milks|lactose-free-milks?)$/.test(
    id,
  );
}

function isShelfStableMilkId(id: string): boolean {
  return /(?:^|-)(?:uht-milks?|sterilised-milks?|sterilized-milks?|long-life-milks?)$/.test(id);
}

function isDairyId(id: string): boolean {
  if (isMilkId(id)) return true;
  if (/peanut-butters?|cocoa-butters?|shea-butters?/.test(id)) return false;
  return /(?:^|-)(?:dairies|dairy-desserts|yogurts?|yoghurts?|skyr|kwarks?|custards?|puddings?|creamy-puddings|fresh-desserts|dairy-creams?|eggs|butters|buttermilks?|kefirs?|fermented-milk-products|milks-liquid-and-powder)$/.test(
    id,
  ) || /^(?:creams?|fresh-creams?)$/.test(id);
}

function isDrinkId(id: string): boolean {
  if (isFoodAndBeverageParent(id) || isMilkId(id) || isDairyId(id)) return false;
  if (isPlantDrinkId(id)) return true;
  if (id === "beverages-and-beverages-preparations" || id === "beverages" || id === "drinks") return true;
  return /(?:^|-)(?:beverages?|drinks?|sodas?|colas?|waters?|juices?|nectars?|coffees?|teas?|beers?|wines?|spirits?|lemonades?|smoothies?|sirops?|syrups?)$/.test(id);
}

function isBreakfastId(id: string): boolean {
  return /(?:^|-)(?:breakfasts?|breakfast-cereals|jams?|honeys?|fruit-jams|berry-jams|blueberry-jams|bilberry-jams|marmalades?|sweet-spreads|chocolate-spreads|hazelnut-spreads|peanut-butters?)$/.test(
    id,
  );
}

function isPantryId(id: string): boolean {
  if (isBreakfastId(id)) return false;
  return /(?:^|-)(?:sauces?|ketchups?|condiments?|hummus|houmous|dips?|pestos?|mayonnaises?|mustards?|spreads?|salted-spreads|plant-based-spreads|tomato-sauces|pastas?|rices?|oils?|soups?|canned-foods|pickles?|olives?)$/.test(
    id,
  );
}

function displayName({ name, brand }: ResolveCategoryInput): string | undefined {
  const cleanName = name?.replace(/\s+/g, " ").trim();
  const cleanBrand = brand?.replace(/\s+/g, " ").trim();
  if (!cleanName) return cleanBrand;
  if (!cleanBrand) return cleanName;
  if (cleanName.toLowerCase().includes(cleanBrand.toLowerCase())) return cleanName;
  return `${cleanBrand} ${cleanName}`;
}

function categoryFromName(name: string): ProductCategory | undefined {
  if (BABY_FOOD_NAME.test(name)) return "pantry";
  if (SHELF_STABLE_MILK.test(name)) return "pantry";
  if (PLANT_DRINK_NAME.test(name)) return "drinks";
  if (CHOCOLATE_MILK.test(name)) return "dairy";
  if (FRESH_HERB.test(name)) return "produce";
  if (PANTRY_NAME.test(name)) return "pantry";
  if (DRINK_NAME.test(name)) return "drinks";
  if (BREAKFAST_NAME.test(name)) return "breakfast";
  if (DELI_NAME.test(name)) return "deli";
  if (CARE_NAME.test(name)) return "care";
  if (MEAL_NAME.test(name)) return "meals";
  if (SNACK_NAME.test(name)) return "snacks";
  if (DAIRY_NAME.test(name)) return "dairy";
  if (FROZEN_NAME.test(name)) return "frozen";
  return undefined;
}

function categoryFromIds(ids: string[], name?: string): ProductCategory | undefined {
  if (anyId(ids, /(?:^|-)frozen(?:-foods)?$/) || anyId(ids, /(?:^|-)frozen-/)) return "frozen";
  if (anyId(ids, /(?:^|-)(?:bodycare|dental-care|shampoos?|baby-diapers|personal-care)$/)) return "care";
  if (anyId(ids, /(?:^|-)(?:non-food-products|household-products|cleaning-products|detergents)$/)) return "household";
  if (anyId(ids, /(?:^|-)(?:cheeses?|hams?|sausages?|cured-meats?)$/)) return "deli";
  if (anyId(ids, /(?:^|-)(?:meats?|fresh-meats?|poultries?|fishes?|seafoods?)$/)) return "meat";
  if (anyId(ids, isMilkId) || anyId(ids, isDairyId)) {
    if (anyId(ids, isShelfStableMilkId) || (name && SHELF_STABLE_MILK.test(name))) return "pantry";
    return "dairy";
  }
  if (anyId(ids, isDrinkId)) return "drinks";
  if (anyId(ids, isBreakfastId)) return "breakfast";
  if (anyId(ids, /(?:^|-)(?:breads|pastries|cakes|viennoiseries)$/)) return "bakery";
  if (anyId(ids, /(?:^|-)(?:prepared-salads|prepared-meals|meals|baby-foods?)$/)) return "meals";
  if (anyId(ids, /(?:^|-)(?:fresh-fruits|fresh-vegetables)$/)) return "produce";
  if (anyId(ids, /(?:^|-)(?:chips|crisps|candies|chocolates|cookies|biscuits|salty-snacks)$/)) return "snacks";
  if (anyId(ids, isPantryId)) return "pantry";
  return undefined;
}

/** Map PP slugs, OFF tags, and clear Dutch names to a shop department. Never invents pantry. */
export function resolveCategory(input: ResolveCategoryInput): ProductCategory | undefined {
  const { tags } = input;
  const name = displayName(input);
  if (tags?.length) {
    for (const tag of tags) {
      const slug = PP_DEPARTMENT[tag];
      if (slug && PRODUCT_CATEGORIES.includes(slug)) return slug;
    }
    const joined = tags.join(" ").toLowerCase();
    if (/frisdrank|koffie-thee|\bbier\b|wijn|sterke-drank/.test(joined)) return "drinks";
    const fromTags = categoryFromIds(idsOf(tags), name);
    if (fromTags) return fromTags;
  }
  if (name) {
    const fromName = categoryFromName(name);
    if (fromName) return fromName;
  }
  if (tags?.length) {
    const ids = idsOf(tags);
    const joined = ids.join(" ");
    if (anyId(ids, isDrinkId)) return "drinks";
    if (/\bkaas\b|cheese|salami|vleeswaren/.test(joined)) return "deli";
    if (/dairy|zuivel|milk|yoghurt/.test(joined)) return "dairy";
    if (/chips|snoep|chocolate|koek/.test(joined)) return "snacks";
    if (/frozen|diepvries|\bijs\b/.test(joined)) return "frozen";
    if (
      /(?:^|\s)(?:fresh-)?(?:fruits?|vegetables?)(?:\s|$)|groente|produce/.test(joined) &&
      !/vegetable-based|fruit-based|fruits-and-vegetables-based/.test(joined)
    ) {
      return "produce";
    }
    if (/bread|bakery|brood/.test(joined)) return "bakery";
    if (/\bmeat\b|vlees|\bvis\b|fish/.test(joined)) return "meat";
    if (/breakfast|ontbijt|jam|hagelslag/.test(joined)) return "breakfast";
    if (/verzorging|hygiene|shampoo|tandpasta|drogist/.test(joined)) return "care";
    if (/household|schoonmaak/.test(joined)) return "household";
    if (/sauce|ketchup|condiment|hummus|spread|pasta|rijst|rice/.test(joined)) return "pantry";
  }
  return undefined;
}

/** The app department for a PrijsProfeet category, when it has one clear place. */
export function categoryOf(unified: string | undefined): ProductCategory | undefined {
  return unified && Object.hasOwn(PP_DEPARTMENT, unified) && PRODUCT_CATEGORIES.includes(PP_DEPARTMENT[unified])
    ? PP_DEPARTMENT[unified]
    : undefined;
}
