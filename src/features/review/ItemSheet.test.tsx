/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdventureItem } from "../../domain/types";
import { AlternativePreviewSheet } from "./AlternativePreviewSheet";
import { ItemSheet } from "./ItemSheet";

const dispatch = vi.fn();
const adventureState: { retailer?: "albert_heijn" | "jumbo" } = {};

vi.mock("../../state/AdventureContext", () => ({
  useAdventure: () => ({
    dispatch,
    adventure: adventureState.retailer ? { retailer: adventureState.retailer } : null,
    settings: { referenceImages: true, smartDiscovery: true },
    declined: [],
  }),
}));

vi.mock("../../components/ItemArt", () => ({
  ItemArt: () => <span data-testid="item-art" />,
  useArt: () => ({ pick: { source: "prijsprofeet", url: "https://example/photo.jpg" }, store: { retailer: "albert_heijn", imageUrl: "https://example/photo.jpg" }, name: null, drawing: null }),
  hasPhoto: (item: { photoId?: string }) => Boolean(item.photoId),
}));

vi.mock("../add/useOffNutrition", () => ({
  useOffNutrition: (_ean: string | undefined, existing?: { nutriscore?: string }) => existing,
}));

vi.mock("./PictureBlock", () => ({
  PictureBlock: ({ item }: { item: AdventureItem }) => (item.ean ? null : <section data-testid="picture-block" />),
}));

vi.mock("../../storage/nameImages", () => ({
  privateLabelImages: { request: vi.fn() },
  usePrivateLabelAnswer: () => null,
}));

afterEach(() => {
  cleanup();
  dispatch.mockReset();
  delete adventureState.retailer;
});

const photo = {
  source: "prijsprofeet" as const,
  imageUrl: "https://www.jumbo.com/dam-images/fit-in/360x360/Products/jumbo_hagelslag.png",
  productName: "Jumbo Hagelslag Puur",
  brand: "Jumbo",
  retailer: "jumbo",
  packaging: "400 g",
};

/** Keep a typed AdventureItem shape available for future ItemSheet mounts without pulling the full provider graph. */
export const sampleItem: AdventureItem = {
  id: "1",
  productId: "hagelslag",
  name: "AH Hagelslag Melk",
  icon: "sprinkles",
  category: "breakfast",
  quantity: 1,
  status: "pending",
  brand: "AH",
  privateLabelRetailer: "albert_heijn",
};

const eanItem: AdventureItem = {
  id: "ean-1",
  productId: "chocoladereep",
  name: "Côte d'Or BonBonBloc",
  icon: "chocoladereep",
  category: "pantry",
  quantity: 1,
  status: "pending",
  ean: "7622201135010",
  brand: "Côte d'Or",
  packageSize: "200 g",
  source: "off",
  offAttribution: true,
  nutrition: { nutriscore: "d" },
};

