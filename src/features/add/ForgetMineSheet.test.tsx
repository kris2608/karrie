/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SavedItem } from "../../domain/types";
import { ForgetMineSheet } from "./ForgetMineSheet";

afterEach(() => cleanup());

const item: SavedItem = { productId: "custom-roomboter", name: "Roomboter maar dan gezouten", icon: "butter", category: "dairy", quantity: 1 };

describe("ForgetMineSheet", () => {
  it("stays closed without a product", () => {
    render(<ForgetMineSheet item={null} onCancel={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.queryByTestId("forget-mine-sheet")).toBeNull();
  });

  it("names the product and reassures instead of talking about Mijn producten", () => {
    render(<ForgetMineSheet item={item} onCancel={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.getByTestId("forget-mine-title").textContent).toBe("Roomboter maar dan gezouten verwijderen?");
    const text = screen.getByTestId("forget-mine-sheet").textContent ?? "";
    expect(text).toContain("Je kunt het later altijd opnieuw toevoegen.");
    expect(text).not.toContain("Mijn producten");
    expect(screen.getByRole("dialog").getAttribute("aria-label")).toBe("Roomboter maar dan gezouten verwijderen");
  });

  it("shows a thumbnail only when it gets one", () => {
    const { container, rerender } = render(<ForgetMineSheet item={item} onCancel={vi.fn()} onConfirm={vi.fn()} />);
    expect(container.ownerDocument.querySelector(".forget-mine-art")).toBeNull();
    rerender(<ForgetMineSheet item={item} art={<span data-testid="art" />} onCancel={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.getByTestId("art")).toBeTruthy();
  });

  it("makes Verwijderen the red destructive button and drops the extra close cross", () => {
    render(<ForgetMineSheet item={item} onCancel={vi.fn()} onConfirm={vi.fn()} />);
    const confirm = screen.getByTestId("confirm-forget-mine");
    expect(confirm.textContent).toBe("Verwijderen");
    expect(confirm.className).toContain("pbtn-destructive");
    expect(confirm.className).not.toContain("pbtn-primary");
    expect(screen.queryByTestId("sheet-close")).toBeNull();
    expect(screen.queryByLabelText("Sluiten")).toBeNull();
  });

  it("only forgets after confirming; Annuleren, Escape and the backdrop just cancel", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ForgetMineSheet item={item} onCancel={onCancel} onConfirm={onConfirm} />);

    fireEvent.click(screen.getByTestId("forget-mine-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
    fireEvent.pointerDown(screen.getByRole("dialog"));
    fireEvent.click(screen.getByRole("dialog"));
    expect(onCancel).toHaveBeenCalledTimes(3);
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("confirm-forget-mine"));
    expect(onConfirm).toHaveBeenCalledWith(item);
  });
});
