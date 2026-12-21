/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ProductPreviewSheet } from "./ProductPreviewSheet";

afterEach(cleanup);

function sheet(props: Partial<Parameters<typeof ProductPreviewSheet>[0]> = {}) {
  const onAdd = vi.fn();
  const onClose = vi.fn();
  const onForgetMine = vi.fn();
  const onDecrease = vi.fn();
  render(
    <ProductPreviewSheet
      open
      name="Hummus"
      category="deli"
      art={<span>art</span>}
      mine
      quantity={0}
      onAdd={onAdd}
      onDecrease={onDecrease}
      onForgetMine={onForgetMine}
      onClose={onClose}
      {...props}
    />,
  );
  return { onAdd, onClose, onForgetMine, onDecrease };
}

describe("ProductPreviewSheet", () => {
  it("shows a clean header without filler copy or an Aanpassen link", () => {
    sheet();
    expect(screen.getByRole("heading", { name: "Hummus" })).toBeTruthy();
    expect(screen.getByText("Kaas en vleeswaren")).toBeTruthy();
    expect(screen.getByText("Mijn product")).toBeTruthy();
    expect(screen.queryByText(/Aanpassen/)).toBeNull();
    expect(screen.queryByText(/later aanpassen/)).toBeNull();
    expect(screen.queryByTestId("preview-close")).toBeNull();
  });

  it("adds and closes with one full-width action", () => {
    const { onAdd, onClose } = sheet();
    fireEvent.click(screen.getByTestId("preview-add"));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows a stepper and Klaar when the product is already on the list", () => {
    const { onAdd, onDecrease, onClose } = sheet({ quantity: 2 });
    expect(screen.queryByTestId("preview-add")).toBeNull();
    fireEvent.click(screen.getByTestId("preview-qty-plus"));
    fireEvent.click(screen.getByTestId("preview-qty-minus"));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onDecrease).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("preview-done"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("forgets a remembered product only after an inline confirm", () => {
    const { onForgetMine } = sheet();
    expect(screen.getByTestId("preview-forget-mine").textContent).toContain("Product verwijderen");
    fireEvent.click(screen.getByTestId("preview-forget-mine"));
    expect(onForgetMine).not.toHaveBeenCalled();
    expect(screen.getByText("Je kunt het later altijd opnieuw toevoegen.")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Product verwijderen" })).toBeTruthy();
    expect(screen.getByTestId("product-preview").textContent).not.toContain("Mijn producten");
    fireEvent.click(screen.getByTestId("preview-forget-confirm"));
    expect(onForgetMine).toHaveBeenCalledTimes(1);
  });

  it("offers no forget action for products that are not in Mijn producten", () => {
    sheet({ mine: false, onForgetMine: undefined });
    expect(screen.queryByTestId("preview-forget-mine")).toBeNull();
    expect(screen.queryByText("Mijn product")).toBeNull();
  });
});
