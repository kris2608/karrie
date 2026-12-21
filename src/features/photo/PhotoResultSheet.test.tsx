/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProductDraft } from "../../domain/productDraft";
import { PhotoResultSheet } from "./PhotoResultSheet";

const dispatch = vi.fn();

vi.mock("../../state/AdventureContext", () => ({
  useAdventure: () => ({
    declined: [],
    dispatch,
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
  fields: {
    name: { value: "Zero vruchtensiroop", source: "off", verified: false },
    brand: { value: "Raak", source: "off", verified: false },
    packageSize: { value: "750 ml", source: "off", verified: false },
  },
  imageUrl: IMAGE,
  pack: { brand: "Raak", packageSize: "750 ml", nutrition: { nutriscore: "c" } },
  ean: "87331028",
  from: {
    barcode: {
      ean: "87331028",
      status: "off-exact",
      product: { name: "Zero vruchtensiroop", brand: "Raak", quantity: "750 ml", imageUrl: IMAGE, nutriScore: "C" },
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
  dispatch.mockReset();
});

describe("PhotoResultSheet barcode thumbnail", () => {
  it("keeps the category drawing visible until the packshot loads", () => {
    const { container } = render(
      <PhotoResultSheet draft={DRAFT} items={[]} onRetake={vi.fn()} onCancel={vi.fn()} onDone={vi.fn()} />,
    );
    expect(screen.getByRole("heading", { name: "Zero vruchtensiroop" })).toBeTruthy();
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

describe("PhotoResultSheet confirmation", () => {
  it("shows a calm default view with pencil edit, department pill and two add actions", () => {
    render(<PhotoResultSheet draft={DRAFT} items={[]} onRetake={vi.fn()} onCancel={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByTestId("photo-card").className).toContain("scan-confirm");
    expect(screen.getByRole("heading", { name: "Zero vruchtensiroop" })).toBeTruthy();
    expect(screen.getByText("Raak · 750 ml")).toBeTruthy();
    expect(screen.getByTestId("photo-category-pill").textContent).toBe("Dranken");
    expect(screen.getByTestId("nutri-score").textContent).toBe("C");
    expect(screen.getByTestId("photo-edit-open").getAttribute("aria-label")).toBe("Aanpassen");
    expect(screen.getByTestId("photo-add").textContent).toBe("Toevoegen en verder scannen");
    expect(screen.getByTestId("photo-add-done").textContent).toBe("Toevoegen en klaar");
    expect(screen.queryByTestId("photo-back")).toBeNull();
    expect(screen.queryByTestId("photo-name")).toBeNull();
    expect(screen.queryByText("Waar ligt het in de winkel?")).toBeNull();
    expect(screen.getByTestId("photo-attribution").textContent).toMatch(/Open Food Facts/);
  });

  it("opens the compact edit fields from the pencil and collapses with Gereed", () => {
    render(<PhotoResultSheet draft={DRAFT} items={[]} onRetake={vi.fn()} onCancel={vi.fn()} onDone={vi.fn()} />);
    fireEvent.click(screen.getByTestId("photo-edit-open"));
    expect(screen.getByTestId("photo-card").className).toContain("is-editing");
    expect(screen.getByTestId("photo-name")).toHaveProperty("value", "Zero vruchtensiroop");
    expect(screen.getByText("Naam")).toBeTruthy();
    expect(screen.getByText("Afdeling")).toBeTruthy();
    expect((screen.getByTestId("photo-category") as HTMLSelectElement).value).toBe("drinks");
    expect(screen.getByRole("option", { name: "Zuivel" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Drank" })).toBeNull();
    expect(screen.getByTestId("photo-add")).toBeTruthy();
    expect(screen.getByTestId("photo-add-done")).toBeTruthy();
    fireEvent.change(screen.getByTestId("photo-name"), { target: { value: "Siroop" } });
    fireEvent.change(screen.getByTestId("photo-category"), { target: { value: "pantry" } });
    fireEvent.click(screen.getByTestId("photo-edit-done"));
    expect(screen.queryByTestId("photo-name")).toBeNull();
    expect(screen.getByRole("heading", { name: "Siroop" })).toBeTruthy();
    expect(screen.getByTestId("photo-category-pill").textContent).toBe("Houdbaar");
  });

  it("opens directly in edit when the scan has no name yet", () => {
    render(<PhotoResultSheet draft={null} items={[]} onRetake={vi.fn()} onCancel={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByTestId("photo-card").className).toContain("is-editing");
    expect(screen.getByTestId("photo-name")).toHaveProperty("value", "");
    expect(screen.getByTestId("photo-category")).toBeTruthy();
    expect(screen.getByTestId("photo-add")).toHaveProperty("disabled", true);
  });

  it("adds with the edited name, department and scan-next or done follow-up", async () => {
    const onDone = vi.fn();
    render(<PhotoResultSheet draft={DRAFT} items={[]} onRetake={vi.fn()} onCancel={vi.fn()} onDone={onDone} />);
    fireEvent.click(screen.getByTestId("photo-edit-open"));
    fireEvent.change(screen.getByTestId("photo-name"), { target: { value: "Siroop" } });
    fireEvent.change(screen.getByTestId("photo-category"), { target: { value: "pantry" } });
    fireEvent.click(screen.getByTestId("photo-add"));
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith("Siroop staat op je lijst", "scan"));
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "add-recognized", name: "Siroop", category: "pantry" }));
  });
});
