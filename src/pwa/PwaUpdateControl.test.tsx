/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PwaUpdateControl } from "./PwaUpdateControl";

const checkForPwaUpdate = vi.fn();
const applyPendingUpdate = vi.fn();
const isUpdateReady = vi.fn(() => false);
const listeners = new Set<() => void>();

vi.mock("./register", () => ({
  checkForPwaUpdate: () => checkForPwaUpdate(),
  applyPendingUpdate: () => applyPendingUpdate(),
  isUpdateReady: () => isUpdateReady(),
  subscribeUpdateReady: (listener: () => void) => {
    listeners.add(listener);
    if (isUpdateReady()) listener();
    return () => listeners.delete(listener);
  },
}));

afterEach(() => {
  cleanup();
  checkForPwaUpdate.mockReset();
  applyPendingUpdate.mockReset();
  isUpdateReady.mockReset();
  isUpdateReady.mockReturnValue(false);
  listeners.clear();
  vi.useRealTimers();
});

describe("PwaUpdateControl", () => {
  it("starts as a quiet check link", () => {
    render(<PwaUpdateControl />);
    expect(screen.getByTestId("pwa-update").textContent).toBe("Controleer op update");
  });

  it("shows the newest-version status when a check finds nothing", async () => {
    checkForPwaUpdate.mockResolvedValue("current");
    render(<PwaUpdateControl />);
    fireEvent.click(screen.getByTestId("pwa-update"));
    await waitFor(() => expect(screen.getByTestId("pwa-update-status").textContent).toBe("Je gebruikt de nieuwste versie"));
    expect(applyPendingUpdate).not.toHaveBeenCalled();
  });

  it("treats a missing service worker like the newest version", async () => {
    checkForPwaUpdate.mockResolvedValue("unavailable");
    render(<PwaUpdateControl />);
    fireEvent.click(screen.getByTestId("pwa-update"));
    await waitFor(() => expect(screen.getByTestId("pwa-update-status").textContent).toBe("Je gebruikt de nieuwste versie"));
  });

  it("applies immediately when an explicit check finds an update", async () => {
    let finishApply: (() => void) | undefined;
    checkForPwaUpdate.mockResolvedValue("ready");
    applyPendingUpdate.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishApply = resolve;
        }),
    );
    render(<PwaUpdateControl />);
    fireEvent.click(screen.getByTestId("pwa-update"));
    await waitFor(() => expect(screen.getByTestId("pwa-update-status").textContent).toBe("Bijwerken…"));
    expect(applyPendingUpdate).toHaveBeenCalledTimes(1);
    finishApply?.();
  });

  it("offers Nu bijwerken when an update is already waiting", async () => {
    isUpdateReady.mockReturnValue(true);
    applyPendingUpdate.mockResolvedValue(undefined);
    render(<PwaUpdateControl />);
    expect(screen.getByTestId("pwa-update").textContent).toBe("Nu bijwerken");
    fireEvent.click(screen.getByTestId("pwa-update"));
    await waitFor(() => expect(applyPendingUpdate).toHaveBeenCalledTimes(1));
    expect(checkForPwaUpdate).not.toHaveBeenCalled();
  });

  it("switches to Nu bijwerken when a waiting worker appears", () => {
    render(<PwaUpdateControl />);
    act(() => {
      isUpdateReady.mockReturnValue(true);
      for (const listener of listeners) listener();
    });
    expect(screen.getByTestId("pwa-update").textContent).toBe("Nu bijwerken");
  });
});
