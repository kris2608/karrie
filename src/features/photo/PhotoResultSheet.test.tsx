/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProductDraft } from "../../domain/productDraft";
import { PhotoResultSheet } from "./PhotoResultSheet";

vi.mock("../../state/AdventureContext", () => ({
  useAdventure: () => ({
    declined: [],
    dispatch: vi.fn(),
  }),
}));

vi.mock("../../storage/photos", () => ({
  savePhoto: vi.fn(),
  usePhotoUrl: () => null,
}));

vi.mock("../../storage/storeImages", () => ({
  storeImages: { request: vi.fn() },
  useStoreImage: () => null,
}));

vi.mock("../../services/analytics", () => ({
  trackEvent: vi.fn(),
}));

const IMAGE = "https://images.openfoodfacts.org/images/products/000/008/733/1028/front_nl.15.400.jpg";

const DRAFT: ProductDraft = {
  name: "Zero vruchtensiroop",
  category: "drinks",
  icon: "water",
  match: null,
  keepPhoto: true,
  fields: { name: { value: "Zero vruchtensiroop", source: "off", verified: false } },
  imageUrl: IMAGE,
  pack: {},
  ean: "87331028",
  from: {
    barcode: {
      ean: "87331028",
      status: "off-exact",
      product: { name: "Zero vruchtensiroop", brand: "Raak", imageUrl: IMAGE },
      source: { kind: "off", name: "Open Food Facts", url: "https://world.openfoodfacts.org/product/87331028", dataLicense: "ODbL", imageLicense: "CC BY-SA" },
      at: 1,
    },
  },
  unsure: false,
  confident: true,
  recognized: true,
};

afterEach(() => {
  cleanup();
});

describe("PhotoResultSheet barcode thumbnail", () => {
  it("keeps the category drawing visible until the packshot loads", () => {
    const { container } = render(
      <PhotoResultSheet draft={DRAFT} items={[]} onRetake={vi.fn()} onCancel={vi.fn()} onDone={vi.fn()} />,
    );
    expect(screen.getByRole("heading", { name: "Herkend!" })).toBeTruthy();
    const art = container.querySelector(".scan-card-art");
    expect(art?.className).toContain("is-waiting");
    expect(art?.querySelector(".product-art-fallback")).toBeTruthy();
    const image = art?.querySelector(`img[src="${IMAGE}"]`);
    expect(image).toBeTruthy();
    fireEvent.load(image!);
    expect(art?.className).toContain("is-loaded");
  });

  it("falls back to the drawing when the packshot fails", () => {
    const failed = `${IMAGE}?broken=1`;
    const { container } = render(
      <PhotoResultSheet draft={{ ...DRAFT, imageUrl: failed }} items={[]} onRetake={vi.fn()} onCancel={vi.fn()} onDone={vi.fn()} />,
    );
    const image = container.querySelector(`img[src="${failed}"]`);
    fireEvent.error(image!);
    expect(container.querySelector(".scan-card-art.item-photo")).toBeNull();
    expect(container.querySelector(".scan-card-art")).toBeTruthy();
  });
});
