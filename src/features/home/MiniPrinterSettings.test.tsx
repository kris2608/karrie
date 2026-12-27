/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  markMiniPrinterPaired,
  MINI_PRINTER_DEVICE_STORAGE_KEY,
  MINI_PRINTER_PAIRED_STORAGE_KEY,
} from "../../services/miniPrinter";
import { describePrinterSetupError, MiniPrinterSettings } from "./MiniPrinterSettings";

const connectMiniPrinter = vi.fn();
const currentMiniPrinter = vi.fn(() => null);
const printTestReceipt = vi.fn();
const isWebBluetoothSupported = vi.fn(() => true);
const isSecureBluetoothContext = vi.fn(() => true);

vi.mock("../../services/miniPrinter", async () => {
  const actual = await vi.importActual<typeof import("../../services/miniPrinter")>("../../services/miniPrinter");
  return {
    ...actual,
    connectMiniPrinter: (...args: unknown[]) => connectMiniPrinter(...args),
    currentMiniPrinter: () => currentMiniPrinter(),
    printTestReceipt: (...args: unknown[]) => printTestReceipt(...args),
    isWebBluetoothSupported: () => isWebBluetoothSupported(),
    isSecureBluetoothContext: () => isSecureBluetoothContext(),
  };
});

function printerSession(name = "FICHERO CRAFTS&CO|4777") {
  return {
    id: "p1",
    name,
    connected: true,
    disconnect: vi.fn(),
    queryPrinter: vi.fn(async () => []),
    printRaster: vi.fn(),
    printCanvas: vi.fn(),
    feedPaper: vi.fn(),
  };
}

afterEach(() => {
  cleanup();
  localStorage.removeItem(MINI_PRINTER_PAIRED_STORAGE_KEY);
  localStorage.removeItem(MINI_PRINTER_DEVICE_STORAGE_KEY);
  connectMiniPrinter.mockReset();
  currentMiniPrinter.mockReset();
  currentMiniPrinter.mockReturnValue(null);
  printTestReceipt.mockReset();
  isWebBluetoothSupported.mockReset();
  isWebBluetoothSupported.mockReturnValue(true);
  isSecureBluetoothContext.mockReset();
  isSecureBluetoothContext.mockReturnValue(true);
});

