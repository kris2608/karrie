/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CompleteScreen } from "./CompleteScreen";

const dispatch = vi.fn();
let practice = false;
let stickerId = "pinguin";

vi.mock("motion/react", async (original) => ({
  ...(await original<typeof import("motion/react")>()),
  useReducedMotion: () => true,
}));
vi.mock("../../components/rewards/confetti", () => ({ celebrate: vi.fn() }));
vi.mock("../../feedback/sound", () => ({ playFanfare: vi.fn(), playStickerSound: vi.fn(), unlockAudio: vi.fn() }));
vi.mock("../../feedback/haptics", () => ({ buzz: vi.fn() }));
vi.mock("../../services/analyticsMilestones", () => ({ ensureAdventureCompleted: () => true }));
vi.mock("../../state/AdventureContext", () => ({
  useAdventure: () => ({
    adventure: { id: "a", phase: "done", practice, stickerId, items: [] },
    saved: [],
    stickers: [stickerId],
    completedAdventures: [],
    feedbackAsked: true,
    dispatch,
  }),
}));

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={["/klaar"]}>
      <Routes>
        <Route path="/klaar" element={<CompleteScreen />} />
        <Route path="/" element={<p>Home</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  practice = false;
  stickerId = "pinguin";
});

describe("CompleteScreen", () => {
  it.each([false, true])("shows one calm way home (practice: %s)", (isPractice) => {
    practice = isPractice;
    renderScreen();
    expect(screen.getByText("Gelukt!")).toBeTruthy();
    expect(screen.getByTestId("complete-home").textContent).toBe("Naar het begin");
    expect(screen.queryByText(/Bewaar lijstje|Deel lijstje|Nieuw avontuur/)).toBeNull();
    fireEvent.click(screen.getByTestId("complete-home"));
    expect(screen.getByText("Home")).toBeTruthy();
  });

  it("hides the new sticker behind a scratch card and never shows a percentage", () => {
    renderScreen();
    expect(screen.getByTestId("scratch-card").getAttribute("data-revealed")).toBe("false");
    expect(screen.getByTestId("scratch-foil")).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
    expect(screen.getByText("Kras de sticker vrij!")).toBeTruthy();
    expect(screen.queryByText("Diepvries-pinguïn")).toBeNull();
  });

  it("reveals the sticker from the accessible fallback", () => {
    renderScreen();
    fireEvent.click(screen.getByTestId("scratch-reveal"));
    expect(screen.getByTestId("scratch-card").getAttribute("data-revealed")).toBe("true");
    expect(screen.getByText("Diepvries-pinguïn")).toBeTruthy();
    expect(screen.queryByTestId("scratch-foil")).toBeNull();
    const image = screen.getByTestId("scratch-card").querySelector("img");
    expect(image?.getAttribute("src")).toBe("/stickers/anim/pinguin-anim.webp");
  });

  it("falls back from a legacy finish-screen sticker ID", () => {
    stickerId = "ster";
    renderScreen();
    fireEvent.click(screen.getByTestId("scratch-reveal"));
    const image = screen.getByTestId("scratch-card").querySelector("img");
    expect(image?.getAttribute("src")).toBe("/stickers/anim/pinguin-anim.webp");
  });
});
