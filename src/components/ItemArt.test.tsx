/** @vitest-environment jsdom */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdventureItem } from "../domain/types";
import { ArtPlaceholder, ItemArt } from "./ItemArt";

vi.mock("../state/AdventureContext", () => ({ useAdventure: () => ({ adventure: null, settings: {}, mine: [], dispatch: () => undefined }) }));

afterEach(() => cleanup());

const gember = (overrides: Partial<AdventureItem> = {}) => ({
  icon: "appel",
  name: "Gember",
  productId: "custom:gember",
  category: "produce" as const,
  kind: "custom_generic" as const,
  ...overrides,
});

describe("ItemArt while a typed product's drawing is made", () => {
  it("shows a neutral grey placeholder, never the department emoji or an apple", () => {
    const { container } = render(<ItemArt item={gember({ illustration: "pending" })} />);
    const art = container.querySelector(".product-art");
    expect(art?.classList.contains("art-placeholder")).toBe(true);
    expect(art?.getAttribute("data-source")).toBe("pending");
    expect(container.querySelector(".fallback-emoji")).toBeNull();
    expect(container.querySelector("img, svg:not(.placeholder-icon)")).toBeNull();
    expect(container.textContent).not.toContain("🥬");
  });

  it("keeps the department tile once drawing is over without a result", () => {
    const { container } = render(<ItemArt item={gember({ illustration: "none" })} />);
    const art = container.querySelector(".product-art");
    expect(art?.getAttribute("data-source")).toBe("tile");
    expect(container.querySelector(".fallback-emoji")?.textContent).toBe("🥬");
  });

  it("an ArtPlaceholder that is not waiting for a drawing does not pulse", () => {
    const { container } = render(<ArtPlaceholder pulsing={false} />);
    const art = container.querySelector(".product-art");
    expect(art?.classList.contains("drawing-pending")).toBe(false);
    expect(art?.getAttribute("data-source")).toBe("placeholder");
    expect(container.querySelector(".placeholder-icon.is-picture")).not.toBeNull();
    expect(container.querySelector(".placeholder-dots")).toBeNull();
  });

  it("signals that a drawing is being made with sparkles and three loading dots", () => {
    const { container } = render(<ArtPlaceholder />);
    expect(container.querySelector(".placeholder-icon.is-sparkle")).not.toBeNull();
    expect(container.querySelectorAll(".placeholder-dots i")).toHaveLength(3);
    expect(container.querySelector(".placeholder-cue")?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector(".fallback-word")?.textContent).toBe("Tekening wordt gemaakt…");
  });
});
