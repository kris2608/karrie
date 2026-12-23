/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nameImageLookupKey } from "../../domain/imageIdentity";
import { customWork } from "../../state/customEnrichment";
import { initialState, reducer, type Action, type AppState } from "../../state/reducer";
import { AddScreen } from "./AddScreen";

const harness = vi.hoisted(() => ({
  state: null as AppState | null,
  listeners: new Set<() => void>(),
}));

vi.mock("../../state/AdventureContext", async () => {
  const React = await import("react");
  return {
    useAdventure: () => {
      const [, setTick] = React.useState(0);
      React.useEffect(() => {
        const listener = () => setTick((tick) => tick + 1);
        harness.listeners.add(listener);
        return () => {
          harness.listeners.delete(listener);
        };
      }, []);
      return {
        ...harness.state!,
        dispatch: (action: Action) => {
          harness.state = reducer(harness.state!, action);
          harness.listeners.forEach((listener) => listener());
        },
      };
    },
  };
});

vi.mock("../../storage/offers", () => ({
  useOfferViews: () => ({ views: new Map(), deals: 0 }),
}));

vi.mock("../../services/catalog/sync", () => ({
  catalogSync: { refresh: () => Promise.resolve() },
}));

vi.mock("../photo/PhotoFlow", () => ({
  PhotoFlow: () => null,
}));

vi.mock("../../feedback/sound", () => ({ playPop: () => undefined }));
vi.mock("../../feedback/haptics", () => ({ buzz: () => undefined }));
vi.mock("../install/installPrompt", () => ({ markAppUsed: () => undefined }));
vi.mock("../../services/analytics", () => ({ trackEvent: () => true }));

vi.mock("../../storage/photos", () => ({
  usePhotoUrl: () => null,
}));

vi.mock("../../storage/nameImages", () => ({
  useNameAnswer: () => null,
}));

vi.mock("../../storage/storeImages", () => ({
  useStoreImage: () => null,
}));

vi.mock("../../storage/references", () => ({
  useReferenceUrl: () => null,
}));

class FakeResizeObserver {
  observe() {}
  disconnect() {}
  unobserve() {}
}

function renderAdd() {
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  window.scrollTo = () => undefined;
  HTMLElement.prototype.scrollTo = () => undefined;
  harness.state = { ...initialState, settings: { ...initialState.settings, addHintSeen: true, cameraHintSeen: true } };
  return render(
    <MemoryRouter initialEntries={["/toevoegen"]}>
      <Routes>
        <Route path="/toevoegen" element={<AddScreen />} />
        <Route path="/" element={<p>Home</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  harness.state = null;
  harness.listeners.clear();
});

describe("AddScreen typed custom products", () => {
  it("adds a typed product in one tap, clears search, and never opens a second sheet", () => {
    renderAdd();
    const search = screen.getByRole("searchbox", { name: "Zoek een product" });
    fireEvent.change(search, { target: { value: "Sucadelappen" } });
    fireEvent.click(screen.getByTestId("add-custom"));

    expect(screen.queryByRole("heading", { name: "Nieuw product" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Herkend!" })).toBeNull();
    expect(screen.queryByTestId("new-add")).toBeNull();
    expect(screen.getByTestId("toast").textContent).toContain("Sucadelappen toegevoegd!");
    expect(screen.getByTestId("toast").getAttribute("data-placement")).toBe("bottom");
    expect(screen.getByRole("button", { name: "Ongedaan maken" })).toBeTruthy();
    expect((search as HTMLInputElement).value).toBe("");
    expect(harness.state!.adventure!.items).toEqual([expect.objectContaining({ name: "Sucadelappen", kind: "custom_generic", illustration: "pending" })]);
    expect(screen.getByText("Sucadelappen")).toBeTruthy();
    expect(document.querySelector(".art-placeholder.drawing-pending")).toBeTruthy();
  });

  it("adds the same typed product when Enter is pressed in search", () => {
    renderAdd();
    const search = screen.getByRole("searchbox", { name: "Zoek een product" });
    fireEvent.change(search, { target: { value: "Sucadelappen" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(harness.state!.adventure!.items[0]).toMatchObject({ name: "Sucadelappen", productId: "custom:sucadelap" });
    expect(screen.getByTestId("toast").textContent).toContain("Sucadelappen toegevoegd!");
  });

  it("starts background name lookup, tidy-up and drawing work as soon as the product is on the list", () => {
    renderAdd();
    fireEvent.change(screen.getByRole("searchbox", { name: "Zoek een product" }), { target: { value: "Sucadelappen" } });
    fireEvent.click(screen.getByTestId("add-custom"));

    const pendingLookup = customWork(harness.state!, { status: () => "pending", value: () => null });
    expect(pendingLookup.lookup).toEqual([nameImageLookupKey("Sucadelappen")]);
    expect(pendingLookup.normalize).toEqual([]);
    expect(pendingLookup.illustrate).toEqual([]);

    const readyLookup = customWork(harness.state!, { status: () => "none", value: () => null });
    expect(readyLookup.normalize).toEqual([{ productId: "custom:sucadelap", name: "Sucadelappen" }]);

    harness.state = reducer(harness.state!, {
      type: "enrich-custom",
      productId: "custom:sucadelap",
      result: { displayName: "Sucadelappen", canonicalName: "sucadelap", category: "meat" },
      illustrations: true,
    });
    expect(customWork(harness.state!, { status: () => "none", value: () => null }).illustrate).toEqual([
      { productId: "custom:sucadelap", name: "Sucadelappen" },
    ]);
  });
});
