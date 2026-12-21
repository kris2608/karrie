import type { Candidate } from "./candidates.js";
import { compactIllustration, dataUrlOf, decodeImagePayload, ILLUSTRATION_STYLE_VERSION } from "./compactImage.js";
import { createMemoryIllustrationStore, type IllustrationStore, type StoredIllustration } from "./illustrationStore.js";
import { errorCode, type RecognizeErrorCode } from "./recognize.js";
import { singularKey } from "./productName.js";

export type IllustrationConfig = {
  model: string;
  /** Dollars per generated picture at the chosen size and quality; tokens are not reported per image. */
  imageUsd: number;
  maxCached?: number;
  maxConcurrent?: number;
  store?: IllustrationStore;
};

export type IllustrationImage = {
  dataUrl: string;
  bytes: Buffer;
  contentType: string;
  etag: string;
  productKey: string;
};

export type IllustrationResult = { ok: true; image: IllustrationImage; cached: boolean } | { ok: false; code: RecognizeErrorCode };

type ImagesClient = { images: { generate: (body: never) => Promise<unknown> } };

export function illustrationKey(candidate: Pick<Candidate, "canonicalName" | "candidateId">): string {
  return singularKey(candidate.canonicalName) || candidate.candidateId;
}

/** Row A: a children's shopping-game sticker. englishName and visualDescription carry the product. */
export function illustrationPrompt(
  candidate: Pick<Candidate, "canonicalName" | "displayName" | "englishName" | "visualDescription" | "category" | "subcategory">,
): string {
  const englishName = candidate.englishName?.trim() || candidate.displayName || candidate.canonicalName;
  const visualDescription =
    candidate.visualDescription?.trim() ||
    `${candidate.displayName}, as sold in a Dutch supermarket${candidate.subcategory ? ` (${candidate.subcategory})` : ""}`;
  return `One ${englishName}: ${visualDescription}. Style: a flat vector sticker illustration for a children's shopping game: chunky rounded shapes, flat colours with one simple darker shade for shading, ONE soft white highlight, a thick rounded outline in a darker shade of each part's own colour (never black), and a thick clean white sticker border around the whole object. Cheerful, warm, friendly, slightly chunky proportions. Show only the product itself (loose, or in a plain unlabeled Dutch supermarket package), centred, completely inside the frame with a clear margin of about 8% on every side (nothing cut off), filling most of the square. No text, no letters, no numbers, no logo, no brand, no barcode, no people, no face, no background scene, no ground shadow. Not photo-realistic, not 3D, not a packshot.`;
}

export function illustrationRequest(config: IllustrationConfig, candidate: Candidate) {
  return {
    model: config.model,
    prompt: illustrationPrompt(candidate),
    n: 1,
    size: "1024x1024" as const,
    quality: "low" as const,
    background: "transparent" as const,
    output_format: "png" as const,
  };
}

function asImage(stored: StoredIllustration): IllustrationImage {
  return {
    dataUrl: dataUrlOf(stored.image, stored.contentType),
    bytes: stored.image,
    contentType: stored.contentType,
    etag: stored.etag,
    productKey: stored.productKey,
  };
}

/** Paid per picture; on whenever an API key exists unless ILLUSTRATIONS_ENABLED is false or 0. */
export function illustrationsWanted(flag: string | undefined, hasKey: boolean): boolean {
  if (!hasKey) return false;
  const value = (flag ?? "").trim().toLowerCase();
  return value !== "false" && value !== "0";
}

/** One picture per product key, shared by every device, kept in RAM and Postgres. */
export function createIllustrator(client: ImagesClient, config: IllustrationConfig) {
  const store = config.store ?? createMemoryIllustrationStore(config.maxCached ?? 300);
  const running = new Map<string, Promise<IllustrationResult>>();
  const maxConcurrent = config.maxConcurrent ?? 2;

  async function generate(candidate: Candidate, productKey: string): Promise<IllustrationResult> {
    try {
      const response = (await client.images.generate(illustrationRequest(config, candidate) as never)) as { data?: { b64_json?: string }[] };
      const data = response.data?.[0]?.b64_json;
      const raw = data ? decodeImagePayload(data) : null;
      if (!raw) return { ok: false, code: "malformed" };
      const compact = await compactIllustration(raw, "image/png");
      const stored = await store.put({
        productKey,
        contentType: compact.contentType,
        image: compact.bytes,
        styleVersion: ILLUSTRATION_STYLE_VERSION,
        englishName: candidate.englishName ?? null,
        visualDescription: candidate.visualDescription ?? null,
      });
      return { ok: true, image: asImage(stored), cached: false };
    } catch (error) {
      return { ok: false, code: errorCode(error) };
    }
  }

  return {
    model: config.model,
    imageUsd: config.imageUsd,
    styleVersion: ILLUSTRATION_STYLE_VERSION,
    async lookup(candidate: Candidate): Promise<IllustrationImage | null> {
      const stored = await store.get(illustrationKey(candidate), ILLUSTRATION_STYLE_VERSION);
      return stored ? asImage(stored) : null;
    },
    cached(_candidate: Candidate): string | null {
      return null;
    },
    async draw(candidate: Candidate): Promise<IllustrationResult> {
      const productKey = illustrationKey(candidate);
      const hit = await store.get(productKey, ILLUSTRATION_STYLE_VERSION);
      if (hit) return { ok: true, image: asImage(hit), cached: true };
      const existing = running.get(productKey);
      if (existing) return existing;
      if (running.size >= maxConcurrent) return { ok: false, code: "busy" };
      const job = generate(candidate, productKey).finally(() => running.delete(productKey));
      running.set(productKey, job);
      return job;
    },
    stats() {
      return { running: running.size };
    },
    store,
  };
}

export type Illustrator = ReturnType<typeof createIllustrator>;
