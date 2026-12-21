/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CompleteScreen } from "./CompleteScreen";

const dispatch = vi.fn();
let practice = false;

vi.mock("motion/react", async (original) => ({
  ...(await original<typeof import("motion/react")>()),
  useReducedMotion: () => true,
}));
vi.mock("../../components/rewards/confetti", () => ({ celebrate: vi.fn() }));
vi.mock("../../feedback/sound", () => ({ playFanfare: vi.fn() }));
vi.mock("../../feedback/haptics", () => ({ buzz: vi.fn() }));
vi.mock("../../services/analyticsMilestones", () => ({ ensureAdventureCompleted: () => true }));
vi.mock("../../state/AdventureContext", () => ({
  useAdventure: () => ({
    adventure: { id: "a", phase: "done", practice, stickerId: "ster", items: [] },
    saved: [],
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
});

describe("CompleteScreen", () => {
  it.each([false, true])("shows one calm way home (practice: %s)", (isPractice) => {
    practice = isPractice;
    renderScreen();
    expect(screen.getByText("Gelukt!")).toBeTruthy();
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Naar het begin"]);
    expect(screen.queryByText(/Bewaar lijstje|Deel lijstje|Nieuw avontuur/)).toBeNull();
    fireEvent.click(screen.getByTestId("complete-home"));
    expect(screen.getByText("Home")).toBeTruthy();
  });
});
