import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import type { Usage } from "./limits.js";
import { normalizeName, plainName, singularKey } from "./productName.js";
import { errorCode, type RecognizeErrorCode } from "./recognize.js";
import { PRODUCT_CATEGORIES } from "./offers/match.js";
import { resolveCategory } from "./resolveCategory.js";
import { CATALOG_TYPES } from "./schema.js";
import { tidyEnglishName, tidyVisualDescription } from "./visualDescription.js";

export const DEPARTMENTS = PRODUCT_CATEGORIES;

const Name = z.string().describe("Dutch, at most three words, no brand, no quantity.");

/** Only naming and a department: never nutrition, a barcode or a brand. */
export const NormalizedSchema = z.strictObject({
  isProduct: z.boolean().describe("True for one kind of thing you buy in a Dutch supermarket. False for a phrase, a meal, a list, a person or nonsense."),
  reason: z.enum(["ok", "phrase", "brand", "not-in-supermarket", "unclear"]),
  canonicalName: Name.describe("Lowercase singular base name, e.g. 'walnoot'."),
  displayName: Name.describe("How a Dutch shopping list writes it, capitalised, usually plural for things bought by the piece or bag, e.g. 'Walnoten'."),
  singularName: Name,
  pluralName: Name,
  childFriendlyLabel: Name.describe("A word a five-year-old knows for it, e.g. 'nootjes'; may equal displayName."),
  englishName: z.string().describe("Short English name a picture model understands, e.g. 'tarragon' for dragon, 'spring onions' for bosui, 'chocolate milk' for chocolademelk."),
  visualDescription: z
    .string()
    .describe(
      "How this product looks as sold in a Dutch supermarket: exact retail container silhouette, closure and main colours. Examples: hagelslag is a tall, narrow upright Dutch cardboard retail carton with a small pouring flap at the top; a jar is a glass jar with screw lid; milk and chocolademelk are a gable-top carton. Never a generic phrase such as 'cardboard box' without the retail shape. No brand names, text or logos.",
    ),
  category: z
    .enum(DEPARTMENTS)
    .describe(
      "Dutch supermarket placement. produce: groente en fruit, including verse kruiden such as dragon and bosui; meals: maaltijden en salades; meat: vlees, vis en vega; deli: kaas en vleeswaren; bakery: brood; breakfast: ontbijt en broodbeleg; dairy: zuivel, including verse melk and chocolademelk from the chilled cabinet; pantry: houdbaar, including houdbare melk and other shelf-stable cartons; snacks: snacks en snoep; household: huishouden; care: verzorging; drinks: dranken, never chocolademelk; frozen: diepvries.",
    ),
  subcategory: z.string().nullable().describe("A short Dutch shelf name such as 'noten', 'specerijen' or 'gedroogd fruit', or null."),
  isGeneric: z.boolean().describe("False when the name is a brand or a branded product."),
  drawingFit: z
    .enum(["exact", "close", "none"])
    .describe("exact: the catalog drawing is this same product. close: merely similar, not the same. none: nothing in the catalog looks like it."),
  closestDrawing: z
    .enum([...CATALOG_TYPES, "none"] as const)
    .describe(
      "A Karrie catalog drawing only when drawingFit is exact. Use 'none' when drawingFit is close or none. Never pick a lookalike: bosui and dragon are not sla or ui; chocolademelk is not sinaasappelsap.",
    ),
  confidence: z.enum(["high", "medium", "low"]),
});
export type RawNormalized = z.infer<typeof NormalizedSchema>;
const FORMAT = zodTextFormat(NormalizedSchema, "generic_product");

export type NormalizedProduct = {
  canonicalName: string;
  displayName: string;
  singularName: string;
  pluralName: string;
  childFriendlyLabel: string;
  englishName: string;
  visualDescription: string;
  category: (typeof DEPARTMENTS)[number];
  subcategory: string | null;
  closestDrawing: string | null;
  drawingFit: "exact" | "close" | "none";
  confidence: "high" | "medium";
};

export type NormalizeConfig = { model: string; maxOutputTokens: number };

export type NormalizeResult =
  | { ok: true; product: NormalizedProduct; usage?: Usage }
  | { ok: false; code: RecognizeErrorCode | "not-a-product"; usage?: Usage; brand?: boolean };

type ResponsesClient = { responses: { create: (body: never) => Promise<unknown> } };

type RawResponse = {
  status?: string;
  output?: { type: string; content?: { type: string; text?: string }[] }[];
  usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } };
};

const INSTRUCTIONS = [
  "Je ordent producten voor Karrie, een boodschappenspel voor kinderen in Nederland.",
  "Een ouder typte één product dat niet in de vaste lijst staat. Geef de algemene productsoort, nooit een merk of een specifieke verpakking.",
  "Corrigeer alleen spelling en enkelvoud of meervoud; maak er geen ander product van. Geen hoeveelheden, gewichten, voedingswaarden of streepjescodes.",
  "Is het geen enkel product (een zin, een maaltijd, een lijst, een merknaam of onzin), zet dan isProduct op false en kies de reden.",
  "Plaats het zoals in een Nederlandse supermarkt: verse kruiden zoals dragon en bosui bij groente en fruit; chocolademelk bij zuivel in de koeling; houdbare melk en andere houdbare pakken bij houdbaar, niet in de koeling.",
  "drawingFit is exact alleen als de catalogustekening hetzelfde product is. Bij close of none: closestDrawing = none, zodat het product een eigen tekening krijgt. bosui en dragon zijn nooit sla of ui; chocolademelk is nooit sinaasappelsap.",
  "englishName is de gewone Engelse naam (dragon → tarragon, bosui → spring onions, chocolademelk → chocolate milk).",
  "visualDescription beschrijft hoe het product in een Nederlandse supermarkt wordt verkocht: silhouet van de verpakking, sluiting en hoofdkleuren. Geen merknamen, tekst of logo's. Verboden: alleen 'cardboard box' zonder de echte winkelvorm.",
].join("\n");

