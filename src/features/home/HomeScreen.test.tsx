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
vi.mock("../../components/ItemArt", () => ({
  ItemArt: ({ item }: { item: { id: string } }) => <span data-testid={`resume-art-${item.id}`} />,
}));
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
    expect(screen.queryByText("+ Toevoegen")).toBeNull();
    expect(screen.queryByText("Verder met lijstje")).toBeNull();
  });

  it("puts + Toevoegen above Start speurtocht and drops the old text link", () => {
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
    const summary = screen.getByTestId("open-list");
    const add = screen.getByTestId("add-from-home");
    const start = screen.getByTestId("start-from-home");

    expect(summary.textContent).toContain("Zaterdag");
    expect(summary.textContent).toContain("1 product");
    expect(summary.textContent).toContain("›");
    expect(add.textContent).toContain("Toevoegen");
    expect(add.className).toContain("home-resume-add");
    expect(add.className).toContain("pbtn-quiet");
    expect(start.textContent).toBe("Start speurtocht");
    expect(start.className).toContain("pbtn-primary");
    expect(card.contains(summary)).toBe(true);
    expect(card.contains(add)).toBe(true);
    expect(card.contains(start)).toBe(true);
    expect(summary.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(add.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Lijstje aanvullen")).toBeNull();
    expect(screen.queryByText("Verder met lijstje")).toBeNull();
    expect(screen.getByTestId("new-adventure").textContent).toMatch(/Nieuw lijstje/);
    expect(screen.getByTestId("sticker-preview").textContent).toContain("Vriendjes");
    expect(screen.getByLabelText("Lijstjes")).toBeTruthy();
    expect(screen.getByLabelText("Instellingen voor ouders")).toBeTruthy();
  });

  it("opens the add screen from + Toevoegen", () => {
    state = {
      adventure: draftAdventure,
      stickers: [],
      saved: [],
      mine: [],
      completedAdventures: [],
      settings: { ...defaultSettings, voiceOptInSeen: true },
    };
    renderHome();
    fireEvent.click(screen.getByRole("button", { name: "Toevoegen" }));
    expect(screen.getByText("Toevoegen")).toBeTruthy();
  });

  it("opens the list overview from the tappable summary row", () => {
    state = {
      adventure: draftAdventure,
      stickers: [],
      saved: [],
      mine: [],
      completedAdventures: [],
      settings: { ...defaultSettings, voiceOptInSeen: true },
    };
    renderHome();
    fireEvent.click(screen.getByTestId("open-list"));
    expect(screen.getByText("Controleren")).toBeTruthy();
  });

  it("shows the active-list card for a paused hunt with remaining count and both actions", () => {
    state = {
      adventure: {
        ...draftAdventure,
        phase: "shopping",
        categoryOrder: ["dairy", "bakery", "produce"],
        items: [
          { ...draftAdventure.items[0], id: "found-1", status: "found" },
          { id: "open-1", productId: "brood", name: "Brood", icon: "brood", category: "bakery", quantity: 1, status: "pending" },
          { id: "open-2", productId: "banaan", name: "Banaan", icon: "banaan", category: "produce", quantity: 1, status: "pending" },
          { id: "open-3", productId: "appel", name: "Appel", icon: "appel", category: "produce", quantity: 1, status: "skipped" },
          { id: "open-4", productId: "peer", name: "Peer", icon: "peer", category: "produce", quantity: 1, status: "pending" },
        ],
      },
      stickers: [],
      saved: [],
      mine: [],
      completedAdventures: [],
      settings: { ...defaultSettings, voiceOptInSeen: true },
    };
    renderHome();

    const card = screen.getByTestId("home-resume-card");
    const view = screen.getByTestId("view-list");
    const resume = screen.getByTestId("resume-adventure");

    expect(card.getAttribute("aria-label")).toBe("Je lijstje");
    expect(card.textContent).toContain("Zaterdag");
    expect(card.textContent).toContain("4 nog te vinden");
    expect(screen.getByTestId("resume-art-open-1")).toBeTruthy();
    expect(screen.getByTestId("resume-art-open-2")).toBeTruthy();
    expect(screen.getByTestId("resume-art-open-3")).toBeTruthy();
    expect(screen.queryByTestId("resume-art-found-1")).toBeNull();
    expect(screen.queryByTestId("resume-art-open-4")).toBeNull();
    expect(view.textContent).toContain("Bekijk lijstje");
    expect(view.className).toContain("home-resume-add");
    expect(view.className).toContain("pbtn-quiet");
    expect(resume.textContent).toBe("Verder speuren");
    expect(resume.className).toContain("pbtn-primary");
    expect(card.contains(view)).toBe(true);
    expect(card.contains(resume)).toBe(true);
    expect(view.compareDocumentPosition(resume) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId("open-list").textContent).toContain("›");
    expect(screen.queryByText("Lijstje aanvullen")).toBeNull();
    expect(screen.queryByTestId("add-from-home")).toBeNull();
    expect(screen.queryByTestId("start-from-home")).toBeNull();
    expect(screen.getByTestId("new-adventure").textContent).toMatch(/Nieuw lijstje/);
  });

  it("opens the active list from Bekijk lijstje during a paused hunt", () => {
    state = {
      adventure: { ...draftAdventure, phase: "shopping" },
      stickers: [],
      saved: [],
      mine: [],
      completedAdventures: [],
      settings: { ...defaultSettings, voiceOptInSeen: true },
    };
    renderHome();
    fireEvent.click(screen.getByRole("button", { name: "Bekijk lijstje" }));
    expect(screen.getByText("Controleren")).toBeTruthy();
  });

  it("resumes the hunt from Verder speuren on the paused-hunt card", () => {
    state = {
      adventure: { ...draftAdventure, phase: "shopping" },
      stickers: [],
      saved: [],
      mine: [],
      completedAdventures: [],
      settings: { ...defaultSettings, voiceOptInSeen: true },
    };
    renderHome();
    fireEvent.click(screen.getByTestId("resume-adventure"));
    expect(screen.getByText("Winkel")).toBeTruthy();
  });

  it("shows the version and a quiet update check in Voor ouders", () => {
    state = {
      adventure: null,
      stickers: [],
      saved: [],
      mine: [],
      completedAdventures: [],
      settings: { ...defaultSettings },
    };
    renderHome();
    fireEvent.click(screen.getByLabelText("Instellingen voor ouders"));
    expect(screen.getByTestId("app-version").textContent).toMatch(/^Versie /);
    expect(screen.getByTestId("pwa-update").textContent).toBe("Controleer op update");
    expect(screen.getByTestId("mini-printer").textContent).toContain("Mini-printer");
    expect(screen.getByTestId("mini-printer").textContent).not.toContain("Mini-printer (test)");
  });
});
