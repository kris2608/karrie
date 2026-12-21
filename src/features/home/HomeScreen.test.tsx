/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Adventure } from "../../domain/types";
import { defaultSettings } from "../../state/reducer";
import { HomeScreen } from "./HomeScreen";

const dispatch = vi.fn();
const huntStart = vi.fn();

const draftAdventure: Adventure = {
  id: "adv",
  name: "Zaterdag",
  phase: "draft",
  createdAt: 1,
  updatedAt: 1,
  categoryOrder: ["dairy"],
  history: [],
  items: [
    {
      id: "item-1",
      productId: "melk",
      name: "Melk",
      icon: "milk",
      category: "dairy",
      quantity: 1,
      status: "pending",
    },
  ],
};

let state: {
  adventure: Adventure | null;
  stickers: string[];
  saved: unknown[];
  mine: unknown[];
  completedAdventures: string[];
  settings: typeof defaultSettings & { voiceOptInSeen?: boolean };
};

vi.mock("../../state/AdventureContext", () => ({
  useAdventure: () => ({ ...state, dispatch }),
}));
vi.mock("../../components/ItemArt", () => ({ ItemArt: () => <span /> }));
vi.mock("../../components/mascot/Karrie", () => ({ Karrie: () => <div /> }));
vi.mock("../../components/scenery/HomeScene", () => ({ HomeScene: () => null }));
vi.mock("../install/InstallCard", () => ({ InstallCard: () => null }));
vi.mock("../shop/useStartHunt", () => ({
  useStartHunt: () => ({ start: huntStart, voiceSheet: null }),
}));
vi.mock("../../services/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("../../services/analyticsMilestones", () => ({ trackFirstHomeViewed: vi.fn() }));
vi.mock("../../services/campaignAttribution", () => ({ attributionEventData: () => ({}) }));

function renderHome() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<HomeScreen />} />
        <Route path="/controleren" element={<p>Controleren</p>} />
        <Route path="/winkel" element={<p>Winkel</p>} />
        <Route path="/toevoegen" element={<p>Toevoegen</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  dispatch.mockReset();
  huntStart.mockReset();
});

describe("HomeScreen", () => {
  it("keeps the first-timer start CTA and skips the active-list card", () => {
    state = {
      adventure: null,
      stickers: [],
      saved: [],
      mine: [],
      completedAdventures: [],
      settings: { ...defaultSettings },
    };
    renderHome();
    expect(screen.getByTestId("new-adventure").textContent).toBe("Start je eerste speurtocht");
    expect(screen.queryByTestId("home-resume-card")).toBeNull();
    expect(screen.queryByText("Lijstje aanvullen")).toBeNull();
    expect(screen.queryByText("Verder met lijstje")).toBeNull();
  });

  it("puts Lijstje aanvullen above Start speurtocht and drops the old text link", () => {
    state = {
      adventure: draftAdventure,
      stickers: ["pinguin"],
      saved: [],
      mine: [],
      completedAdventures: [],
      settings: { ...defaultSettings, voiceOptInSeen: true },
    };
    renderHome();

    const card = screen.getByTestId("home-resume-card");
    const add = screen.getByTestId("resume-adventure");
    const start = screen.getByTestId("start-from-home");

    expect(add.textContent).toContain("Lijstje aanvullen");
    expect(start.textContent).toBe("Start speurtocht");
    expect(card.contains(add)).toBe(true);
    expect(card.contains(start)).toBe(true);
    expect(add.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Verder met lijstje")).toBeNull();
    expect(screen.getByTestId("new-adventure").textContent).toMatch(/Nieuw lijstje/);
    expect(screen.getByTestId("sticker-preview").textContent).toContain("Vriendjes");
  });

  it("opens the active list from Lijstje aanvullen", () => {
    state = {
      adventure: draftAdventure,
      stickers: [],
      saved: [],
      mine: [],
      completedAdventures: [],
      settings: { ...defaultSettings, voiceOptInSeen: true },
    };
    renderHome();
    fireEvent.click(screen.getByRole("button", { name: "Lijstje aanvullen" }));
    expect(screen.getByText("Controleren")).toBeTruthy();
  });

  it("keeps Verder speuren as the shopping resume action", () => {
    state = {
      adventure: { ...draftAdventure, phase: "shopping" },
      stickers: [],
      saved: [],
      mine: [],
      completedAdventures: [],
      settings: { ...defaultSettings, voiceOptInSeen: true },
    };
    renderHome();
    expect(screen.getByTestId("resume-adventure").textContent).toBe("Verder speuren");
    expect(screen.queryByText("Lijstje aanvullen")).toBeNull();
    expect(screen.queryByTestId("home-resume-card")).toBeNull();
  });
});
