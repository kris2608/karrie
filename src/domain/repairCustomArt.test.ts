import { describe, expect, it } from "vitest";
import { repairCustomArt } from "./repairCustomArt";
import type { SavedItem } from "./types";

const bosui: SavedItem = {
  productId: "custom:bosui",
  name: "Bosui",
  canonicalName: "bosui",
  icon: "sla",
  category: "produce",
  quantity: 1,
  kind: "custom_generic",
  enrichment: { status: "done", tries: 1 },
};

describe("repairCustomArt", () => {
  it("reopens bosui that was drawn as sla so the next lookup can normalize again", () => {
    const repaired = repairCustomArt({ adventure: null, saved: [], mine: [bosui] });
    expect(repaired.mine[0]).toMatchObject({ name: "Bosui", category: "produce", icon: "appel", enrichment: { status: "pending", tries: 0 } });
    expect(repaired.mine[0].illustrationId).toBeUndefined();
  });

  it("asks again for a generated drawing when a custom product only has the department icon", () => {
    const komijn: SavedItem = {
      productId: "custom:komijn",
      name: "Komijn",
      icon: "pakket",
      category: "pantry",
      quantity: 1,
      kind: "custom_generic",
      enrichment: { status: "done", tries: 1 },
      illustration: "none",
    };
    expect(repairCustomArt({ adventure: null, saved: [], mine: [komijn] }).mine[0].illustration).toBe("pending");
  });
});
