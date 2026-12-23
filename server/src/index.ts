import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { hashUsageSubject } from "./appToken.js";
import OpenAI from "openai";
import { createHandler } from "./app.js";
import { createBarcodeLookup } from "./barcode.js";
import { createCandidateStore } from "./candidates.js";
import { createPgPool, postgresStorage } from "./candidatesPg.js";
import { startImageHealth } from "./catalog/imageHealth.js";
import { createCatalogStore, disabledCatalog } from "./catalog/repo.js";
import { seedCatalog } from "./catalog/seed.js";
import type { Catalog } from "./catalog/types.js";
import { migrate } from "./db/migrate.js";
import { createSharedListStore, disabledSharedListStore } from "./sharedLists.js";
import { createHealthierAssessor, createHealthierCache } from "./healthier.js";
import { createIllustrator, illustrationsWanted } from "./illustration.js";
import { createMemoryIllustrationStore, createPgIllustrationStore } from "./illustrationStore.js";
import { repairBrokenCandidates } from "./repairCandidates.js";
import { normalizeProduct } from "./normalize.js";
import { createImageDiscovery } from "./images.js";
import { createLimits } from "./limits.js";
import { createOfferLookup } from "./offers/index.js";
import { createPrijsProfeet } from "./offers/prijsprofeet.js";
import { createNameImageLookup } from "./nameImage.js";
import { createOffSearch } from "./offSearch.js";
import { createStoreImageLookup } from "./storeImage.js";
import { recognizePhoto, type RecognizeConfig } from "./recognize.js";
import { createEdgeSpeechProvider, DEFAULT_EDGE_PITCH, DEFAULT_EDGE_RATE, DEFAULT_EDGE_VOICE } from "./voice/edgeProvider.js";
import { createMemoryVoiceCache, createPgVoiceCache } from "./voice/cache.js";
import { DEFAULT_VOICE_MODEL, DEFAULT_VOICE_NAME, VOICE_CACHE_NAMESPACE, VOICE_TEMPLATE_VERSION } from "./voice/personality.js";
import { createRealtimeSpeechProvider } from "./voice/provider.js";
import { createSpeakService } from "./voice/speak.js";
import { createPgUsageStore } from "./usageStore.js";

if (existsSync(".env")) process.loadEnvFile(".env");

const env = process.env;

