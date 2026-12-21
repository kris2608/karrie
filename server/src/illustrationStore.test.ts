import { newDb } from "pg-mem";
import { describe, expect, it } from "vitest";
import type { PoolLike } from "./candidatesPg.js";
import { compactIllustration } from "./compactImage.js";
import { createCandidateStore } from "./candidates.js";
import { migrate } from "./db/migrate.js";
import { createPgIllustrationStore } from "./illustrationStore.js";
import { repairBrokenCandidates } from "./repairCandidates.js";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const MIGRATIONS = join(fileURLToPath(new URL("../migrations", import.meta.url)));

function memoryPg() {
  const db = newDb({ noAstCoverageCheck: true });
  const { Pool } = db.adapters.createPg();
  return pool() as unknown as PoolLike;
  function pool() {
    return new Pool();
  }
}

describe("illustration store", () => {
  it("round-trips a compact icon in Postgres", async () => {
    const pool = memoryPg();
    await migrate(pool, MIGRATIONS);
    const store = createPgIllustrationStore(pool);
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    const compact = await compactIllustration(png, "image/png");
    expect(compact.contentType).toBe("image/webp");
    expect(compact.bytes.length).toBeGreaterThan(10);
    await store.put({
      productKey: "bosui",
      contentType: compact.contentType,
      image: compact.bytes,
      styleVersion: "row-a-v1",
      englishName: "spring onions",
      visualDescription: "a bunch of spring onions",
    });
    const hit = await store.get("bosui", "row-a-v1");
    expect(hit?.englishName).toBe("spring onions");
    expect(hit?.image.equals(compact.bytes)).toBe(true);
  });
});

describe("repairBrokenCandidates", () => {
  it("drops stale bosui rows that still point at sla", async () => {
    const store = createCandidateStore();
    store.record(
      {
        canonicalName: "bosui",
        displayName: "Bosui",
        singularName: "bosui",
        pluralName: "bosui",
        childFriendlyLabel: "bosui",
        englishName: "spring onions",
        visualDescription: "a bunch of spring onions",
        category: "produce",
        subcategory: null,
        closestDrawing: "sla",
        drawingFit: "exact",
        confidence: "high",
      },
      "bosui",
      "search",
      "ip",
    );
    expect(store.find("bosui")?.closestDrawing).toBe("sla");
    await repairBrokenCandidates(store);
    expect(store.find("bosui")).toBeNull();
  });
});
