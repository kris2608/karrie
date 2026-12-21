import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isInstallId, newInstallId, signAppToken, verifyAppToken } from "./appToken.js";
import { clientIp } from "./clientIp.js";
import { z } from "zod";
import type { BarcodeLookup, LookupResult } from "./barcode.js";
import { APPROVAL, CREATED_FROM, type Candidate, type CandidateStore } from "./candidates.js";
import type { Catalog } from "./catalog/types.js";
import { canonicalEan } from "./ean.js";
import type { Illustrator } from "./illustration.js";
import type { NormalizeResult } from "./normalize.js";
import type { NameImageLookup, NameImageResult } from "./nameImage.js";
import type { OffSearch } from "./offSearch.js";
import { parseName, type ParsedName } from "./productName.js";
import { ImageIdentitySchema, type ImageDiscovery } from "./images.js";
import type { Denial, Limits } from "./limits.js";
import type { OfferLookup } from "./offers/index.js";
import { PRODUCT_CATEGORIES } from "./offers/match.js";
import { RETAILERS, type PrijsProfeet } from "./offers/prijsprofeet.js";
import type { StoreImageLookup, StoreImageResult } from "./storeImage.js";
import type { RecognizeResult } from "./recognize.js";
import { enrichCandidates, primaryProduct } from "./recognizeIdentity.js";
import type { SharedListStore } from "./sharedLists.js";
import { sharedListPreviewHtml } from "./sharedListPreview.js";
import { checkImage, MAX_BODY_BYTES } from "./validate.js";
import { isVoiceEvent } from "./voice/allowlist.js";
import type { SpeakRequest } from "./voice/speak.js";

export type ImageDeps = {
  discovery: Pick<ImageDiscovery, "discover" | "cached" | "busy" | "provider">;
  limits: Limits;
  /** Dollars per paid search call (OpenAI web search or Brave); tokens are counted separately. */
  searchCallUsd: number;
  providerCallUsd: number;
};

export type BarcodeDeps = {
  lookup: Pick<BarcodeLookup, "lookup" | "cached" | "webEnabled">;
  /** Per-IP limits for new lookups; its budget only gates the paid web search, Open Food Facts stays available. */
  limits: Limits;
  searchCallUsd: number;
};

export type OfferDeps = {
  lookup: Pick<OfferLookup, "find" | "stats">;
  provider?: Pick<PrijsProfeet, "stats">;
  /** Per-IP limits; PrijsProfeet's own limits are kept by the provider for the whole server. */
  limits: Limits;
};

export type StoreImageDeps = {
  lookup: Pick<StoreImageLookup, "find" | "cached" | "stats">;
  /** The offers' per-IP limits; PrijsProfeet's own limits are shared with the offers by the provider. */
  limits: Limits;
};

export type NameImageDeps = {
  lookup: Pick<NameImageLookup, "find" | "cached" | "stats" | "privateLabels">;
  /** The offers' per-IP limits; each source keeps its own server-wide limit. */
  limits: Limits;
  off?: Pick<OffSearch, "stats">;
};

export type IllustrationDeps = {
  illustrator: Pick<Illustrator, "draw" | "lookup" | "stats" | "imageUsd" | "model" | "styleVersion">;
  /** Per-IP limits and the daily budget for generated pictures, separate from recognition. */
  limits: Limits;
};

export type ProductDeps = {
  normalize: (name: string) => Promise<NormalizeResult>;
  candidates: CandidateStore;
  limits: Limits;
  /** Only present when illustrations are on; the route answers 404 otherwise. */
  illustrations?: IllustrationDeps;
  /** Bearer token for the review routes; without one they do not exist. */
  adminToken?: string;
  /** Request counts at or above this are labelled priority in the admin list. */
  catalogPriorityCount?: number;
};

export type SharedListDeps = {
  store: SharedListStore;
  /** Per-IP limits for creating share snapshots (GET is free). */
  limits: Limits;
  /** Public app origin used in returned short links, e.g. https://www.karrie.eu */
  publicOrigin: string;
};

export type AppAuth = {
  /** HMAC key for short-lived app tokens. A boot secret works; a stable env secret survives restarts. */
  secret: string;
  /** When true, paid and quota routes reject calls that do not carry a valid app token. */
  required: boolean;
};

export type AppDeps = {
  allowedOrigins: string[];
  requireOrigin: boolean;
  configured: boolean;
  /** Bearer token for /api/admin/health. Falls back to the candidates admin token. */
  adminToken?: string;
  /** Absent in unit tests, so existing callers keep working without a session. */
  appAuth?: AppAuth;
  /** Per-IP cap for minting app tokens. Falls back to the main limits when omitted. */
  sessionLimits?: Limits;
  model: string;
  limits: Limits;
  recognize: (dataUrl: string, scannedEan?: string) => Promise<RecognizeResult>;
  images?: ImageDeps;
  barcode?: BarcodeDeps;
  offers?: OfferDeps;
  storeImages?: StoreImageDeps;
  nameImages?: NameImageDeps;
  products?: ProductDeps;
  catalog?: Catalog;
  sharedLists?: SharedListDeps;
  healthier?: HealthierDeps;
  voice?: VoiceDeps;
  log: (entry: Record<string, unknown>) => void;
  now?: () => number;
};

export type HealthierDeps = {
  assess: (raw: unknown) => Promise<import("./healthier.js").HealthierResult>;
  limits: Limits;
};

export type VoiceConfigPayload = {
  model: string;
  voice: string;
  language: string;
  instructionVersion: string;
  deliveryVersion: string;
  templateVersion: string;
  cacheNamespace: string;
};

export type VoiceDeps = {
  /** Cache or library only. A hit must not spend the generation quota. */
  lookup?: (request: import("./voice/speak.js").SpeakRequest) => Promise<import("./voice/speak.js").SpeakResult | null>;
  speak: (request: import("./voice/speak.js").SpeakRequest) => Promise<import("./voice/speak.js").SpeakResult>;
  config: () => VoiceConfigPayload;
  limits: Limits;
  stats: () => Record<string, unknown>;
  /** USD per 1M Realtime audio output tokens (text tokens use limits prices). */
  audioOutputUsdPerMTok: number;
};

