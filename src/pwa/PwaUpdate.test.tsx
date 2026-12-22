/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PwaUpdate } from "./PwaUpdate";

const applyPendingUpdate = vi.fn(async () => undefined);
const startPwaUpdates = vi.fn();
let ready = false;
const listeners = new Set<() => void>();

vi.mock("./register", () => ({
  applyPendingUpdate: () => applyPendingUpdate(),
  startPwaUpdates: () => startPwaUpdates(),
  isUpdateReady: () => ready,
  subscribeUpdateReady: (listener: () => void) => {
    listeners.add(listener);
    if (ready) listener();
    return () => listeners.delete(listener);
  },
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PwaUpdate />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  applyPendingUpdate.mockReset();
  startPwaUpdates.mockReset();
  ready = false;
  listeners.clear();
  document.body.replaceChildren();
  sessionStorage.clear();
});

describe("PwaUpdate", () => {
  it("applies a waiting update on the home screen", () => {
    ready = true;
    renderAt("/");
    expect(applyPendingUpdate).toHaveBeenCalledTimes(1);
  });

  it("applies a waiting update on the grocery list", () => {
    ready = true;
    renderAt("/controleren");
    expect(applyPendingUpdate).toHaveBeenCalledTimes(1);
  });

  it("waits in the shop and while adding products", () => {
    ready = true;
    renderAt("/winkel");
    expect(applyPendingUpdate).not.toHaveBeenCalled();
    cleanup();
    renderAt("/toevoegen");
    expect(applyPendingUpdate).not.toHaveBeenCalled();
  });

  it("waits while a sheet is open, then applies after it closes", async () => {
    ready = true;
    const sheet = document.createElement("div");
    sheet.setAttribute("role", "dialog");
    document.body.append(sheet);
    renderAt("/");
    expect(applyPendingUpdate).not.toHaveBeenCalled();

    sheet.remove();
    await vi.waitFor(() => expect(applyPendingUpdate).toHaveBeenCalledTimes(1));
  });

  it("applies when the parent returns to a safe screen with an update waiting", () => {
    ready = true;
    const sheet = document.createElement("div");
    sheet.setAttribute("role", "dialog");
    document.body.append(sheet);
    renderAt("/");
    expect(applyPendingUpdate).not.toHaveBeenCalled();
    sheet.remove();

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(applyPendingUpdate).toHaveBeenCalledTimes(1);
  });
});
