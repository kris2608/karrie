/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LONG_PRESS, useLongPress } from "./useLongPress";

function Probe({ onLongPress }: { onLongPress: () => void }) {
  const { handlers } = useLongPress(onLongPress);
  return (
    <button type="button" data-testid="tile" {...handlers}>
      Freezer
    </button>
  );
}

function selectTile(tile: HTMLElement) {
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(tile);
  selection?.removeAllRanges();
  selection?.addRange(range);
}

afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
});

describe("long press selection", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("clears a native selection on pointer down and when the hold completes", () => {
    const onLongPress = vi.fn();
    render(<Probe onLongPress={onLongPress} />);
    const tile = screen.getByTestId("tile");

    selectTile(tile);
    expect(window.getSelection()?.rangeCount).toBe(1);
    fireEvent.pointerDown(tile, { button: 0, clientX: 8, clientY: 8 });
    expect(window.getSelection()?.rangeCount).toBe(0);

    selectTile(tile);
    vi.advanceTimersByTime(LONG_PRESS.ms);
    expect(onLongPress).toHaveBeenCalledTimes(1);
    expect(window.getSelection()?.rangeCount).toBe(0);
  });

  it("blocks selectstart while the tile is held", () => {
    render(<Probe onLongPress={() => undefined} />);
    const tile = screen.getByTestId("tile");
    fireEvent.pointerDown(tile, { button: 0, clientX: 8, clientY: 8 });

    const event = new Event("selectstart", { bubbles: true, cancelable: true });
    tile.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);

    fireEvent.pointerUp(tile);
    const after = new Event("selectstart", { bubbles: true, cancelable: true });
    tile.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});