const ROUTES = [
  "/api/products/recognize-photo",
  "/api/images/discover",
  "/api/images/ean",
  "/api/images/name",
  "/api/products/barcode",
  "/api/products/pack",
  "/api/offers/match",
  "/api/products/normalize",
  "/api/products/illustration",
  "/api/products/healthier-alternative",
];
const ADMIN = "/api/admin/candidates";
const ADMIN_CATALOG = "/api/admin/catalog";
const CATALOG_CHANGES = "/api/catalog/changes";

/** What the app gets back for a typed-in product; the same for a fresh answer and a known candidate. */
function productOf(candidate: Candidate) {
  const { canonicalName, displayName, singularName, pluralName, childFriendlyLabel, category, subcategory, closestDrawing, englishName, visualDescription } =
    candidate;
  return {
    canonicalName,
    displayName,
    singularName,
    pluralName,
    childFriendlyLabel,
    category,
    subcategory,
    closestDrawing,
    ...(englishName && { englishName }),
    ...(visualDescription && { visualDescription }),
  };
}

function sameToken(given: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

const STATUS_BY_CODE: Record<string, number> = {
  refused: 422,
  incomplete: 502,
  malformed: 502,
  timeout: 504,
  busy: 503,
  unavailable: 502,
  rejected: 422,
  misconfigured: 503,
  "rate-limited": 429,
  "daily-limit": 429,
  budget: 429,
  "in-flight": 429,
  "not-a-product": 422,
};

class BodyTooLarge extends Error {}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers["content-length"] ?? 0);
    if (declared > MAX_BODY_BYTES) {
      reject(new BodyTooLarge());
      req.resume();
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new BodyTooLarge());
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** Hide secret share tokens in ordinary request logs. */
export { clientIp } from "./clientIp.js";

export function sanitizeLogPath(pathname: string): string {
  if (pathname.startsWith("/api/lists/share/") && pathname.length > "/api/lists/share/".length) {
    return "/api/lists/share/:id";
  }
  if (/^\/l\/[A-Za-z0-9_-]{16,64}\/?$/.test(pathname)) return "/l/:id";
  return pathname;
}

