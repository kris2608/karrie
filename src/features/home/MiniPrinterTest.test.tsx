/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRINTER_PROTOCOL_STORAGE_KEY } from "../../services/miniPrinter";
import { MiniPrinterTest } from "./MiniPrinterTest";

const connectMiniPrinter = vi.fn();
const currentMiniPrinter = vi.fn(() => null);
const printTestReceipt = vi.fn();
const feedTestPaper = vi.fn();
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
    feedTestPaper: (...args: unknown[]) => feedTestPaper(...args),
    recentPrinterMessages: () => recentPrinterMessages(),
    isWebBluetoothSupported: () => isWebBluetoothSupported(),
    isSecureBluetoothContext: () => isSecureBluetoothContext(),
  };
});

afterEach(() => {
  cleanup();
  localStorage.removeItem(PRINTER_PROTOCOL_STORAGE_KEY);
  connectMiniPrinter.mockReset();
  currentMiniPrinter.mockReset();
  currentMiniPrinter.mockReturnValue(null);
  printTestReceipt.mockReset();
  feedTestPaper.mockReset();
  recentPrinterMessages.mockReset();
  recentPrinterMessages.mockReturnValue([]);
  isWebBluetoothSupported.mockReset();
  isWebBluetoothSupported.mockReturnValue(true);
  isSecureBluetoothContext.mockReset();
  isSecureBluetoothContext.mockReturnValue(true);
  vi.unstubAllGlobals();
});

describe("MiniPrinterTest", () => {
  it("explains when Web Bluetooth is missing", () => {
    isWebBluetoothSupported.mockReturnValue(false);
    render(<MiniPrinterTest />);
    expect(screen.getByTestId("mini-printer-unsupported").textContent).toMatch(/Chrome op Android/);
    expect(screen.queryByTestId("mini-printer-print")).toBeNull();
    expect(screen.queryByTestId("mini-printer-feed")).toBeNull();
  });

  it("defaults to the Lujiang protocol and can switch to AiYin", () => {
    render(<MiniPrinterTest />);
    expect(screen.getByTestId("mini-printer-print").textContent).toBe("Verbind & testprint");
    expect(screen.getByTestId("mini-printer-feed").textContent).toBe("Papier doorschuiven");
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
      feedPaper: vi.fn(),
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

  it("connects and feeds paper without printing a raster", async () => {
    const session = {
      id: "p1",
      name: "FICHERO CRAFTS&CO|4777",
      connected: true,
      disconnect: vi.fn(),
      queryPrinter: vi.fn(async () => ["FICHERO CRAFTS&CO|4777"]),
      printRaster: vi.fn(),
      printCanvas: vi.fn(),
      feedPaper: vi.fn(),
    };
    connectMiniPrinter.mockResolvedValue(session);
    feedTestPaper.mockResolvedValue(undefined);
    recentPrinterMessages.mockReturnValue(["Stap: feed"]);

    render(<MiniPrinterTest />);
    fireEvent.click(screen.getByTestId("mini-printer-feed"));
    await waitFor(() => expect(screen.getByTestId("mini-printer-status").textContent).toMatch(/Papier doorgeschoven/));
    expect(connectMiniPrinter).toHaveBeenCalledTimes(1);
    expect(feedTestPaper).toHaveBeenCalledWith(session, "lujiang");
    expect(printTestReceipt).not.toHaveBeenCalled();
    expect(screen.getByTestId("mini-printer-reply").textContent).toContain("Stap: feed");
  });

  it("keeps the Chrome GATT diagnostic in Printerantwoord", async () => {
    vi.stubGlobal("navigator", { bluetooth: { requestDevice: async () => undefined } });
    connectMiniPrinter.mockRejectedValue(new DOMException("GATT operation not permitted.", "NotSupportedError"));
    recentPrinterMessages.mockReturnValue(["NotSupportedError: GATT operation not permitted."]);
    render(<MiniPrinterTest />);
    fireEvent.click(screen.getByTestId("mini-printer-print"));
    await waitFor(() =>
      expect(screen.getByTestId("mini-printer-status").textContent).toBe("De printer weigerde dit Bluetooth-commando."),
    );
    expect(screen.getByTestId("mini-printer-reply").textContent).toContain("NotSupportedError: GATT operation not permitted.");
    vi.unstubAllGlobals();
  });
});
