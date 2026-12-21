/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedList } from "../../domain/types";
import { ListsSheet } from "./ListsSheet";

const dispatch = vi.fn();
let state: { adventure: { id: string } | null; saved: SavedList[] };

vi.mock("../../state/AdventureContext", () => ({
  useAdventure: () => ({ ...state, dispatch }),
}));
vi.mock("../../components/ItemArt", () => ({ ItemArt: () => <span /> }));
vi.mock("../../components/ui/Sheet", () => ({
  Sheet: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
}));

function list(id: string, name: string, updatedAt: number): SavedList {
  return { id, name, items: [{ productId: "melk", name: "Melk", icon: "milk", category: "dairy", quantity: 1 }], favorite: false, updatedAt };
}

function renderSheet() {
  return render(
    <MemoryRouter>
      <ListsSheet open onClose={vi.fn()} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  const now = Date.now();
  state = {
    adventure: { id: "b" },
    saved: [list("a", "Lidl opa", now - 86_400_000 * 40), list("b", "Boodschappenlijst", now), list("c", "Boodschappenlijst", 0)],
  };
});
afterEach(() => {
  cleanup();
  dispatch.mockReset();
});

describe("ListsSheet", () => {
  it("only shows the buttons on the selected list, which starts as the current one", () => {
    renderSheet();
    expect(screen.getAllByTestId("lists-row")).toHaveLength(3);
    expect(screen.getAllByTestId("lists-open")).toHaveLength(1);
    expect(screen.queryByTestId("lists-share")).toBeNull();
    expect(screen.queryByTestId("lists-start")).toBeNull();
    expect(screen.getAllByTestId("lists-forget")).toHaveLength(1);
    expect(screen.getByTestId("lists-actions").closest("li")?.textContent).toContain("huidig");
  });

  it("moves the buttons to whichever list is tapped, and hides them when tapped again", async () => {
    renderSheet();
    const rows = screen.getAllByTestId("lists-row");
    fireEvent.click(rows[2]);
    await waitFor(() => expect(screen.getAllByTestId("lists-open")).toHaveLength(1));
    expect(rows[2].closest("li")?.contains(screen.getByTestId("lists-open"))).toBe(true);
    fireEvent.click(rows[2]);
    await waitFor(() => expect(screen.queryByTestId("lists-open")).toBeNull());
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("offers undo by accessible name after a list is wiped", () => {
    renderSheet();
    fireEvent.click(screen.getByTestId("lists-forget"));
    fireEvent.click(screen.getByTestId("forget-list-confirm"));
    expect(dispatch).toHaveBeenCalledWith({ type: "forget-saved", id: "b" });
    expect(screen.getByTestId("toast").textContent).toContain("Lijstje gewist");
    const undo = screen.getByRole("button", { name: "Ongedaan maken" });
    expect(undo.getAttribute("title")).toBe("Ongedaan maken");
    expect(undo.textContent).toBe("");
    fireEvent.click(undo);
    expect(dispatch).toHaveBeenCalledWith({
      type: "restore-saved",
      list: state.saved[1],
      index: 1,
    });
  });

  it("has one Open button and no Start or share on the selected list", () => {
    renderSheet();
    expect(screen.queryByTestId("lists-start")).toBeNull();
    expect(screen.queryByTestId("lists-share")).toBeNull();
    expect(screen.getByTestId("lists-open").textContent).toBe("Open");
    fireEvent.click(screen.getByTestId("lists-open"));
    expect(dispatch).toHaveBeenCalledWith({ type: "open-saved", id: "b" });
  });

  it("shows a short Dutch date next to the count and survives a missing date", () => {
    renderSheet();
    const rows = screen.getAllByTestId("lists-row");
    expect(within(rows[0]).getByText("1 product · vandaag")).toBeTruthy();
    expect(within(rows[2]).getByText("1 product")).toBeTruthy();
  });
});
