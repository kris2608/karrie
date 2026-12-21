/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SavedItem } from "../../domain/types";
import type { CustomEnrichment } from "../../state/reducer";
import { NewProductSheet } from "./NewProductSheet";

const state = vi.hoisted(() => ({ mine: [] as SavedItem[], normalize: vi.fn() }));

vi.mock("../../state/AdventureContext", () => ({
  useAdventure: () => ({ adventure: null, settings: { referenceImages: false }, mine: state.mine, dispatch: () => undefined }),
}));
vi.mock("../../storage/nameImages", () => ({
  nameImages: { request: () => undefined },
  useNameImageStatus: () => "none",
  useNameAnswer: () => null,
}));
vi.mock("../../services/customProducts/client", () => ({ customProducts: { normalize: state.normalize } }));

afterEach(() => {
  cleanup();
  state.mine = [];
  state.normalize.mockReset();
});

const GEMBER: CustomEnrichment = { displayName: "Gember", canonicalName: "gember", category: "produce" };

function open(enrichment: CustomEnrichment, illustrations: boolean) {
  state.normalize.mockResolvedValue({ status: "ok", enrichment, illustrations });
  const onAdd = vi.fn();
  render(<NewProductSheet name="Gember" onAdd={onAdd} />);
  return onAdd;
}

describe("the Herkend! sheet for a typed product", () => {
  it("shows a grey placeholder, not the department apple, while the drawing still has to be made", async () => {
    open(GEMBER, true);
    await screen.findByText("Herkend!");
    const art = screen.getByTestId("new-card").querySelector(".product-art");
    expect(art?.classList.contains("art-placeholder")).toBe(true);
    expect(art?.classList.contains("drawing-pending")).toBe(true);
    expect(art?.querySelectorAll(".placeholder-dots i")).toHaveLength(3);
    expect(screen.getByTestId("new-card").querySelector("img, svg:not(.placeholder-icon)")).toBeNull();
    expect(screen.getByTestId("new-category").textContent).toBe("Groente en fruit");
  });

  it("shows the real catalog drawing when the name matches one", async () => {
    open({ ...GEMBER, displayName: "Banaan", drawing: "banaan" }, true);
    await screen.findByText("Herkend!");
    expect(screen.getByTestId("new-card").querySelector("img")?.getAttribute("src")).toBe("/icons/catalog/banaan.webp");
    expect(screen.getByTestId("new-card").querySelector(".art-placeholder")).toBeNull();
  });

  it("a placeholder for a name that gets no drawing stays still", async () => {
    open(GEMBER, false);
    await screen.findByText("Herkend!");
    const art = screen.getByTestId("new-card").querySelector(".product-art");
    expect(art?.classList.contains("art-placeholder")).toBe(true);
    expect(art?.classList.contains("drawing-pending")).toBe(false);
    expect(art?.querySelector(".placeholder-dots")).toBeNull();
  });

  it("has one Toevoegen button; closing is the sheet's own cross", async () => {
    const onAdd = open(GEMBER, true);
    await screen.findByText("Herkend!");
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Toevoegen"]);
    expect(screen.queryByText("Annuleren")).toBeNull();
    expect(screen.getByText("Afdeling herkend met OpenAI. Controleer het altijd even zelf.")).toBeTruthy();
    const add = screen.getByTestId("new-add");
    fireEvent.click(add);
    fireEvent.click(add);
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    expect(onAdd.mock.calls[0][0]).toMatchObject({ tidy: { status: "ok" } });
  });
});
