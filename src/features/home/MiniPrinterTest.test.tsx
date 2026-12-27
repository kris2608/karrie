/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MiniPrinterTest } from "./MiniPrinterTest";

const connectMiniPrinter = vi.fn();
const currentMiniPrinter = vi.fn(() => null);
const printTestReceipt = vi.fn();
const recentPrinterMessages = vi.fn(() => [] as string[]);
const isWebBluetoothSupported = vi.fn(() => true);
const isSecureBluetoothContext = vi.fn(() => true);

vi.mock("../../services/miniPrinter", async () => {
  const actual = await vi.importActual<typeof import("../../services/miniPrinter")>("../../services/miniPrinter");
  return {
    ...actual,
    connectMiniPrinter: (...args: unknown[]) => connectMiniPrinter(...args),
    currentMiniPrinter: () => currentMiniPrinter(),
    printTestReceipt: (...args: unknown[]) => printTestReceipt(...args),
    recentPrinterMessages: () => recentPrinterMessages(),
    isWebBluetoothSupported: () => isWebBluetoothSupported(),
    isSecureBluetoothContext: () => isSecureBluetoothContext(),
  };
});

afterEach(() => {
  cleanup();
  connectMiniPrinter.mockReset();
  currentMiniPrinter.mockReset();
  currentMiniPrinter.mockReturnValue(null);
  printTestReceipt.mockReset();
  recentPrinterMessages.mockReset();
  recentPrinterMessages.mockReturnValue([]);
  isWebBluetoothSupported.mockReset();
  isWebBluetoothSupported.mockReturnValue(true);
  isSecureBluetoothContext.mockReset();
  isSecureBluetoothContext.mockReturnValue(true);
});

describe("MiniPrinterTest", () => {
  it("explains when Web Bluetooth is missing", () => {
    isWebBluetoothSupported.mockReturnValue(false);
    render(<MiniPrinterTest />);
    expect(screen.getByTestId("mini-printer-unsupported").textContent).toMatch(/Chrome op Android/);
    expect(screen.queryByTestId("mini-printer-print")).toBeNull();
  });

  it("defaults to the Lujiang protocol and can switch to AiYin", () => {
    render(<MiniPrinterTest />);
    expect(screen.getByTestId("mini-printer-print").textContent).toBe("Verbind & testprint");
    expect(screen.getByTestId("mini-printer-protocol-lujiang").getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByTestId("mini-printer-protocol-aiyin"));
    expect(screen.getByTestId("mini-printer-protocol-aiyin").getAttribute("aria-checked")).toBe("true");
  });

  it("pairs and prints a test slip, then keeps the printer for a second print", async () => {
    const session = {
      id: "p1",
      name: "FICHERO CRAFTS&CO|4777",
      connected: true,
      disconnect: vi.fn(),
      queryPrinter: vi.fn(async () => ["FICHERO CRAFTS&CO|4777"]),
      printRaster: vi.fn(),
      printCanvas: vi.fn(),
    };
    connectMiniPrinter.mockResolvedValue(session);
    printTestReceipt.mockImplementation(async (_session, _protocol, onProgress?: (progress: { sent: number; total: number }) => void) => {
      onProgress?.({ sent: 2, total: 2 });
    });
    recentPrinterMessages.mockReturnValue(["OK"]);

    render(<MiniPrinterTest />);
    fireEvent.click(screen.getByTestId("mini-printer-print"));
    await waitFor(() => expect(screen.getByTestId("mini-printer-status").textContent).toMatch(/Testprint verstuurd/));
    expect(connectMiniPrinter).toHaveBeenCalledTimes(1);
    expect(printTestReceipt).toHaveBeenCalledWith(session, "lujiang", expect.any(Function));
    expect(screen.getByTestId("mini-printer-reply").textContent).toContain("OK");

    currentMiniPrinter.mockReturnValue(session);
    fireEvent.click(screen.getByTestId("mini-printer-protocol-aiyin"));
    expect(screen.getByTestId("mini-printer-print").textContent).toBe("Testprint");
    fireEvent.click(screen.getByTestId("mini-printer-print"));
    await waitFor(() => expect(printTestReceipt).toHaveBeenCalledTimes(2));
    expect(connectMiniPrinter).toHaveBeenCalledTimes(1);
    expect(printTestReceipt).toHaveBeenLastCalledWith(session, "aiyin", expect.any(Function));
  });

  it("shows the exact printer error", async () => {
    connectMiniPrinter.mockRejectedValue(new Error("Geen printer gekozen."));
    render(<MiniPrinterTest />);
    fireEvent.click(screen.getByTestId("mini-printer-print"));
    await waitFor(() => expect(screen.getByTestId("mini-printer-status").textContent).toBe("Geen printer gekozen."));
  });
});
