/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toast } from "./Toast";

afterEach(() => cleanup());

describe("Toast undo action", () => {
  it("shows an undo icon button named Ongedaan maken instead of the written label", () => {
    const run = vi.fn();
    const onDismiss = vi.fn();
    render(
      <Toast
        notice={{ id: 1, text: "Lijstje gewist", action: { label: "Ongedaan maken", run } }}
        onDismiss={onDismiss}
      />,
    );

    const undo = screen.getByRole("button", { name: "Ongedaan maken" });
    expect(undo.getAttribute("title")).toBe("Ongedaan maken");
    expect(undo.getAttribute("data-testid")).toBe("toast-undo");
    expect(undo.textContent).toBe("");
    expect(undo.querySelector("svg")).toBeTruthy();
    expect(screen.getByTestId("toast").textContent).not.toContain("Ongedaan maken");

    fireEvent.click(undo);
    expect(run).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("leaves a plain notice without an undo button", () => {
    render(<Toast notice={{ id: 2, text: "Link gekopieerd!" }} onDismiss={vi.fn()} />);
    expect(screen.queryByTestId("toast-undo")).toBeNull();
    expect(screen.getByTestId("toast").textContent).toContain("Link gekopieerd!");
  });

  it("can sit at the bottom so it stays off a search field", () => {
    render(
      <Toast
        notice={{ id: 3, text: "Sucadelappen toegevoegd!", action: { label: "Ongedaan maken", run: vi.fn() } }}
        onDismiss={vi.fn()}
        placement="bottom"
      />,
    );
    const toast = screen.getByTestId("toast");
    expect(toast.getAttribute("data-placement")).toBe("bottom");
    expect(toast.classList.contains("toast-bottom")).toBe(true);
    expect(screen.getByRole("button", { name: "Ongedaan maken" })).toBeTruthy();
  });
});