export function createHandler(deps: AppDeps) {
  const now = deps.now ?? Date.now;
  const inFlight = new Set<string>();
  /** Why picture leads failed, by type only; shown on /api/health so a blocked host is visible without logs. */
  const imageFailures: Record<string, number> = {};
  const imageOutcomes: Record<string, number> = {};
  const barcodeFailures: Record<string, number> = {};
  const barcodeOutcomes: Record<string, number> = {};
  const offerOutcomes: Record<string, number> = {};
  const storeImageOutcomes: Record<string, number> = {};
  const nameImageOutcomes: Record<string, number> = {};
  const productOutcomes: Record<string, number> = {};
  const illustrationOutcomes: Record<string, number> = {};
  const count = (into: Record<string, number>, key: string) => (into[key] = (into[key] ?? 0) + 1);
  const sessionLimits = deps.sessionLimits;

  return async function handle(req: IncomingMessage, res: ServerResponse) {
    const id = randomUUID().slice(0, 8);
    const started = now();
    let payer: { ip: string; installId?: string } = { ip: "unknown" };
    const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
    const allowed = origin !== undefined && deps.allowedOrigins.includes(origin);
    const url = new URL(req.url ?? "/", "http://localhost");
    const entry: Record<string, unknown> = { id, method: req.method, path: sanitizeLogPath(url.pathname) };

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (allowed) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }

    function send(status: number, body: unknown) {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
      deps.log({ ...entry, status, ms: now() - started });
    }

    if (req.method === "OPTIONS") {
      if (!allowed) return send(403, { status: "error", code: "origin" });
      res.setHeader("Access-Control-Allow-Methods", "GET, POST");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Max-Age", "600");
      res.writeHead(204);
      res.end();
      return;
    }

    if (url.pathname === "/api/health" && req.method === "GET") {
      return send(200, { status: "ok" });
    }

    if (url.pathname === "/api/admin/health" && req.method === "GET") return adminHealth();
    if (url.pathname === "/api/session" && req.method === "POST") return issueSession();

    function healthReport() {
      return {
        status: "ok",
        configured: deps.configured,
        model: deps.model,
        stats: deps.limits.stats(),
        images: deps.images ? { provider: deps.images.discovery.provider, stats: deps.images.limits.stats(), outcomes: imageOutcomes, failures: imageFailures } : undefined,
        barcode: deps.barcode ? { webSearch: deps.barcode.lookup.webEnabled, stats: deps.barcode.limits.stats(), outcomes: barcodeOutcomes, failures: barcodeFailures } : undefined,
        offers: deps.offers
          ? { stats: deps.offers.limits.stats(), cache: deps.offers.lookup.stats(), provider: deps.offers.provider?.stats(), outcomes: offerOutcomes }
          : undefined,
        storeImages: deps.storeImages ? { stats: deps.storeImages.limits.stats(), cache: deps.storeImages.lookup.stats(), outcomes: storeImageOutcomes } : undefined,
        nameImages: deps.nameImages
          ? { stats: deps.nameImages.limits.stats(), cache: deps.nameImages.lookup.stats(), off: deps.nameImages.off?.stats(), outcomes: nameImageOutcomes }
          : undefined,
        products: deps.products
          ? {
              stats: deps.products.limits.stats(),
              candidates: deps.products.candidates.stats(),
              outcomes: productOutcomes,
              illustrations: deps.products.illustrations
                ? {
                    enabled: true,
                    model: deps.products.illustrations.illustrator.model,
                    stats: deps.products.illustrations.limits.stats(),
                    cache: deps.products.illustrations.illustrator.stats(),
                    outcomes: illustrationOutcomes,
                  }
                : { enabled: false },
            }
          : undefined,
        catalog: deps.catalog?.stats(),
        sharedLists: deps.sharedLists
          ? { enabled: deps.sharedLists.store.enabled, stats: deps.sharedLists.limits.stats(), outcomes: deps.sharedLists.store.stats() }
          : { enabled: false },
        healthier: deps.healthier ? { enabled: true, stats: deps.healthier.limits.stats() } : { enabled: false },
        voice: deps.voice ? { enabled: true, stats: deps.voice.limits.stats(), cache: deps.voice.stats() } : { enabled: false },
      };
    }

    function adminSecret(): string | undefined {
      return deps.adminToken || deps.products?.adminToken;
    }

    function presentedBearer(): string {
      return String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    }

    function adminHealth() {
      const token = adminSecret();
      const given = presentedBearer();
      if (!token || !given || !sameToken(given, token)) return send(404, { status: "error", code: "not-found" });
      return send(200, healthReport());
    }

    /** Paid routes. Tests omit appAuth, so they stay on origin checks alone. */
    function allowPaid(): { ip: string; installId?: string } | undefined {
      const ip = clientIp(req);
      if (!deps.appAuth?.required) return { ip };
      const verified = verifyAppToken(deps.appAuth.secret, presentedBearer(), now());
      if (!verified) {
        send(401, { status: "error", code: "session" });
        return undefined;
      }
      return { ip, installId: verified.installId };
    }

    async function reserve(limits: Limits, who: { ip: string; installId?: string }): Promise<Denial | "unavailable" | null> {
      const denial = limits.admit(who.ip, who.installId);
      if (denial) return denial;
      try {
        await limits.commit();
        return null;
      } catch {
        return "unavailable";
      }
    }

    async function remember(limits: Limits, outcome: Parameters<Limits["record"]>[0]) {
      limits.record(outcome);
      try {
        await limits.commit();
      } catch {
        deps.log({ event: "usage-commit-failed" });
      }
    }

    function deny(denial: Denial | "unavailable") {
      if (denial === "unavailable") return send(503, { status: "error", code: "unavailable" });
      return send(STATUS_BY_CODE[denial], { status: "error", code: denial });
    }

    async function issueSession() {
      if (!deps.appAuth) return send(404, { status: "error", code: "not-found" });
      if (origin !== undefined ? !allowed : deps.requireOrigin) return send(403, { status: "error", code: "origin" });
      if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return send(415, { status: "error", code: "unsupported-type" });
      let raw: string;
      try {
        raw = await readBody(req);
      } catch (error) {
        if (error instanceof BodyTooLarge) return send(413, { status: "error", code: "too-large" });
        return send(400, { status: "error", code: "bad-request" });
      }
      let body: unknown;
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch {
        return send(400, { status: "error", code: "bad-request" });
      }
      const requested = body && typeof body === "object" && typeof (body as { installId?: unknown }).installId === "string" ? (body as { installId: string }).installId : "";
      const install = isInstallId(requested) ? requested : newInstallId();
      const limiter = sessionLimits ?? deps.limits;
      const ip = clientIp(req);
      const denial = await reserve(limiter, { ip });
      if (denial) return deny(denial);
      const signed = signAppToken(deps.appAuth.secret, install, now());
      await remember(limiter, { ok: true, latencyMs: now() - started });
      return send(200, { status: "ok", token: signed.token, expiresAt: new Date(signed.expiresAt).toISOString(), installId: install });
    }

    if (url.pathname === "/api/voice/speak" && req.method === "POST") {
      const who = allowPaid();
      if (!who) return;
      payer = who;
      return speakVoice();
    }
    if (url.pathname === "/api/voice/config" && req.method === "GET") return voiceConfig();

    if (url.pathname === "/api/lists/share" && req.method === "POST") {
      const who = allowPaid();
      if (!who) return;
      payer = who;
      return createSharedList();
    }
    if (url.pathname.startsWith("/api/lists/share/") && req.method === "GET") return readSharedList();
    if (/^\/l\/[A-Za-z0-9_-]{16,64}\/?$/.test(url.pathname) && req.method === "GET") return previewSharedList();
    if (url.pathname === CATALOG_CHANGES && req.method === "GET") return catalogChanges();
    if (url.pathname === ADMIN || url.pathname.startsWith(`${ADMIN}/`)) return admin();
    if (url.pathname === ADMIN_CATALOG || url.pathname.startsWith(`${ADMIN_CATALOG}/`)) return adminCatalog();
    if (url.pathname === "/api/products/illustration" && req.method === "GET") return serveIllustration();
    if (url.pathname === "/api/products/illustration" && !deps.products?.illustrations) return send(404, { status: "error", code: "not-found" });
    if (!ROUTES.includes(url.pathname)) return send(404, { status: "error", code: "not-found" });
    if (req.method !== "POST") return send(405, { status: "error", code: "method" });
    if (origin !== undefined ? !allowed : deps.requireOrigin) return send(403, { status: "error", code: "origin" });
    const who = allowPaid();
    if (!who) return;
    payer = who;
    if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return send(415, { status: "error", code: "unsupported-type" });

    let raw: string;
    try {
      raw = await readBody(req);
    } catch (error) {
      if (error instanceof BodyTooLarge) return send(413, { status: "error", code: "too-large" });
      return send(400, { status: "error", code: "bad-request" });
    }
    entry.bytes = raw.length;

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return send(400, { status: "error", code: "bad-request" });
    }
    if (url.pathname === "/api/images/discover") return discoverImages(body);
    if (url.pathname === "/api/images/ean") return storeImage(body);
    if (url.pathname === "/api/images/name") return nameImage(body);
    if (url.pathname === "/api/products/barcode") return lookupBarcode(body);
    if (url.pathname === "/api/products/pack") return recordPack(body);
    if (url.pathname === "/api/offers/match") return matchOffer(body);
    if (url.pathname === "/api/products/normalize") return normalizeTyped(body);
    if (url.pathname === "/api/products/illustration") return illustrate(body);
    if (url.pathname === "/api/products/healthier-alternative") return assessHealthier(body);

    const image = checkImage(body);
    if (!image.ok) return send(image.status, { status: "error", code: image.code });
    if (!deps.configured) return send(503, { status: "error", code: "misconfigured" });

    const ip = payer.ip;
    if (inFlight.has(ip)) return send(429, { status: "error", code: "in-flight" });
    const denial = await reserve(deps.limits, payer);
    if (denial) return deny(denial);

    inFlight.add(ip);
    const callStarted = now();
    try {
      const result = await deps.recognize(image.dataUrl, canonicalEan((body as { scannedEan?: unknown }).scannedEan) ?? undefined);
      const openaiMs = now() - callStarted;
      await remember(deps.limits, { ok: result.ok, latencyMs: openaiMs, usage: result.usage });
      Object.assign(entry, { model: deps.model, openaiMs, usage: result.usage, code: result.ok ? undefined : result.code });
      if (!result.ok) return send(STATUS_BY_CODE[result.code] ?? 502, { status: "error", code: result.code });

      const enrichStarted = now();
      const enrichment = await enrichCandidates(result.candidates, deps.nameImages?.lookup);
      const product = primaryProduct(result.product, enrichment.candidates, result.needsSelection);
      Object.assign(entry, {
        recognitionOutcome: result.recognitionOutcome,
        needsSelection: result.needsSelection,
        candidateCount: enrichment.candidates.length,
        identityLookups: enrichment.lookups,
        identityFailures: enrichment.failures,
        identityCacheHits: enrichment.cacheHits,
        identityMs: now() - enrichStarted,
      });
      return send(200, {
        status: "ok",
        product,
        recognitionOutcome: result.recognitionOutcome,
        needsSelection: result.needsSelection,
        ...(result.selectionReason && { selectionReason: result.selectionReason }),
        candidates: enrichment.candidates,
      });
    } finally {
      inFlight.delete(ip);
    }

    /** Cached answers are free and skip the limits; new searches are rate limited, budgeted and capped in number. */
    async function discoverImages(body: unknown) {
      const images = deps.images;
      if (!deps.configured || !images) return send(503, { status: "error", code: "misconfigured" });
      const request = ImageRequestSchema.safeParse(body);
      if (!request.success) return send(400, { status: "error", code: "bad-request" });
      const { identity, refresh } = request.data;
      entry.generic = identity.generic;

      const hit = refresh ? null : images.discovery.cached(identity);
      if (hit) {
        entry.cached = true;
        return send(200, { status: "ok", discovery: hit });
      }
      if (images.discovery.busy()) return send(503, { status: "error", code: "busy" });
      const denial = await reserve(images.limits, payer);
      if (denial) return deny(denial);

      const callStarted = now();
      const result = await images.discovery.discover(identity, { refresh });
      const latencyMs = now() - callStarted;
      const extraUsd = result.searchCalls * images.searchCallUsd + result.providerCalls * images.providerCallUsd;
      await remember(images.limits, { ok: result.ok, latencyMs, usage: result.usage, extraUsd });
      Object.assign(entry, { provider: images.discovery.provider, openaiMs: latencyMs, usage: result.usage, searchCalls: result.searchCalls, cached: result.ok ? result.cached : undefined });
      for (const failure of (result as { failures?: string[] }).failures ?? []) imageFailures[failure] = (imageFailures[failure] ?? 0) + 1;
      const outcome = result.ok ? `${identity.generic ? "generic" : "branded"}-${result.discovery.status}` : `error-${result.code}`;
      imageOutcomes[outcome] = (imageOutcomes[outcome] ?? 0) + 1;
      if (!result.ok) return send(STATUS_BY_CODE[result.code] ?? 502, { status: "error", code: result.code });
      entry.found = result.discovery.status;
      return send(200, { status: "ok", discovery: result.discovery, selectedData: result.selectedData });
    }

    /** Only the barcode number arrives here; it goes to Open Food Facts and, if needed, one web search. */
    async function lookupBarcode(body: unknown) {
      const barcode = deps.barcode;
      if (!barcode) return send(503, { status: "error", code: "misconfigured" });
      const request = BarcodeRequestSchema.safeParse(body);
      const ean = request.success ? canonicalEan(request.data.ean) : null;
      if (!ean) return send(400, { status: "error", code: "bad-request" });

      const reply = (result: LookupResult) => {
        if (!result.ok) return send(502, { status: "error", code: result.code });
        entry.found = result.answer.status;
        return send(200, { status: "ok", answer: result.answer, lookupSource: result.lookupSource });
      };
      const hit = barcode.lookup.cached(ean);
      if (hit) {
        entry.cached = true;
        return reply(hit);
      }
      const denial = await reserve(barcode.limits, payer);
      if (denial && denial !== "budget") return deny(denial);

      const callStarted = now();
      const result = await barcode.lookup.lookup(ean, { allowWeb: !denial });
      const latencyMs = now() - callStarted;
      if (!denial) await remember(barcode.limits, { ok: result.ok, latencyMs, usage: result.ok ? result.usage : undefined, extraUsd: result.ok ? result.searchCalls * barcode.searchCallUsd : 0 });
      Object.assign(entry, { lookupMs: latencyMs, searchCalls: result.ok ? result.searchCalls : undefined });
      for (const failure of result.failures) count(barcodeFailures, failure);
      count(barcodeOutcomes, result.ok ? result.answer.status : `error-${result.code}`);
      return reply(result);
    }

    /** Only the barcode goes to PrijsProfeet. The answer is a link to the retailer's photo, never the photo itself. */
    async function storeImage(body: unknown) {
      const images = deps.storeImages;
      if (!images) return send(503, { status: "error", code: "misconfigured" });
      const request = BarcodeRequestSchema.safeParse(body);
      const ean = request.success ? canonicalEan(request.data.ean) : null;
      const prefer = request.success ? request.data.retailer : undefined;
      if (!ean) return send(400, { status: "error", code: "bad-request" });

      const reply = (result: StoreImageResult) => {
        if (!result.ok) {
          count(storeImageOutcomes, `error-${result.code}`);
          return send(result.code === "limit" ? 429 : 502, { status: "error", code: result.code === "limit" ? "rate-limited" : "unavailable" });
        }
        entry.found = result.image ? "found" : "none";
        count(storeImageOutcomes, result.image ? `found-${result.image.retailer}` : "none");
        return send(200, { status: "ok", image: result.image });
      };
      const hit = images.lookup.cached(ean, prefer);
      if (hit) {
        entry.cached = true;
        return reply(hit);
      }
      const denial = await reserve(images.limits, payer);
      if (denial) return deny(denial);
      const callStarted = now();
      const result = await images.lookup.find(ean, prefer);
      await remember(images.limits, { ok: result.ok, latencyMs: now() - callStarted });
      entry.lookupMs = now() - callStarted;
      return reply(result);
    }

    /** Anonymous pack-size confirmation for a GTIN; never moves the shared variant on its own. */
    async function recordPack(body: unknown) {
      if (!deps.catalog?.enabled) return send(503, { status: "error", code: "misconfigured" });
      const request = PackRequestSchema.safeParse(body);
      const ean = request.success ? canonicalEan(request.data.ean) : null;
      const quantity = request.success ? request.data.quantity.trim() : "";
      if (!ean || quantity.length < 1 || quantity.length > 24) return send(400, { status: "error", code: "bad-request" });
      const denial = await reserve(deps.limits, payer);
      if (denial) return deny(denial);
      const pack = await deps.catalog.recordParentPack({ ean, quantity });
      await remember(deps.limits, { ok: Boolean(pack), latencyMs: 0 });
      return pack ? send(200, { status: "ok", pack }) : send(502, { status: "error", code: "unavailable" });
    }

    /**
     * Only the typed product name goes to PrijsProfeet and Open Food Facts. The answer holds links and attribution;
     * a name match never gives the item a barcode. Each answer also counts the product as a candidate.
     */
    async function nameImage(body: unknown) {
      const images = deps.nameImages;
      if (!images) return send(503, { status: "error", code: "misconfigured" });
      const request = NameRequestSchema.safeParse(body);
      if (!request.success) return send(400, { status: "error", code: "bad-request" });
      const parsed = parseName(request.data.name);
      if (!parsed) return send(422, { status: "error", code: "not-a-product" });
      const ip = payer.ip;
      const purpose = request.data.purpose;
      const retailer = request.data.retailer;

      const reply = (result: NameImageResult, recordCandidate: boolean) => {
        if (!result.ok) {
          count(nameImageOutcomes, `error-${result.code}`);
          return send(result.code === "limit" ? 429 : 502, { status: "error", code: result.code === "limit" ? "rate-limited" : "unavailable" });
        }
        const { answer } = result;
        count(nameImageOutcomes, `${answer.classification}-${answer.match ? answer.match.source : "none"}`);
        entry.found = answer.match ? answer.match.source : answer.classification;
        if (recordCandidate) {
          deps.products?.candidates.recordName(
            {
              base: parsed.base,
              classification: answer.classification,
              brand: answer.brand,
              variant: answer.variant,
              packaging: packagingLabel(parsed),
              category: answer.category,
              prijsprofeetMatch: answer.searched.prijsprofeet === "match",
              offMatch: answer.searched.off === "match",
              imageAvailable: Boolean(answer.match),
            },
            ip,
          );
        }
        return send(200, { status: "ok", result: answer });
      };

      if (purpose === "private-label" && retailer) {
        const denial = await reserve(images.limits, payer);
        if (denial) return deny(denial);
        const callStarted = now();
        const result = await images.lookup.privateLabels(parsed.name, retailer);
        if (result.ok && result.cached) entry.cached = true;
        await remember(images.limits, { ok: result.ok, latencyMs: now() - callStarted });
        entry.lookupMs = now() - callStarted;
        return reply(result, false);
      }

      const hit = images.lookup.cached(parsed.name);
      if (hit && !retailer) {
        entry.cached = true;
        return reply(hit, true);
      }
      const denial = await reserve(images.limits, payer);
      if (denial) return deny(denial);
      const callStarted = now();
      const result = await images.lookup.find(parsed.name, { retailer });
      if (result.ok && result.cached) entry.cached = true;
      await remember(images.limits, { ok: result.ok, latencyMs: now() - callStarted });
      entry.lookupMs = now() - callStarted;
      return reply(result, true);
    }

    /** Only the product's name, kind and barcode go to PrijsProfeet; nothing about the family. */
    async function matchOffer(body: unknown) {
      const offers = deps.offers;
      if (!offers) return send(503, { status: "error", code: "misconfigured" });
      const request = OfferRequestSchema.safeParse(body);
      if (!request.success) return send(400, { status: "error", code: "bad-request" });
      const { retailer, product } = request.data;
      const ean = product.ean ? canonicalEan(product.ean) : null;
      if (product.ean && !ean) return send(400, { status: "error", code: "bad-request" });

      const denial = await reserve(offers.limits, payer);
      if (denial) return deny(denial);
      const callStarted = now();
      const result = await offers.lookup.find({ ...product, ean: ean ?? undefined }, retailer);
      await remember(offers.limits, { ok: result.ok, latencyMs: now() - callStarted });
      Object.assign(entry, { retailer, generic: product.generic, lookupMs: now() - callStarted });
      if (!result.ok) {
        count(offerOutcomes, `error-${result.code}`);
        return send(result.code === "limit" ? 429 : 502, { status: "error", code: result.code === "limit" ? "rate-limited" : "unavailable" });
      }
      count(offerOutcomes, `${retailer}-${result.match.matchType}`);
      entry.found = result.match.matchType;
      return send(200, { status: "ok", match: result.match, fetchedAt: new Date(now()).toISOString() });
    }

    /** One product name the parent typed, nothing else from the list. A known candidate answers without OpenAI. */
    async function normalizeTyped(body: unknown) {
      const products = deps.products;
      if (!products) return send(503, { status: "error", code: "misconfigured" });
      const request = NormalizeRequestSchema.safeParse(body);
      if (!request.success) return send(400, { status: "error", code: "bad-request" });
      const name = parseName(request.data.name)?.base;
      if (!name) {
        count(productOutcomes, "refused-input");
        return send(422, { status: "error", code: "not-a-product" });
      }
      const ip = payer.ip;
      const illustrations = Boolean(products.illustrations);
      const known = products.candidates.find(name);
      if (known) {
        entry.cached = true;
        if (known.approvalStatus === "rejected") {
          count(productOutcomes, "known-rejected");
          return send(422, { status: "error", code: "not-a-product" });
        }
        products.candidates.seen(known, ip);
        count(productOutcomes, "known");
        return send(200, { status: "ok", product: productOf(known), illustrations });
      }
      if (!deps.configured) return send(503, { status: "error", code: "misconfigured" });
      const denial = await reserve(products.limits, payer);
      if (denial) return deny(denial);

      const callStarted = now();
      const result = await products.normalize(name);
      const latencyMs = now() - callStarted;
      await remember(products.limits, { ok: result.ok, latencyMs, usage: result.usage });
      Object.assign(entry, { model: deps.model, openaiMs: latencyMs, usage: result.usage, code: result.ok ? undefined : result.code });
      count(productOutcomes, result.ok ? "normalized" : result.brand ? "brand" : `error-${result.code}`);
      if (!result.ok) {
        if (result.brand) products.candidates.recordBrand(name, ip);
        return send(STATUS_BY_CODE[result.code] ?? 502, { status: "error", code: result.code, ...(result.brand && { reason: "brand" }) });
      }
      const candidate = products.candidates.record(result.product, name, request.data.createdFrom ?? "search", ip);
      return send(200, { status: "ok", product: candidate ? productOf(candidate) : result.product, illustrations: illustrations && Boolean(candidate) });
    }

    function illustrationCacheHeaders(etag: string, versioned: boolean) {
      res.setHeader("Cache-Control", versioned ? "public, max-age=31536000, immutable" : "public, max-age=86400");
      res.setHeader("ETag", etag);
    }

    /** Public GET of a stored icon, so browsers and the app can cache it. Generation stays on POST. */
    async function serveIllustration() {
      const products = deps.products;
      if (!products?.illustrations) return send(404, { status: "error", code: "not-found" });
      const name = parseName(url.searchParams.get("name") ?? url.searchParams.get("key") ?? "")?.base;
      const candidate = name ? products.candidates.find(name) : null;
      if (!candidate || candidate.approvalStatus === "rejected") return send(404, { status: "error", code: "unknown" });
      const hit = await products.illustrations.illustrator.lookup(candidate);
      if (!hit) return send(404, { status: "error", code: "unknown" });
      const versioned = url.searchParams.get("v") === products.illustrations.illustrator.styleVersion;
      illustrationCacheHeaders(hit.etag, versioned);
      if (req.headers["if-none-match"] === hit.etag) {
        res.writeHead(304);
        res.end();
        deps.log({ ...entry, status: 304, ms: now() - started });
        return;
      }
      res.writeHead(200, { "Content-Type": hit.contentType });
      res.end(hit.bytes);
      deps.log({ ...entry, status: 200, ms: now() - started, cached: true });
    }

    /** Draws only a known candidate, never a free prompt; one picture per candidate, shared by every device. */
    async function illustrate(body: unknown) {
      const products = deps.products!;
      const drawing = products.illustrations!;
      if (!deps.configured) return send(503, { status: "error", code: "misconfigured" });
      const request = IllustrationRequestSchema.safeParse(body);
      if (!request.success) return send(400, { status: "error", code: "bad-request" });
      const name = parseName(request.data.name)?.base;
      const candidate = name ? products.candidates.find(name) : null;
      if (!candidate || candidate.approvalStatus === "rejected") return send(404, { status: "error", code: "unknown" });
      if (candidate.closestDrawing) return send(404, { status: "error", code: "unknown" });
      const hit = await drawing.illustrator.lookup(candidate);
      if (hit) {
        entry.cached = true;
        count(illustrationOutcomes, "cached");
        illustrationCacheHeaders(hit.etag, false);
        return send(200, { status: "ok", image: hit.dataUrl, contentType: hit.contentType, key: hit.productKey });
      }
      const denial = await reserve(drawing.limits, payer);
      if (denial) return deny(denial);
      const callStarted = now();
      const result = await drawing.illustrator.draw(candidate);
      const fresh = result.ok && !result.cached;
      await remember(drawing.limits, { ok: result.ok, latencyMs: now() - callStarted, extraUsd: fresh ? drawing.illustrator.imageUsd : 0 });
      Object.assign(entry, { imageMs: now() - callStarted, code: result.ok ? undefined : result.code });
      count(illustrationOutcomes, result.ok ? (result.cached ? "cached" : "generated") : `error-${result.code}`);
      if (!result.ok) return send(STATUS_BY_CODE[result.code] ?? 502, { status: "error", code: result.code });
      products.candidates.setIllustration(candidate.candidateId, `pg:${result.image.productKey}`);
      illustrationCacheHeaders(result.image.etag, false);
      return send(200, { status: "ok", image: result.image.dataUrl, contentType: result.image.contentType, key: result.image.productKey });
    }

    /** Manual review: list candidates and approve or reject them. Without a configured token these routes do not exist. */
    async function admin() {
      const token = deps.products?.adminToken;
      const given = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
      if (!token || !given || !sameToken(given, token)) return send(404, { status: "error", code: "not-found" });
      const candidates = deps.products!.candidates;
      const priorityAt = deps.products!.catalogPriorityCount ?? 5;
      if (url.pathname === ADMIN && req.method === "GET") {
        const status = url.searchParams.get("status");
        if (status && !APPROVAL.includes(status as never)) return send(400, { status: "error", code: "bad-request" });
        const list = candidates.list((status as Candidate["approvalStatus"]) || undefined).map((candidate) => ({
          ...candidate,
          /** Request counts, not verified unique users. */
          priority: candidate.usageCount >= priorityAt,
        }));
        return send(200, { status: "ok", candidates: list });
      }
      const id = url.pathname.slice(ADMIN.length + 1);
      if (!id || id.includes("/") || req.method !== "POST") return send(405, { status: "error", code: "method" });
      let review: z.infer<typeof ReviewSchema>;
      try {
        const parsed = ReviewSchema.safeParse(JSON.parse(await readBody(req)));
        if (!parsed.success) return send(400, { status: "error", code: "bad-request" });
        review = parsed.data;
      } catch {
        return send(400, { status: "error", code: "bad-request" });
      }
      const updated = candidates.review(id, review.approvalStatus);
      if (!updated) return send(404, { status: "error", code: "unknown" });
      let catalogProductId: string | undefined;
      if (review.approvalStatus === "approved" && deps.catalog?.enabled) {
        const linked = await deps.catalog.approveCandidate(updated);
        catalogProductId = linked?.productId;
      }
      return send(200, { status: "ok", candidate: updated, ...(catalogProductId && { catalogProductId }) });
    }

    /** Promote, illustrate or deprecate a shared catalog product. Same bearer token as candidate review. */
    async function adminCatalog() {
      const token = deps.products?.adminToken;
      const given = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
      if (!token || !given || !sameToken(given, token) || !deps.catalog?.enabled) return send(404, { status: "error", code: "not-found" });
      const id = url.pathname.slice(ADMIN_CATALOG.length + 1);
      if (!id || id.includes("/") || req.method !== "POST") return send(405, { status: "error", code: "method" });
      let body: z.infer<typeof CatalogAdminSchema>;
      try {
        const parsed = CatalogAdminSchema.safeParse(JSON.parse(await readBody(req)));
        if (!parsed.success) return send(400, { status: "error", code: "bad-request" });
        body = parsed.data;
      } catch {
        return send(400, { status: "error", code: "bad-request" });
      }
      const ok = await deps.catalog.setDefault({ id, ...body });
      return ok ? send(200, { status: "ok" }) : send(404, { status: "error", code: "unknown" });
    }

    /** Incremental shared-catalog sync for devices. Metadata only; no facts or personal data. */
    async function catalogChanges() {
      if (!deps.catalog?.enabled) return send(200, { status: "ok", products: [], next: null });
      const since = url.searchParams.get("since");
      if (since && Number.isNaN(Date.parse(since))) return send(400, { status: "error", code: "bad-request" });
      const limit = Math.min(Number(url.searchParams.get("limit") ?? 200) || 200, 200);
      const page = await deps.catalog.changesSince(since, limit);
      res.setHeader("Cache-Control", "public, max-age=300");
      return send(200, { status: "ok", products: page.products, next: page.next });
    }

    async function assessHealthier(body: unknown) {
      if (!deps.healthier) return send(503, { status: "error", code: "unavailable" });
      if (!deps.configured) return send(503, { status: "error", code: "misconfigured" });
      const denial = await reserve(deps.healthier.limits, payer);
      if (denial) return deny(denial);
      const callStarted = now();
      const result = await deps.healthier.assess(body);
      const latencyMs = now() - callStarted;
      await remember(deps.healthier.limits, { ok: result.ok, latencyMs, usage: result.ok ? result.usage : result.usage });
      Object.assign(entry, { openaiMs: latencyMs, usage: result.ok ? result.usage : result.usage, cached: result.ok ? result.cached : undefined, code: result.ok ? undefined : result.code });
      if (!result.ok) {
        if (result.code === "insufficient-data" || result.code === "invalid") {
          return send(422, { status: "error", code: result.code });
        }
        return send(STATUS_BY_CODE[result.code] ?? 502, { status: "error", code: result.code });
      }
      return send(200, { status: "ok", alternative: result.alternative, cached: result.cached });
    }

    /** Public voice cache identity — clients build Cache API keys from this. */
    async function voiceConfig() {
      if (origin !== undefined ? !allowed : deps.requireOrigin) return send(403, { status: "error", code: "origin" });
      if (!deps.voice) return send(503, { status: "error", code: "unavailable" });
      return send(200, { status: "ok", ...deps.voice.config() });
    }

    /** Short AI voice clips for shopping guidance. Allowlisted text only; never free-form TTS. */
    async function speakVoice() {
      if (origin !== undefined ? !allowed : deps.requireOrigin) return send(403, { status: "error", code: "origin" });
      if (!deps.voice) return send(503, { status: "error", code: "unavailable" });
      if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) {
        return send(415, { status: "error", code: "unsupported-type" });
      }
      let raw: string;
      try {
        raw = await readBody(req);
      } catch (error) {
        if (error instanceof BodyTooLarge) return send(413, { status: "error", code: "too-large" });
        return send(400, { status: "error", code: "bad-request" });
      }
      entry.bytes = raw.length;
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        return send(400, { status: "error", code: "bad-request" });
      }
      const event = (body as { event?: unknown })?.event;
      const text = typeof (body as { text?: unknown })?.text === "string" ? (body as { text: string }).text : "";
      const priorityRaw = (body as { priority?: unknown })?.priority;
      const priority: SpeakRequest["priority"] =
        priorityRaw === "background" || priorityRaw === "interactive" ? priorityRaw : "interactive";
      if (!isVoiceEvent(event) || !text) return send(422, { status: "error", code: "invalid" });

      const request: SpeakRequest = { event, text, priority };
      const cached = await deps.voice.lookup?.(request);
      if (cached?.ok) {
        Object.assign(entry, {
          voiceEvent: event,
          voicePriority: priority,
          voiceCacheHit: true,
          voiceLibraryHit: cached.libraryHit,
        });
        return sendVoiceAudio(cached);
      }
      if (cached && !cached.ok && cached.code === "invalid") return send(422, { status: "error", code: "invalid" });

      const generateHeader = req.headers["x-voice-generate"];
      const cacheOnly = generateHeader === "0" || (Array.isArray(generateHeader) && generateHeader.includes("0"));
      if (cacheOnly) return send(429, { status: "error", code: "device-limit" });

      const denial = await reserve(deps.voice.limits, payer);
      if (denial) return deny(denial);

      const callStarted = now();
      const result = await deps.voice.speak(request);
      const latencyMs = now() - callStarted;
      Object.assign(entry, {
        voiceEvent: event,
        voicePriority: priority,
        voiceCacheHit: result.ok ? result.cacheHit : undefined,
        voiceLibraryHit: result.ok ? result.libraryHit : undefined,
        openaiMs: latencyMs,
        code: result.ok ? undefined : result.code,
        ...(!result.ok && result.error ? { voiceError: result.error } : {}),
      });

      if (!result.ok) {
        await remember(deps.voice.limits, { ok: false, latencyMs });
        if (result.code === "invalid") return send(422, { status: "error", code: "invalid" });
        if (result.code === "misconfigured") return send(503, { status: "error", code: "misconfigured" });
        // voiceError stays in structured log via `entry`; not returned to clients.
        return send(502, { status: "error", code: "upstream" });
      }

      const usage = result.cacheHit ? undefined : result.usage;
      const audioTokens = usage?.audioOutputTokens ?? 0;
      const audioExtra =
        !result.cacheHit && audioTokens > 0 ? (audioTokens * deps.voice.audioOutputUsdPerMTok) / 1_000_000 : 0;
      await remember(deps.voice.limits, {
        ok: true,
        latencyMs,
        usage: usage
          ? {
              inputTokens: usage.inputTokens,
              cachedInputTokens: usage.cachedInputTokens,
              // Text output tokens only — audio billed via extraUsd.
              outputTokens: Math.max(0, usage.outputTokens - audioTokens),
            }
          : undefined,
        extraUsd: audioExtra,
      });

      return sendVoiceAudio(result);
    }

    function sendVoiceAudio(result: Extract<import("./voice/speak.js").SpeakResult, { ok: true }>) {
      const cfg = deps.voice!.config();
      res.writeHead(200, {
        "Content-Type": result.entry.contentType,
        "Cache-Control": "public, max-age=604800",
        "X-Voice-Cache": result.cacheHit ? "hit" : "miss",
        "X-Voice-Model": result.entry.model,
        "X-Voice-Voice": result.entry.voice,
        "X-Voice-Instruction": cfg.instructionVersion,
        "X-Voice-Delivery": cfg.deliveryVersion,
        "X-Voice-Template": cfg.templateVersion,
        "X-Voice-Namespace": cfg.cacheNamespace,
      });
      res.end(result.entry.audio);
      deps.log({ ...entry, status: 200, ms: now() - started });
    }

    async function createSharedList() {
      if (origin !== undefined ? !allowed : deps.requireOrigin) return send(403, { status: "error", code: "origin" });
      if (!deps.sharedLists) return send(503, { status: "error", code: "unavailable" });
      if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) {
        return send(415, { status: "error", code: "unsupported-type" });
      }
      let raw: string;
      try {
        raw = await readBody(req);
      } catch (error) {
        if (error instanceof BodyTooLarge) return send(413, { status: "error", code: "too-large" });
        return send(400, { status: "error", code: "bad-request" });
      }
      entry.bytes = raw.length;
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        return send(400, { status: "error", code: "bad-request" });
      }
      const denial = await reserve(deps.sharedLists.limits, payer);
      if (denial) return deny(denial);
      const result = await deps.sharedLists.store.create(body);
      if (!result.ok) {
        await remember(deps.sharedLists.limits, { ok: false, latencyMs: now() - started });
        if (result.code === "unavailable") return send(503, { status: "error", code: "unavailable" });
        if (result.code === "empty") return send(422, { status: "error", code: "empty" });
        if (result.code === "too-many") return send(422, { status: "error", code: "too-many" });
        return send(422, { status: "error", code: "invalid" });
      }
      await remember(deps.sharedLists.limits, { ok: true, latencyMs: now() - started });
      const originBase = deps.sharedLists.publicOrigin.replace(/\/$/, "");
      return send(200, {
        status: "ok",
        id: result.id,
        url: `${originBase}/s/${result.id}`,
        expiresAt: result.expiresAt,
      });
    }

    async function readSharedList() {
      if (origin !== undefined ? !allowed : deps.requireOrigin) return send(403, { status: "error", code: "origin" });
      if (!deps.sharedLists) return send(503, { status: "error", code: "unavailable" });
      const id = url.pathname.slice("/api/lists/share/".length);
      const result = await deps.sharedLists.store.get(id);
      if (result.ok) return send(200, { status: "ok", list: result.list });
      if (result.code === "expired") return send(410, { status: "error", code: "expired" });
      if (result.code === "unavailable") return send(503, { status: "error", code: "unavailable" });
      return send(404, { status: "error", code: "not-found" });
    }

    /** Open Graph HTML for crawlers; no Origin check (WhatsApp does not send one). */
    async function previewSharedList() {
      if (!deps.sharedLists) {
        res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
        res.end("unavailable");
        return;
      }
      const id = url.pathname.match(/^\/l\/([A-Za-z0-9_-]{16,64})\/?$/)?.[1];
      if (!id) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("not found");
        return;
      }
      const result = await deps.sharedLists.store.get(id);
      if (!result.ok) {
        const status = result.code === "expired" ? 410 : result.code === "unavailable" ? 503 : 404;
        res.writeHead(status, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
        res.end(result.code);
        return;
      }
      const html = sharedListPreviewHtml(result.list, id, deps.sharedLists.publicOrigin);
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "public, max-age=300",
        "x-robots-tag": "noindex, nofollow",
      });
      res.end(html);
    }
  };
}