const FORBIDDEN_DRAWING: Record<string, readonly string[]> = {
  bosui: ["sla", "ui"],
  dragon: ["sla", "ui"],
  chocolademelk: ["sinaasappelsap"],
  chocomelk: ["sinaasappelsap"],
};

export function normalizeRequest(config: NormalizeConfig, name: string) {
  return {
    model: config.model,
    store: false,
    reasoning: { effort: "low" as const },
    instructions: INSTRUCTIONS,
    input: `Product: ${name}`,
    text: { format: { type: FORMAT.type, name: FORMAT.name, strict: true, schema: FORMAT.schema } },
    max_output_tokens: config.maxOutputTokens,
  };
}

function usageOf(response: RawResponse): Usage | undefined {
  if (!response.usage) return undefined;
  return {
    inputTokens: response.usage.input_tokens ?? 0,
    cachedInputTokens: response.usage.input_tokens_details?.cached_tokens ?? 0,
    outputTokens: response.usage.output_tokens ?? 0,
  };
}

const tidy = (value: string) => value.replace(/\s+/g, " ").trim();

function allowedDrawing(raw: RawNormalized, typed: string): string | null {
  if (raw.drawingFit !== "exact" || raw.closestDrawing === "none") return null;
  const keys = [typed, raw.canonicalName, raw.displayName, raw.singularName, raw.pluralName].map(singularKey);
  for (const key of keys) {
    if (FORBIDDEN_DRAWING[key]?.includes(raw.closestDrawing)) return null;
  }
  return raw.closestDrawing;
}

/**
 * The model's answer, checked again: it must still be one generic product, every name must pass the same guard as
 * the app, and it must stay the product the parent typed (same word in singular or plural, or one small spelling fix).
 */
export function guardNormalized(raw: RawNormalized, typed: string): NormalizedProduct | null {
  if (!raw.isProduct || raw.reason !== "ok" || !raw.isGeneric || raw.confidence === "low") return null;
  const names = [raw.displayName, raw.singularName, raw.pluralName, raw.canonicalName].map(tidy);
  if (names.some((name) => !plainName(name))) return null;
  const typedKey = singularKey(typed);
  const keys = names.map(singularKey);
  const near = keys.some((key) => key === typedKey || editDistance(key, typedKey) <= Math.max(1, Math.floor(typedKey.length / 6)));
  if (!near) return null;
  const label = tidy(raw.childFriendlyLabel);
  const subcategory = raw.subcategory ? tidy(raw.subcategory).slice(0, 30) : null;
  const displayName = plainName(raw.displayName)!;
  const heuristic = resolveCategory({ name: displayName }) ?? resolveCategory({ name: typed });
  const category = heuristic ?? raw.category;
  const closestDrawing = allowedDrawing(raw, typed);
  const englishName = tidyEnglishName(raw.englishName) ?? normalizeName(raw.canonicalName);
  const visualDescription =
    tidyVisualDescription(raw.visualDescription) ??
    `${displayName} as sold in a Dutch supermarket, plain unlabeled retail pack or loose product`;
  return {
    canonicalName: normalizeName(raw.canonicalName),
    displayName,
    singularName: normalizeName(raw.singularName),
    pluralName: normalizeName(raw.pluralName),
    childFriendlyLabel: plainName(label) ? normalizeName(label) : normalizeName(raw.displayName),
    englishName,
    visualDescription,
    category,
    subcategory: subcategory && plainName(subcategory) ? subcategory.toLowerCase() : null,
    closestDrawing,
    drawingFit: closestDrawing ? "exact" : raw.drawingFit === "exact" ? "none" : raw.drawingFit,
    confidence: raw.confidence,
  };
}

function editDistance(left: string, right: string): number {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let previous = i - 1;
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const saved = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (left[i - 1] === right[j - 1] ? 0 : 1));
      previous = saved;
    }
  }
  return row[right.length];
}

export function interpretNormalized(response: RawResponse, typed: string): NormalizeResult {
  const usage = usageOf(response);
  if (response.status && response.status !== "completed") return { ok: false, code: response.status === "incomplete" ? "incomplete" : "unavailable", usage };
  const parts = (response.output ?? []).filter((item) => item.type === "message").flatMap((item) => item.content ?? []);
  if (parts.some((part) => part.type === "refusal")) return { ok: false, code: "refused", usage };
  const text = parts.find((part) => part.type === "output_text")?.text;
  if (!text) return { ok: false, code: "malformed", usage };
  let parsed: ReturnType<typeof NormalizedSchema.safeParse>;
  try {
    parsed = NormalizedSchema.safeParse(JSON.parse(text));
  } catch {
    return { ok: false, code: "malformed", usage };
  }
  if (!parsed.success) return { ok: false, code: "malformed", usage };
  const product = guardNormalized(parsed.data, typed);
  if (product) return { ok: true, product, usage };
  const brand = parsed.data.reason === "brand" || (parsed.data.isProduct && !parsed.data.isGeneric);
  return brand ? { ok: false, code: "not-a-product", usage, brand } : { ok: false, code: "not-a-product", usage };
}

export async function normalizeProduct(client: ResponsesClient, config: NormalizeConfig, name: string): Promise<NormalizeResult> {
  try {
    const response = (await client.responses.create(normalizeRequest(config, name) as never)) as RawResponse;
    return interpretNormalized(response, name);
  } catch (error) {
    return { ok: false, code: errorCode(error) };
  }
}
