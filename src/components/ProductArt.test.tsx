/** @vitest-environment jsdom */
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProductArt } from "./ProductArt";

afterEach(() => cleanup());

describe("ProductArt", () => {
  it("renders the static catalog WebP for a built-in product", () => {
    const { container } = render(<ProductArt id="appel" />);
    const image = container.querySelector("img");
    expect(image).not.toBeNull();
    expect(image?.getAttribute("src")).toBe("/icons/catalog/appel.webp");
    expect(image?.getAttribute("decoding")).toBe("async");
    expect(image?.draggable).toBe(false);
    expect(container.querySelector("svg")).toBeNull();
  });

  it("falls back to the inline SVG when the catalog WebP fails", () => {
    const { container } = render(<ProductArt id="ham" />);
    const image = container.querySelector("img");
    expect(image?.getAttribute("src")).toBe("/icons/catalog/ham.webp");
    fireEvent.error(image!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg.product-art")).not.toBeNull();
  });

  it("keeps the inline SVG for ids without a catalog WebP", () => {
    const { container } = render(<ProductArt id="pakket" />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg.product-art")).not.toBeNull();
  });
});