const NormalizeRequestSchema = z.object({ name: z.string().max(40), createdFrom: z.enum(CREATED_FROM).optional() }).strict();

const IllustrationRequestSchema = z.object({ name: z.string().max(40) }).strict();

const NameRequestSchema = z
  .object({
    name: z.string().max(40),
    /** Shopping-list supermarket: scopes private-label alternatives only. */
    retailer: z.enum(RETAILERS).optional(),
    /** Skip branded name search; return private-label alternatives for the given retailer only. */
    purpose: z.enum(["private-label"]).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.purpose === "private-label" && !value.retailer) {
      ctx.addIssue({ code: "custom", message: "retailer required", path: ["retailer"] });
    }
  });

/** "blik", "1 l", "6 x 200 ml": how a requested pack is kept on a candidate. */
function packagingLabel(parsed: ParsedName): string | undefined {
  const words: Record<string, string> = { can: "blik", bottle: "fles", carton: "pak", jar: "pot", bag: "zak", tube: "tube", multipack: "multipack" };
  const size = parsed.size ? `${parsed.size.count ? `${parsed.size.count} x ` : ""}${parsed.size.amount} ${parsed.size.unit}` : "";
  const label = [parsed.packaging && !(parsed.packaging === "multipack" && parsed.size?.count) ? words[parsed.packaging] : "", size].filter(Boolean).join(" ");
  return label || undefined;
}