describe("AlternativePreviewSheet", () => {
  it("does not confirm when previewing, closing or choosing Behouden", () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    const { rerender } = render(
      <AlternativePreviewSheet open photo={photo} retailer="jumbo" onClose={onClose} onConfirm={onConfirm} />,
    );
    expect(screen.getByTestId("alternative-preview")).toBeTruthy();
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("alternative-keep"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    rerender(<AlternativePreviewSheet open={false} photo={photo} retailer="jumbo" onClose={onClose} onConfirm={onConfirm} />);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("confirms only via Gebruik dit product with the structured brand", () => {
    const onConfirm = vi.fn();
    render(<AlternativePreviewSheet open photo={photo} retailer="jumbo" onClose={() => undefined} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByTestId("alternative-use"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0][0]).toMatchObject({ brand: "Jumbo", productName: "Jumbo Hagelslag Puur" });
  });
});

describe("ItemSheet EAN simplification", () => {
  it("shows OFF and PrijsProfeet credits, a pencil edit control, then edit without Meer informatie / Minder opties", () => {
    render(
      <ItemSheet item={eanItem} onClose={() => undefined} onRestore={() => undefined} onPhoto={() => undefined} onRemove={() => undefined} />,
    );
    expect(screen.getByTestId("item-attribution").textContent).toMatch(/Open Food Facts/);
    expect(screen.getByTestId("item-attribution").textContent).toMatch(/PrijsProfeet/);
    expect(screen.queryByText("Meer informatie")).toBeNull();
    expect(screen.queryByTestId("picture-block")).toBeNull();
    expect(screen.queryByTestId("photo-pack")).toBeNull();
    expect(screen.queryByText("Aanpassen")).toBeNull();
    expect(screen.getByTestId("item-edit-open").getAttribute("aria-label")).toBe("Aanpassen");
    expect(screen.getByRole("button", { name: "Aanpassen" })).toBeTruthy();
    expect(screen.getByTestId("nutri-score")).toBeTruthy();
    expect(screen.getByTestId("item-detail").querySelector(".pp-nutri")).toBeTruthy();
    fireEvent.click(screen.getByTestId("item-edit-open"));
    expect(screen.queryByTestId("item-edit-open")).toBeNull();
    expect(screen.queryByText("Meer informatie")).toBeNull();
    expect(screen.queryByText("Minder opties")).toBeNull();
    expect(screen.getByTestId("item-edit")).toBeTruthy();
    expect(screen.getByTestId("item-detail").className).toContain("is-editing");
    expect(screen.getByTestId("item-name")).toBeTruthy();
    expect(screen.getByText("Afdeling")).toBeTruthy();
    expect(screen.getByTestId("item-category")).toBeTruthy();
    expect((screen.getByTestId("item-category") as HTMLSelectElement).value).toBe("pantry");
    expect(screen.getByRole("option", { name: "Vlees, vis en vega" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Vlees" })).toBeNull();
    expect(screen.queryByText("Kies een tekening")).toBeNull();
    expect(screen.getByTestId("remove-item")).toBeTruthy();
    expect(screen.getByTestId("remove-item").className).toContain("pbtn-quiet");
  });

  it("updates the department immediately from the Afdeling select", () => {
    render(
      <ItemSheet item={eanItem} onClose={() => undefined} onRestore={() => undefined} onPhoto={() => undefined} onRemove={() => undefined} />,
    );
    fireEvent.click(screen.getByTestId("item-edit-open"));
    fireEvent.change(screen.getByTestId("item-category"), { target: { value: "meat" } });
    expect(dispatch).toHaveBeenCalledWith({ type: "edit-item", itemId: "ean-1", category: "meat" });
  });

  it("keeps picture block and drawing edit under Aanpassen for non-EAN items", () => {
    render(
      <ItemSheet item={sampleItem} onClose={() => undefined} onRestore={() => undefined} onPhoto={() => undefined} onRemove={() => undefined} />,
    );
    expect(screen.queryByTestId("picture-block")).toBeNull();
    expect(screen.getByTestId("item-edit-open").getAttribute("aria-label")).toBe("Aanpassen");
    fireEvent.click(screen.getByTestId("item-edit-open"));
    expect(screen.queryByText("Minder opties")).toBeNull();
    expect(screen.getByTestId("picture-block")).toBeTruthy();
    expect(screen.getByTestId("photo-pack")).toBeTruthy();
    expect(screen.getByText("Kies een tekening")).toBeTruthy();
    expect(screen.getByTestId("photo-pack").className).toContain("pbtn-quiet");
    expect((screen.getByTestId("item-category") as HTMLSelectElement).value).toBe("breakfast");
    expect(screen.getByRole("option", { name: "Ontbijt en broodbeleg" })).toBeTruthy();
  });

  it("keeps the store-mismatch notice on the calm detail card", () => {
    adventureState.retailer = "albert_heijn";
    render(
      <ItemSheet
        item={{ ...eanItem, name: "Verse Soep Tomaat Basilicum", brand: "Jumbo's", privateLabelRetailer: "jumbo" }}
        onClose={() => undefined}
        onRestore={() => undefined}
        onPhoto={() => undefined}
        onRemove={() => undefined}
      />,
    );
    expect(screen.getByTestId("cross-retailer-note").textContent).toMatch(/Jumbo-product/);
    expect(screen.getByTestId("cross-retailer-note").textContent).toMatch(/Albert Heijn/);
    expect(screen.getByTestId("cross-retailer-note").className).toContain("item-sheet-note");
  });
});
