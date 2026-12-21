/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CELEBRATION_MS, CompleteScreen } from "./CompleteScreen";

const dispatch = vi.fn();
let practice = false;
let stickerId = "pinguin";
let reducedMotion = true;
let completedAdventures: string[] = [];
let feedbackAsked = true;

vi.mock("motion/react", async (original) => ({
  ...(await original<typeof import("motion/react")>()),
  useReducedMotion: () => reducedMotion,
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
    completedAdventures,
    feedbackAsked,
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
  vi.useRealTimers();
  practice = false;
  stickerId = "pinguin";
  reducedMotion = true;
  completedAdventures = [];
  feedbackAsked = true;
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

  it("keeps a compact hero so the scratch card is the centerpiece", () => {
    renderScreen();
    expect(screen.getByTestId("complete-hero")).toBeTruthy();
    expect(document.querySelector(".chest-wrap")).toBeNull();
    expect(document.querySelector(".complete-stage")).toBeNull();
    expect(screen.getByTestId("scratch-card")).toBeTruthy();
    expect(screen.getByTestId("sticker-prize")).toBeTruthy();
  });

  it("hides the new vriendje behind a scratch card and never shows a percentage", () => {
    renderScreen();
    expect(screen.getByTestId("scratch-card").getAttribute("data-revealed")).toBe("false");
    expect(screen.getByTestId("scratch-foil")).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
    expect(screen.getByText("Kras en kijk wie er is!")).toBeTruthy();
    expect(screen.queryByText("Pip Pinguïn")).toBeNull();
    expect(screen.queryByText(/sticker/i)).toBeNull();
    expect(screen.queryByText(/vrij/i)).toBeNull();
  });

  it("reveals the vriendje from the accessible fallback", () => {
    renderScreen();
    fireEvent.click(screen.getByTestId("scratch-reveal"));
    expect(screen.getByTestId("scratch-card").getAttribute("data-revealed")).toBe("true");
    expect(screen.getByText("Pip Pinguïn")).toBeTruthy();
    expect(screen.queryByText("Kras en kijk wie er is!")).toBeNull();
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

  it("shows the scratch card immediately when motion is reduced", () => {
    reducedMotion = true;
    renderScreen();
    expect(screen.queryByTestId("complete-celebrate")).toBeNull();
    expect(screen.getByTestId("scratch-card")).toBeTruthy();
    expect(screen.getByText("Kras en kijk wie er is!")).toBeTruthy();
    expect(screen.getByTestId("complete-home")).toBeTruthy();
  });

  it("opens with a celebration beat, then the scratch card", () => {
    reducedMotion = false;
    vi.useFakeTimers();
    renderScreen();
    expect(screen.getByTestId("complete-celebrate")).toBeTruthy();
    expect(screen.getByText("Gelukt!")).toBeTruthy();
    expect(screen.queryByTestId("scratch-card")).toBeNull();
    expect(screen.queryByTestId("complete-home")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(CELEBRATION_MS);
    });
    expect(screen.queryByTestId("complete-celebrate")).toBeNull();
    expect(screen.getByTestId("scratch-card")).toBeTruthy();
    expect(screen.getByText("Kras en kijk wie er is!")).toBeTruthy();
    expect(screen.getByTestId("complete-home").textContent).toBe("Naar het begin");
  });

  it("lets a tap skip the celebration beat", () => {
    reducedMotion = false;
    vi.useFakeTimers();
    renderScreen();
    fireEvent.click(screen.getByTestId("complete-continue"));
    expect(screen.getByTestId("scratch-card")).toBeTruthy();
    expect(screen.getByText("Kras en kijk wie er is!")).toBeTruthy();
  });

  it("keeps the feedback invite off the celebration and scratch reveal", () => {
    reducedMotion = false;
    completedAdventures = ["one", "two"];
    feedbackAsked = false;
    vi.useFakeTimers();
    renderScreen();
    expect(screen.queryByTestId("feedback-invite")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(CELEBRATION_MS + 2_000);
    });
    expect(screen.getByTestId("scratch-card")).toBeTruthy();
    expect(screen.queryByTestId("feedback-invite")).toBeNull();
    fireEvent.click(screen.getByTestId("scratch-reveal"));
    expect(screen.queryByTestId("feedback-invite")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1_700);
    });
    expect(screen.getByTestId("feedback-invite")).toBeTruthy();
  });
});
