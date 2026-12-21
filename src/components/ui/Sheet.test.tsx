/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Sheet } from "./Sheet";

afterEach(() => cleanup());

describe("Sheet close cross", () => {
  it("shows the close cross by default", () => {
    const onClose = vi.fn();
    render(
      <Sheet open onClose={onClose} label="Test">
        <p>Inhoud</p>
      </Sheet>,
    );
    fireEvent.click(screen.getByTestId("sheet-close"));
    expect(onClose).toHaveBeenCalled();
  });

  it("can hide the cross while Escape and the backdrop still close", () => {
    const onClose = vi.fn();
    render(
      <Sheet open onClose={onClose} label="Test" hideClose>
        <p>Inhoud</p>
      </Sheet>,
    );
    expect(screen.queryByTestId("sheet-close")).toBeNull();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.pointerDown(screen.getByRole("dialog"));
    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("ignores a backdrop click that did not start on the backdrop", () => {
    const onClose = vi.fn();
    render(
      <Sheet open onClose={onClose} label="Test" hideClose>
        <p>Inhoud</p>
      </Sheet>,
    );
    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();
  });
});