function number(name: string, fallback: number): number {
  const value = Number(env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function pick<T extends string>(name: string, options: readonly T[], fallback: T): T {
  const value = env[name] as T | undefined;
  return value && options.includes(value) ? value : fallback;
}

const config: RecognizeConfig = {
  model: env.OPENAI_VISION_MODEL || "gpt-6.1-terra",
  detail: pick("OPENAI_IMAGE_DETAIL", ["low", "high", "auto"] as const, "auto"),
  reasoningEffort: env.OPENAI_REASONING_EFFORT === "default" ? null : pick("OPENAI_REASONING_EFFORT", ["none", "low", "medium", "high"] as const, "low"),
  // Multi-candidate vision replies need more room than the old single-product schema.
  maxOutputTokens: number("OPENAI_MAX_OUTPUT_TOKENS", 1800),
};

const apiKey = env.OPENAI_API_KEY;
const client = apiKey ? new OpenAI({ apiKey, timeout: number("OPENAI_TIMEOUT_MS", 30_000), maxRetries: 1 }) : null;

const limits = createLimits({
  perIpPerHour: number("LIMIT_PER_IP_HOUR", 20),
  perIpPerDay: number("LIMIT_PER_IP_DAY", 60),
  dailyRequests: number("LIMIT_DAILY_REQUESTS", 300),
  dailyBudgetUsd: number("DAILY_BUDGET_USD", 1),
  inputUsdPerMTok: number("PRICE_INPUT_PER_MTOK", 0.75),
  cachedInputUsdPerMTok: number("PRICE_CACHED_INPUT_PER_MTOK", 0.075),
  outputUsdPerMTok: number("PRICE_OUTPUT_PER_MTOK", 4.5),
});

const imageLimits = createLimits({
  perIpPerHour: number("IMAGE_LIMIT_PER_IP_HOUR", 30),
  perIpPerDay: number("IMAGE_LIMIT_PER_IP_DAY", 80),
  dailyRequests: number("IMAGE_LIMIT_DAILY_REQUESTS", 200),
  dailyBudgetUsd: number("IMAGE_DAILY_BUDGET_USD", 1),
  inputUsdPerMTok: number("PRICE_INPUT_PER_MTOK", 0.75),
  cachedInputUsdPerMTok: number("PRICE_CACHED_INPUT_PER_MTOK", 0.075),
  outputUsdPerMTok: number("PRICE_OUTPUT_PER_MTOK", 4.5),
});

const discovery = client
  ? createImageDiscovery(client, {
      model: env.OPENAI_IMAGE_SEARCH_MODEL || config.model,
      maxConcurrent: number("IMAGE_MAX_CONCURRENT", 3),
      braveKey: env.BRAVE_SEARCH_API_KEY || undefined,
      openverse: env.IMAGE_OPENVERSE !== "off",
    })
  : null;

const barcodeLimits = createLimits({
  perIpPerHour: number("BARCODE_LIMIT_PER_IP_HOUR", 60),
  perIpPerDay: number("BARCODE_LIMIT_PER_IP_DAY", 200),
  dailyRequests: number("BARCODE_LIMIT_DAILY_REQUESTS", 1000),
  dailyBudgetUsd: number("BARCODE_DAILY_BUDGET_USD", 0.5),
  inputUsdPerMTok: number("PRICE_INPUT_PER_MTOK", 0.75),
  cachedInputUsdPerMTok: number("PRICE_CACHED_INPUT_PER_MTOK", 0.075),
  outputUsdPerMTok: number("PRICE_OUTPUT_PER_MTOK", 4.5),
});

const offerLimits = createLimits({
  perIpPerHour: number("OFFERS_LIMIT_PER_IP_HOUR", 300),
  perIpPerDay: number("OFFERS_LIMIT_PER_IP_DAY", 1500),
  dailyRequests: number("OFFERS_LIMIT_DAILY_REQUESTS", 20_000),
  dailyBudgetUsd: 1,
  inputUsdPerMTok: 0,
  cachedInputUsdPerMTok: 0,
  outputUsdPerMTok: 0,
});

const prijsProfeet =
  env.OFFERS !== "off"
    ? createPrijsProfeet({
        userAgent: env.PRIJSPROFEET_USER_AGENT || "Karrie/1.0 (+https://karrie.eu)",
        apiKey: env.PRIJSPROFEET_API_KEY || undefined,
      })
    : null;

const userAgent = env.OFF_USER_AGENT || "Karrie/1.0 (https://karrie.eu)";
const offSearch = env.OFF_NAME_SEARCH !== "off" ? createOffSearch({ userAgent }) : null;
const namePrijsProfeet = prijsProfeet && env.PRIJSPROFEET_IMAGES !== "off" ? prijsProfeet : null;

const productLimits = createLimits({
  perIpPerHour: number("PRODUCTS_LIMIT_PER_IP_HOUR", 30),
  perIpPerDay: number("PRODUCTS_LIMIT_PER_IP_DAY", 100),
  dailyRequests: number("PRODUCTS_LIMIT_DAILY_REQUESTS", 1000),
  dailyBudgetUsd: number("PRODUCTS_DAILY_BUDGET_USD", 0.5),
  inputUsdPerMTok: number("PRICE_INPUT_PER_MTOK", 0.75),
  cachedInputUsdPerMTok: number("PRICE_CACHED_INPUT_PER_MTOK", 0.075),
  outputUsdPerMTok: number("PRICE_OUTPUT_PER_MTOK", 4.5),
});

/** One shared pool for candidates and the product catalog when CANDIDATES_DATABASE_URL is set. */
const pgPool = env.CANDIDATES_DATABASE_URL ? createPgPool(env.CANDIDATES_DATABASE_URL) : null;
let catalog: Catalog = disabledCatalog();
let catalogMigrations: string[] = [];
if (pgPool) {
  try {
    const migration = await migrate(pgPool);
    catalogMigrations = [...migration.skipped, ...migration.applied].sort();
    await seedCatalog(pgPool);
    catalog = createCatalogStore(pgPool, {
      refreshDays: number("CATALOG_REFRESH_DAYS", 90),
      migrations: catalogMigrations,
    });
    await catalog.repairPackConflicts().catch(() => 0);
    if (env.CATALOG_IMAGE_HEALTH !== "off") startImageHealth(catalog);
  } catch (error) {
    console.log(JSON.stringify({ event: "catalog-init-failed", error: error instanceof Error ? error.message : "unknown" }));
    catalog = disabledCatalog();
  }
}

const catalogStore = catalog.enabled ? catalog : undefined;

const storeImageLookup =
  prijsProfeet && env.PRIJSPROFEET_IMAGES !== "off" ? createStoreImageLookup(prijsProfeet, Date.now, catalogStore) : undefined;

if (catalogStore && storeImageLookup) {
  void catalogStore
    .gtinsMissingRetailerPack(20)
    .then(async (gtins) => {
      for (const gtin of gtins) await storeImageLookup.find(gtin).catch(() => undefined);
      await catalogStore.repairPackConflicts().catch(() => 0);
    })
    .catch(() => undefined);
}

const barcode = createBarcodeLookup({
  userAgent: env.OFF_USER_AGENT || "Karrie/1.0 (https://karrie.eu)",
  web: client && env.BARCODE_WEB_SEARCH !== "off" ? { client, model: env.OPENAI_IMAGE_SEARCH_MODEL || config.model } : undefined,
  catalog: catalogStore,
  storeImages: storeImageLookup,
});

const nameImages =
  namePrijsProfeet || offSearch
    ? {
        lookup: createNameImageLookup(
          { prijsProfeet: namePrijsProfeet ?? undefined, off: offSearch ?? undefined },
          Date.now,
          catalogStore,
        ),
        limits: offerLimits,
        off: offSearch ?? undefined,
      }
    : undefined;

/** Postgres when CANDIDATES_DATABASE_URL is set, else a JSON file (CANDIDATES_FILE), else memory only. */
const candidates = createCandidateStore({
  persistence: pgPool ? postgresStorage(pgPool) : undefined,
  file: env.CANDIDATES_FILE || undefined,
  maxCandidates: number("CANDIDATES_MAX", 5000),
});
await candidates.load();

const illustrationStore = pgPool ? createPgIllustrationStore(pgPool) : createMemoryIllustrationStore();
{
  const repaired = await repairBrokenCandidates(candidates, illustrationStore).catch(() => []);
  if (repaired.length) console.log(JSON.stringify({ event: "candidates-repaired", keys: repaired }));
}

/** Paid per picture; on whenever OPENAI_API_KEY is set, unless ILLUSTRATIONS_ENABLED is false or 0. */
const illustrationLimits = createLimits({
  perIpPerHour: number("ILLUSTRATION_LIMIT_PER_IP_HOUR", 50),
  perIpPerDay: number("ILLUSTRATION_LIMIT_PER_IP_DAY", 50),
  dailyRequests: number("ILLUSTRATION_LIMIT_DAILY_REQUESTS", 100),
  dailyBudgetUsd: number("ILLUSTRATION_DAILY_BUDGET_USD", 2),
  inputUsdPerMTok: 0,
  cachedInputUsdPerMTok: 0,
  outputUsdPerMTok: 0,
});
const illustrator = illustrationsWanted(env.ILLUSTRATIONS_ENABLED, Boolean(client))
  ? createIllustrator(client!, {
      model: env.OPENAI_IMAGE_MODEL || env.ILLUSTRATION_MODEL || "gpt-image-2.6-flare",
      imageUsd: number("PRICE_ILLUSTRATION", 0.026),
      maxConcurrent: number("ILLUSTRATION_MAX_CONCURRENT", 2),
      store: illustrationStore,
    })
  : null;

const shareLimits = createLimits({
  perIpPerHour: number("SHARE_LIMIT_PER_IP_HOUR", 10),
  perIpPerDay: number("SHARE_LIMIT_PER_IP_DAY", 40),
  dailyRequests: number("SHARE_LIMIT_DAILY_REQUESTS", 2000),
  dailyBudgetUsd: 1_000_000,
  inputUsdPerMTok: 0,
  cachedInputUsdPerMTok: 0,
  outputUsdPerMTok: 0,
});
const healthierLimits = createLimits({
  perIpPerHour: number("HEALTHIER_LIMIT_PER_IP_HOUR", 20),
  perIpPerDay: number("HEALTHIER_LIMIT_PER_IP_DAY", 60),
  dailyRequests: number("HEALTHIER_LIMIT_DAILY_REQUESTS", 800),
  dailyBudgetUsd: number("HEALTHIER_DAILY_BUDGET_USD", 1),
  inputUsdPerMTok: number("PRICE_INPUT_PER_MTOK", 0.75),
  cachedInputUsdPerMTok: number("PRICE_CACHED_INPUT_PER_MTOK", 0.075),
  outputUsdPerMTok: number("PRICE_OUTPUT_PER_MTOK", 4.5),
});
const sessionLimits = createLimits({
  perIpPerHour: number("SESSION_LIMIT_PER_IP_HOUR", 30),
  perIpPerDay: number("SESSION_LIMIT_PER_IP_DAY", 120),
  dailyRequests: number("SESSION_LIMIT_DAILY_REQUESTS", 5000),
  dailyBudgetUsd: 1_000_000,
  inputUsdPerMTok: 0,
  cachedInputUsdPerMTok: 0,
  outputUsdPerMTok: 0,
});
const voiceLimits = createLimits({
  // Counts new generations only. A long list of new product names, tried a few times, stays under this.
  perIpPerHour: number("VOICE_LIMIT_PER_IP_HOUR", 150),
  perIpPerDay: number("VOICE_LIMIT_PER_IP_DAY", 500),
  dailyRequests: number("VOICE_LIMIT_DAILY_REQUESTS", 2000),
  dailyBudgetUsd: number("VOICE_DAILY_BUDGET_USD", 1),
  inputUsdPerMTok: number("PRICE_VOICE_INPUT_PER_MTOK", 4),
  cachedInputUsdPerMTok: number("PRICE_VOICE_CACHED_INPUT_PER_MTOK", 0.4),
  outputUsdPerMTok: number("PRICE_VOICE_OUTPUT_PER_MTOK", 24),
});

/** Stable when APP_TOKEN_SECRET is set; otherwise tokens and per-install windows reset on each boot. */
const appSecret = (env.APP_TOKEN_SECRET ?? "").trim() || randomBytes(32).toString("base64url");
const appTokenPersistent = Boolean((env.APP_TOKEN_SECRET ?? "").trim());

if (pgPool) {
  const usage = createPgUsageStore(pgPool);
  const hash = (value: string) => hashUsageSubject(appSecret, value);
  const buckets = [
    [limits, "recognize"],
    [imageLimits, "images"],
    [barcodeLimits, "barcode"],
    [offerLimits, "offers"],
    [productLimits, "products"],
    [illustrationLimits, "illustrations"],
    [shareLimits, "share"],
    [healthierLimits, "healthier"],
    [voiceLimits, "voice"],
    [sessionLimits, "session"],
  ] as const;
  for (const [bucket, scope] of buckets) bucket.useStore(usage, scope, hash);
  await Promise.all(buckets.map(([bucket]) => bucket.hydrate()));
}

const sharedLists = pgPool ? createSharedListStore(pgPool) : disabledSharedListStore();
if (pgPool) {
  void sharedLists.purgeExpired().catch(() => undefined);
  setInterval(() => void sharedLists.purgeExpired().catch(() => undefined), 60 * 60 * 1000).unref?.();
}

const handler = createHandler({
  allowedOrigins: (env.ALLOWED_ORIGINS ?? "https://karrie.eu,https://www.karrie.eu,https://karrieapp.onrender.com,http://localhost:5173,http://localhost:4173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  requireOrigin: env.REQUIRE_ORIGIN !== "false",
  configured: Boolean(client),
  model: config.model,
  adminToken: env.CANDIDATES_ADMIN_TOKEN || undefined,
  appAuth: { secret: appSecret, required: env.APP_TOKEN_REQUIRED !== "false" },
  sessionLimits,
  limits,
  recognize: (dataUrl, scannedEan) => recognizePhoto(client!, config, dataUrl, scannedEan),
  images: discovery
    ? {
        discovery,
        limits: imageLimits,
        searchCallUsd: number("PRICE_WEB_SEARCH_CALL", 0.01),
        providerCallUsd: number("PRICE_BRAVE_CALL", 0.005),
      }
    : undefined,
  barcode: { lookup: barcode, limits: barcodeLimits, searchCallUsd: number("PRICE_WEB_SEARCH_CALL", 0.01) },
  offers: prijsProfeet ? { lookup: createOfferLookup(prijsProfeet), provider: prijsProfeet, limits: offerLimits } : undefined,
  storeImages: storeImageLookup ? { lookup: storeImageLookup, limits: offerLimits } : undefined,
  nameImages,
  products: {
    normalize: (name) =>
      normalizeProduct(client!, { model: env.OPENAI_PRODUCT_MODEL || "gpt-6.1-terra", maxOutputTokens: number("PRODUCT_MAX_OUTPUT_TOKENS", 900) }, name),
    candidates,
    limits: productLimits,
    illustrations: illustrator ? { illustrator, limits: illustrationLimits } : undefined,
    adminToken: env.CANDIDATES_ADMIN_TOKEN || undefined,
    catalogPriorityCount: number("CATALOG_PRIORITY_COUNT", 5),
  },
  catalog,
  sharedLists: {
    store: sharedLists,
    limits: shareLimits,
    publicOrigin: env.PUBLIC_APP_ORIGIN || "https://www.karrie.eu",
  },
  healthier: client
    ? {
        assess: createHealthierAssessor({
          client,
          model: env.OPENAI_PRODUCT_MODEL || "gpt-6.1-terra",
          cache: createHealthierCache(pgPool),
        }).assess,
        limits: healthierLimits,
      }
    : undefined,
  voice: (() => {
    if (env.VOICE === "off") return undefined;
    const providerName = (env.VOICE_PROVIDER || "edge").trim().toLowerCase();
    const edge = providerName !== "openai";
    const audioOutputUsdPerMTok = edge ? 0 : number("PRICE_VOICE_AUDIO_OUTPUT_PER_MTOK", 64);
    let provider = null;
    try {
      provider = edge
        ? createEdgeSpeechProvider({
            voice: env.EDGE_VOICE || DEFAULT_EDGE_VOICE,
            rate: env.EDGE_VOICE_RATE || DEFAULT_EDGE_RATE,
            pitch: env.EDGE_VOICE_PITCH || DEFAULT_EDGE_PITCH,
          })
        : apiKey
          ? createRealtimeSpeechProvider({
              apiKey,
              model: env.OPENAI_VOICE_MODEL || DEFAULT_VOICE_MODEL,
              voice: env.OPENAI_VOICE || DEFAULT_VOICE_NAME,
              timeoutMs: number("OPENAI_VOICE_TIMEOUT_MS", 12_000),
              maxConcurrent: number("VOICE_MAX_CONCURRENT", 2),
            })
          : null;
    } catch (error) {
      console.error(JSON.stringify({ event: "voice_provider_error", error: String(error) }));
      throw error;
    }
    const cache = pgPool ? createPgVoiceCache(pgPool) : createMemoryVoiceCache();
    const service = createSpeakService({
      provider,
      cache,
      templateVersion: VOICE_TEMPLATE_VERSION,
      cacheNamespace: VOICE_CACHE_NAMESPACE,
    });
    return {
      lookup: service.lookup,
      speak: service.speak,
      config: service.config,
      limits: voiceLimits,
      stats: () => service.stats(),
      audioOutputUsdPerMTok,
    };
  })(),
  log: (entry) => console.log(JSON.stringify(entry)),
});

const port = number("PORT", 8787);
createServer((req, res) => {
  handler(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "error", code: "server" }));
  });
}).listen(port, () => {
  console.log(
    JSON.stringify({
      event: "listening",
      port,
      model: config.model,
      configured: Boolean(client),
      appTokenPersistent,
      imageProvider: discovery?.provider,
      candidates: candidates.storage(),
      ...(candidates.stats().loadError && { candidatesLoadError: candidates.stats().loadError }),
      catalog: catalog.stats(),
      nameSearch: { prijsprofeet: Boolean(namePrijsProfeet), off: Boolean(offSearch) },
      illustrations: Boolean(illustrator),
    }),
  );
});
