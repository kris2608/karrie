import { describe, expect, it } from "vitest";
import { fromOff } from "./barcode.js";
import { resolveCategory } from "./resolveCategory.js";

const KETCHUP_TAGS = [
  "en:plant-based-foods-and-beverages",
  "en:plant-based-foods",
  "en:fruits-and-vegetables-based-foods",
  "en:vegetable-based-foods-and-beverages",
  "en:condiments",
  "en:vegetables-based-foods",
  "en:tomatoes-and-their-products",
  "en:sauces",
  "en:tomato-sauces",
  "en:ketchup",
];

const HUMMUS_TAGS = [
  "en:plant-based-foods-and-beverages",
  "en:plant-based-foods",
  "en:spreads",
  "en:condiments",
  "en:plant-based-spreads",
  "en:salted-spreads",
  "en:sauces",
  "en:dips",
  "en:hummus",
];

const MILK_TAGS = [
  "en:dairies",
  "en:milks-liquid-and-powder",
  "en:milks",
  "en:homogenized-milks",
  "en:pasteurised-products",
  "en:semi-skimmed-milks",
  "en:fresh-milks",
  "en:pasteurised-milks",
  "en:esl-milks",
];

const MILK_WITH_BEVERAGE_PARENT = [
  "en:beverages-and-beverages-preparations",
  "en:beverages",
  "en:dairies",
  "en:milks-liquid-and-powder",
  "en:milks",
  "en:semi-skimmed-milks",
  "nl:Melk/Melkdrank",
];

const VLA_TAGS = ["en:dairies", "en:desserts", "en:dairy-desserts", "en:entremets-mousses-and-creamy-puddings", "en:creamy-puddings"];

const JAM_TAGS = [
  "en:plant-based-foods-and-beverages",
  "en:plant-based-foods",
  "en:breakfasts",
  "en:spreads",
  "en:plant-based-spreads",
  "en:sweet-spreads",
  "en:fruit-and-vegetable-preserves",
  "en:jams",
  "en:Bosbessenjam",
];

describe("resolveCategory production barcode cases", () => {
  it("places Zaanse Tomato Ketchup in pantry, not drinks", () => {
    expect(resolveCategory({ tags: KETCHUP_TAGS, name: "Zaanse Tomato Ketchup" })).toBe("pantry");
    expect(resolveCategory({ name: "Zaanse Tomato Ketchup" })).toBe("pantry");
  });

  it("places Coca-Cola Light and Cola zero in drinks", () => {
    expect(resolveCategory({ name: "Light", brand: "Coca-Cola" })).toBe("drinks");
    expect(resolveCategory({ name: "Coca-Cola Light", brand: "Coca-Cola" })).toBe("drinks");
    expect(resolveCategory({ name: "Cola zero" })).toBe("drinks");
    expect(resolveCategory({ tags: ["en:beverages", "en:sodas", "en:colas"], name: "Coca-Cola Zero Sugar" })).toBe("drinks");
  });

  it("places Milbona Fettarme milch and Halfvolle melk in dairy", () => {
    expect(resolveCategory({ tags: MILK_TAGS, name: "Fettarme Milch", brand: "Milbona" })).toBe("dairy");
    expect(resolveCategory({ name: "Milbona Fettarme milch" })).toBe("dairy");
    expect(resolveCategory({ tags: MILK_WITH_BEVERAGE_PARENT, name: "Halfvolle melk" })).toBe("dairy");
    expect(resolveCategory({ name: "Halfvolle melk" })).toBe("dairy");
  });

  it("does not place AH Hummus Pesto in drinks", () => {
    expect(resolveCategory({ tags: HUMMUS_TAGS, name: "Hummus Pesto", brand: "Albert Heijn" })).toBe("pantry");
    expect(resolveCategory({ name: "AH Hummus Pesto" })).not.toBe("drinks");
  });

  it("keeps Oranjevla and Bosbessen Confiture in the right aisle", () => {
    expect(resolveCategory({ tags: VLA_TAGS, name: "Oranjevla sinaasappelsmaak", brand: "Campina" })).toBe("dairy");
    expect(resolveCategory({ name: "Oranjevla sinaasappelsmaak" })).toBe("dairy");
    expect(resolveCategory({ tags: JAM_TAGS, name: "Bosbessen Confiture", brand: "Bonne Maman" })).toBe("breakfast");
    expect(resolveCategory({ name: "Bosbessen Confiture" })).toBe("breakfast");
  });

  it("does not treat foods-and-beverages parent tags as drinks", () => {
    expect(resolveCategory({ tags: ["en:plant-based-foods-and-beverages", "en:plant-based-foods"] })).toBeUndefined();
    expect(resolveCategory({ tags: ["en:vegetable-based-foods-and-beverages"] })).toBeUndefined();
  });

  it("still maps real drink tags and Dutch drink names", () => {
    expect(resolveCategory({ tags: ["frisdrank"] })).toBe("drinks");
    expect(resolveCategory({ tags: ["en:sodas", "en:carbonated-drinks"] })).toBe("drinks");
    expect(resolveCategory({ tags: ["en:beverages", "en:waters"] })).toBe("drinks");
    expect(resolveCategory({ tags: ["en:fruit-juices"] })).toBe("drinks");
    expect(resolveCategory({ name: "Cola" })).toBe("drinks");
    expect(resolveCategory({ name: "Spa rood" })).toBe("drinks");
    expect(resolveCategory({ name: "Sinaasappelsap" })).toBe("drinks");
  });

  it("keeps houdbare melk in pantry and chocolate milk in dairy", () => {
    expect(resolveCategory({ name: "Houdbare melk" })).toBe("pantry");
    expect(resolveCategory({ name: "Houdbare halfvolle melk" })).toBe("pantry");
    expect(resolveCategory({ tags: ["en:beverages", "en:milks", "en:uht-milks"], name: "haltbare fettarme Milch" })).toBe("pantry");
    expect(resolveCategory({ name: "Chocolademelk" })).toBe("dairy");
  });
});

describe("Open Food Facts identity for Coca-Cola Light", () => {
  it("keeps the brand on a bare Light title from barcode 5000112658644", () => {
    expect(
      fromOff("5000112658644", {
        code: "5000112658644",
        product_name: "Coca-cola Light",
        product_name_nl: "Coca-cola Light",
        brands: "Coca-Cola",
        quantity: "250 ml",
      }),
    ).toMatchObject({
      status: "off-exact",
      product: { name: "Coca-Cola Light", brand: "Coca-Cola", quantity: "250 ml" },
    });
  });
});