const ReviewSchema = z.object({ approvalStatus: z.enum(APPROVAL) }).strict();

const PackRequestSchema = z.object({ ean: z.string().max(20), quantity: z.string().max(24) }).strict();

const CatalogAdminSchema = z
  .object({
    isDefaultCatalog: z.boolean().optional(),
    illustrationKey: z.string().max(80).nullable().optional(),
    category: z.enum(PRODUCT_CATEGORIES).optional(),
    genericParentId: z.string().max(80).nullable().optional(),
    deprecated: z.boolean().optional(),
  })
  .strict();

const OfferText = z.string().trim().min(1).max(120);

const OfferRequestSchema = z
  .object({
    retailer: z.enum(RETAILERS),
    product: z
      .object({
        name: OfferText,
        aliases: z.array(OfferText).max(8).optional(),
        category: z.enum(PRODUCT_CATEGORIES),
        generic: z.boolean(),
        brand: OfferText.optional(),
        variant: OfferText.optional(),
        size: z.string().trim().min(1).max(40).optional(),
        ean: z.string().max(14).optional(),
      })
      .strict(),
  })
  .strict();

const BarcodeRequestSchema = z.object({ ean: z.string().max(14), retailer: z.enum(RETAILERS).optional() }).strict();

const ImageRequestSchema = z.object({ identity: ImageIdentitySchema, refresh: z.boolean().optional() }).strict();
