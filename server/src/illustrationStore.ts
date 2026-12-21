import { createHash } from "node:crypto";
import type { Queryable } from "./candidatesPg.js";
import { ILLUSTRATION_STYLE_VERSION } from "./compactImage.js";

export const PRODUCT_ILLUSTRATIONS_SQL = `CREATE TABLE IF NOT EXISTS product_illustrations (
  product_key text PRIMARY KEY,
  content_type text NOT NULL,
  image_data bytea NOT NULL,
  style_version text NOT NULL,
  english_name text,
  visual_description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);`;

export type StoredIllustration = {
  productKey: string;
  contentType: string;
  image: Buffer;
  styleVersion: string;
  etag: string;
  englishName?: string | null;
  visualDescription?: string | null;
};

export type IllustrationStore = {
  get(productKey: string, styleVersion?: string): Promise<StoredIllustration | null>;
  put(entry: Omit<StoredIllustration, "etag">): Promise<StoredIllustration>;
  drop(keys: string[]): Promise<void>;
};

function etagOf(bytes: Buffer, styleVersion: string): string {
  return `"${createHash("sha1").update(styleVersion).update(bytes).digest("hex")}"`;
}

function asBuffer(value: unknown): Buffer | null {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (typeof value === "string") {
    if (value.startsWith("\\x")) return Buffer.from(value.slice(2), "hex");
    return Buffer.from(value, "base64");
  }
  return null;
}

/** In-memory LRU used alone, or as a read-through cache in front of Postgres. */
export function createMemoryIllustrationStore(max = 300): IllustrationStore {
  const cache = new Map<string, StoredIllustration>();

  function remember(entry: StoredIllustration) {
    if (cache.has(entry.productKey)) cache.delete(entry.productKey);
    cache.set(entry.productKey, entry);
    while (cache.size > max) cache.delete(cache.keys().next().value!);
  }

  return {
    async get(productKey, styleVersion = ILLUSTRATION_STYLE_VERSION) {
      const hit = cache.get(productKey);
      if (!hit || hit.styleVersion !== styleVersion) return null;
      cache.delete(productKey);
      cache.set(productKey, hit);
      return hit;
    },
    async put(entry) {
      const stored = { ...entry, etag: etagOf(entry.image, entry.styleVersion) };
      remember(stored);
      return stored;
    },
    async drop(keys) {
      for (const key of keys) cache.delete(key);
    },
  };
}

export function createPgIllustrationStore(db: Queryable, memory = createMemoryIllustrationStore()): IllustrationStore {
  return {
    async get(productKey, styleVersion = ILLUSTRATION_STYLE_VERSION) {
      const hot = await memory.get(productKey, styleVersion);
      if (hot) return hot;
      await db.query(PRODUCT_ILLUSTRATIONS_SQL);
      const { rows } = await db.query(
        `SELECT product_key, content_type, image_data, style_version, english_name, visual_description
         FROM product_illustrations WHERE product_key = $1 LIMIT 1`,
        [productKey],
      );
      const row = rows[0];
      if (!row) return null;
      if (String(row.style_version) !== styleVersion) return null;
      const image = asBuffer(row.image_data);
      if (!image) return null;
      return memory.put({
        productKey,
        contentType: String(row.content_type),
        image,
        styleVersion,
        englishName: row.english_name ? String(row.english_name) : null,
        visualDescription: row.visual_description ? String(row.visual_description) : null,
      });
    },
    async put(entry) {
      const stored = await memory.put(entry);
      await db.query(PRODUCT_ILLUSTRATIONS_SQL);
      await db.query(
        `INSERT INTO product_illustrations (product_key, content_type, image_data, style_version, english_name, visual_description, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, now(), now())
         ON CONFLICT (product_key) DO UPDATE SET
           content_type = EXCLUDED.content_type,
           image_data = EXCLUDED.image_data,
           style_version = EXCLUDED.style_version,
           english_name = EXCLUDED.english_name,
           visual_description = EXCLUDED.visual_description,
           updated_at = now()`,
        [stored.productKey, stored.contentType, stored.image, stored.styleVersion, stored.englishName ?? null, stored.visualDescription ?? null],
      );
      return stored;
    },
    async drop(keys) {
      await memory.drop(keys);
      for (const key of keys) await db.query(`DELETE FROM product_illustrations WHERE product_key = $1`, [key]);
    },
  };
}
