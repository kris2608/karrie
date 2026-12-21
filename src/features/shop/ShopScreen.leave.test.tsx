/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import type { Adventure } from "../../domain/types";
import { ShopScreen } from "./ShopScreen";

const adventure: Adventure = {
  id: "adv",
  name: "Test",
  phase: "shopping",
  createdAt: 1,
  updatedAt: 1,
  categoryOrder: ["produce"],
  history: [],
  items: [
    {
      id: "item-1",
      productId: "banaan",
      name: "Banaan",
      icon: "banaan",
      category: "produce",
      quantity: 1,
      status: "pending",
    },
  ],
};

vi.mock("../../state/AdventureContext", () => ({
  useAdventure: () => ({
    dispatch: vi.fn(),
    adventure,
    settings: { soundEnabled: false, voiceEnabled: false, voiceOptInSeen: true, smartDiscovery: false, referenceImages: false },
  }),
}));

vi.mock("../../storage/offers", () => ({
  useOfferViews: () => ({ views: new Map(), deals: 0 }),
}));

vi.mock("./useShopVoice", () => ({
  useShopVoice: () => ({
    replay: vi.fn(),
    onFoundSuccess: vi.fn(),
    onGuessCorrect: vi.fn(),
    onGuessWrong: vi.fn(),
    prepareOptIn: vi.fn(),
  }),
}));

vi.mock("../../hooks/useScreenWakeLock", () => ({
  useScreenWakeLock: () => undefined,
}));

vi.mock("../../services/analytics", () => ({
  trackEvent: vi.fn(),
}));

vi.mock("../../services/analyticsMilestones", () => ({
  ensureAdventureStarted: () => true,
}));

vi.mock("../../feedback/sound", () => ({
  unlockAudio: vi.fn(),
}));

function LocationProbe() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname}</p>;
}

afterEach(() => cleanup());

describe("ShopScreen leave", () => {
  it("opens the list from the Lijst pill and asks before leaving from the footer", async () => {
    render(
      <MemoryRouter initialEntries={["/winkel"]}>
        <Routes>
          <Route path="/winkel" element={<ShopScreen />} />
          <Route path="/" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    const listButton = screen.getByTestId("bekijk-lijstje");
    expect(listButton.textContent).toContain("Lijst");
    expect(listButton.querySelector("svg")).toBeTruthy();
    expect(screen.getByTestId("shop-voice-toggle").textContent?.trim()).toBe("");

    fireEvent.click(listButton);
    const list = screen.getByTestId("bekijk-lijstje-sheet");
    const head = list.querySelector(".bekijk-lijstje-head");
    expect(head?.querySelector("h2")?.textContent).toBe("Nog te vinden");
    const tools = [...(head?.querySelectorAll(".bekijk-lijstje-tools button") ?? [])];
    expect(tools.map((button) => button.getAttribute("aria-label"))).toEqual(["Lijst aanpassen", "Sluiten"]);
    expect(tools.every((button) => button.classList.contains("round-s"))).toBe(true);
    expect(screen.queryByLabelText("Stop met speuren")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Nog te vinden" }).querySelector(".sheet-handle [data-testid='sheet-close']")).toBeNull();

    const footer = list.querySelector(".bekijk-lijstje-foot");
    const continueHunt = footer?.querySelector("[data-testid='bekijk-continue']");
    expect(continueHunt?.textContent).toBe("Verder speuren");
    expect(continueHunt?.className).toContain("pbtn-primary");
    expect(continueHunt?.className).toContain("pbtn-l");
    expect(continueHunt?.className).not.toContain("pbtn-secondary");
    const stop = screen.getByTestId("stop-adventure");
    expect(footer?.contains(stop)).toBe(true);
    expect(stop.textContent).toBe("Stoppen met speuren");
    expect(stop.classList.contains("bekijk-stop")).toBe(true);

    fireEvent.click(stop);
    const leave = screen.getByTestId("leave-shop");
    expect(leave.textContent).toContain("Stoppen met speuren?");
    expect(screen.getByTestId("leave-stay").className).toContain("pbtn-primary");
    expect(screen.getByTestId("leave-stay").className).toContain("pbtn-l");
    expect(screen.getByTestId("leave-stay").className).not.toContain("pbtn-secondary");
    expect(screen.getByTestId("leave-stay").className).not.toContain("pbtn-go");
    expect(screen.getByTestId("leave-home").textContent).toBe("Naar het begin");
    expect(screen.getByTestId("leave-home").className).toContain("pbtn-quiet");
    expect(screen.getByRole("dialog", { name: "Stop met speuren" }).querySelector("[data-testid='sheet-close']")).toBeNull();

    fireEvent.click(screen.getByTestId("leave-stay"));
    await waitFor(() => expect(screen.queryByTestId("leave-shop")).toBeNull());
    expect(screen.queryByTestId("where")).toBeNull();
    fireEvent.click(screen.getByTestId("stop-adventure"));
    fireEvent.click(screen.getByTestId("leave-home"));
    expect(screen.getByTestId("where").textContent).toBe("/");
  });
});