describe("MiniPrinterSettings", () => {
  it("explains when Web Bluetooth is missing", () => {
    isWebBluetoothSupported.mockReturnValue(false);
    render(<MiniPrinterSettings />);
    expect(screen.getByTestId("mini-printer").textContent).toContain("Mini-printer");
    expect(screen.getByTestId("mini-printer").textContent).not.toMatch(/test/i);
    expect(screen.getByTestId("mini-printer-unsupported").textContent).toMatch(/Chrome op Android/);
    expect(screen.queryByTestId("mini-printer-pair")).toBeNull();
    expect(screen.queryByTestId("mini-printer-print")).toBeNull();
  });

  it("shows a calm unpaired parent setting without debug controls", () => {
    render(<MiniPrinterSettings />);
    expect(screen.getByTestId("mini-printer").textContent).toContain("Mini-printer");
    expect(screen.getByTestId("mini-printer").textContent).not.toContain("Mini-printer (test)");
    expect(screen.getByText(/grote plaatjes/)).toBeTruthy();
    expect(screen.getByTestId("mini-printer-pair").textContent).toBe("Printer koppelen");
    expect(screen.queryByTestId("mini-printer-print")).toBeNull();
    expect(screen.queryByTestId("mini-printer-forget")).toBeNull();
    expect(screen.queryByTestId("mini-printer-protocol-lujiang")).toBeNull();
    expect(screen.queryByTestId("mini-printer-reply")).toBeNull();
    expect(screen.queryByText("Papier doorschuiven")).toBeNull();
  });

  it("pairs without printing and then shows the remembered printer", async () => {
    const session = printerSession();
    connectMiniPrinter.mockImplementation(async () => {
      markMiniPrinterPaired({ id: session.id, name: session.name });
      currentMiniPrinter.mockReturnValue(session);
      return session;
    });

    render(<MiniPrinterSettings />);
    fireEvent.click(screen.getByTestId("mini-printer-pair"));
    await waitFor(() => expect(screen.getByTestId("mini-printer-paired").textContent).toMatch(/Gekoppeld/));
    expect(connectMiniPrinter).toHaveBeenCalledTimes(1);
    expect(printTestReceipt).not.toHaveBeenCalled();
    expect(screen.getByTestId("mini-printer-paired").textContent).toContain("FICHERO CRAFTS&CO 4777");
    expect(screen.getByText(/naast Delen/)).toBeTruthy();
    expect(screen.getByTestId("mini-printer-print").textContent).toBe("Testprint");
    expect(screen.getByTestId("mini-printer-forget").textContent).toBe("Vergeten");
    expect(screen.getByTestId("mini-printer-status").textContent).toBe("Printer gekoppeld.");
  });

  it("opens already paired from the remembered printer name", () => {
    markMiniPrinterPaired({ id: "p1", name: "Zakprinter" });
    render(<MiniPrinterSettings />);
    expect(screen.getByTestId("mini-printer-paired").textContent).toContain("Zakprinter");
    expect(screen.queryByTestId("mini-printer-pair")).toBeNull();
    expect(screen.getByTestId("mini-printer-print").textContent).toBe("Testprint");
  });

  it("sends a test print from the paired state", async () => {
    const session = printerSession();
    markMiniPrinterPaired({ id: session.id, name: session.name });
    currentMiniPrinter.mockReturnValue(session);
    printTestReceipt.mockResolvedValue(undefined);

    render(<MiniPrinterSettings />);
    fireEvent.click(screen.getByTestId("mini-printer-print"));
    await waitFor(() => expect(screen.getByTestId("mini-printer-status").textContent).toBe("Testprint verstuurd."));
    expect(printTestReceipt).toHaveBeenCalledWith(session, "lujiang");
    expect(connectMiniPrinter).not.toHaveBeenCalled();
  });

  it("forgets the printer and returns to the unpaired setting", () => {
    const session = printerSession();
    markMiniPrinterPaired({ id: session.id, name: session.name });
    currentMiniPrinter.mockReturnValue(session);
    render(<MiniPrinterSettings />);
    fireEvent.click(screen.getByTestId("mini-printer-forget"));
    expect(screen.getByTestId("mini-printer-pair").textContent).toBe("Printer koppelen");
    expect(screen.queryByTestId("mini-printer-paired")).toBeNull();
    expect(localStorage.getItem(MINI_PRINTER_PAIRED_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(MINI_PRINTER_DEVICE_STORAGE_KEY)).toBeNull();
  });

  it("shows a short Dutch note when the Bluetooth picker is cancelled", async () => {
    connectMiniPrinter.mockRejectedValue(new DOMException("User cancelled the requestDevice() chooser.", "NotFoundError"));
    render(<MiniPrinterSettings />);
    fireEvent.click(screen.getByTestId("mini-printer-pair"));
    await waitFor(() => expect(screen.getByTestId("mini-printer-status").textContent).toBe("Geen printer gekozen."));
    expect(screen.getByTestId("mini-printer-pair")).toBeTruthy();
  });

  it("shows a short Dutch note when the printer is off or out of range", async () => {
    markMiniPrinterPaired({ id: "p1", name: "Zakprinter" });
    connectMiniPrinter.mockRejectedValue(new DOMException("GATT Server is disconnected.", "NetworkError"));
    render(<MiniPrinterSettings />);
    fireEvent.click(screen.getByTestId("mini-printer-print"));
    await waitFor(() =>
      expect(screen.getByTestId("mini-printer-status").textContent).toBe("De printer is uit of buiten bereik."),
    );
  });
});

describe("describePrinterSetupError", () => {
  it("keeps pairing errors short and parent-friendly", () => {
    expect(describePrinterSetupError(new DOMException("cancelled", "NotFoundError"))).toBe("Geen printer gekozen.");
    expect(describePrinterSetupError(new DOMException("gone", "NetworkError"))).toBe("De printer is uit of buiten bereik.");
    expect(describePrinterSetupError(new Error("Printerverbinding duurde te lang."))).toBe("De printer is uit of buiten bereik.");
  });
});
