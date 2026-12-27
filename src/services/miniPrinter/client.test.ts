/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectMiniPrinter,
  currentMiniPrinter,
  describePrinterError,
  forgetMiniPrinter,
  printShoppingList,
  printTestReceipt,
  recentPrinterMessages,
  resetMiniPrinterForTests,
} from "./client";
import { BLE_CHUNK_DELAY_MS, BLE_CHUNK_SIZE, BLE_STEP_DELAY_MS, CHAR_FF01_NOTIFY, CHAR_FF02_WRITE, SERVICE_FF00 } from "./constants";
import {
  hasConnectedMiniPrinter,
  MINI_PRINTER_DEVICE_STORAGE_KEY,
  MINI_PRINTER_PAIRED_STORAGE_KEY,
  markMiniPrinterPaired,
  readPairedPrinter,
} from "./printerPairing";

type Written = Uint8Array[];

function bytesFrom(value: BufferSource): Uint8Array {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
}

type WriteImpl = (value: BufferSource) => Promise<void>;

function mockCharacteristic(
  uuid: string,
  properties: Partial<BluetoothCharacteristicProperties>,
  written: Written,
  writes?: { withoutResponse?: WriteImpl; withResponse?: WriteImpl; legacy?: WriteImpl },
) {
  const characteristic = {
    uuid,
    properties: {
      broadcast: false,
      read: false,
      writeWithoutResponse: false,
      write: false,
      notify: false,
      indicate: false,
      authenticatedSignedWrites: false,
      reliableWrite: false,
      writableAuxiliaries: false,
      ...properties,
    },
    value: undefined as DataView | undefined,
    listeners: new Map<string, Set<EventListener>>(),
    addEventListener(type: string, listener: EventListener) {
      const set = this.listeners.get(type) ?? new Set();
      set.add(listener);
      this.listeners.set(type, set);
    },
    async writeValueWithoutResponse(value: BufferSource) {
      if (writes?.withoutResponse) {
        await writes.withoutResponse(value);
        return;
      }
      written.push(bytesFrom(value));
    },
    async writeValueWithResponse(value: BufferSource) {
      if (writes?.withResponse) {
        await writes.withResponse(value);
        return;
      }
      written.push(bytesFrom(value));
    },
    async writeValue(value: BufferSource) {
      if (writes?.legacy) {
        await writes.legacy(value);
        return;
      }
      written.push(bytesFrom(value));
    },
    async startNotifications() {
      return characteristic;
    },
  };
  return characteristic as unknown as BluetoothRemoteGATTCharacteristic;
}

function mockPrinter(
  written: Written,
  writes?: { withoutResponse?: WriteImpl; withResponse?: WriteImpl; legacy?: WriteImpl },
) {
  const write = mockCharacteristic(CHAR_FF02_WRITE, { writeWithoutResponse: true, write: true }, written, writes);
  const notify = mockCharacteristic(CHAR_FF01_NOTIFY, { notify: true }, written);
  const service = {
    uuid: SERVICE_FF00,
    async getCharacteristic(uuid: string) {
      if (uuid === CHAR_FF02_WRITE) return write;
      if (uuid === CHAR_FF01_NOTIFY) return notify;
      throw new Error(`missing ${uuid}`);
    },
  };
  const gatt = {
    connected: false,
    device: null as unknown as BluetoothDevice,
    async connect() {
      gatt.connected = true;
      return gatt;
    },
    disconnect() {
      gatt.connected = false;
    },
    async getPrimaryService(uuid: string) {
      if (uuid === SERVICE_FF00) return service;
      throw new Error(`missing service ${uuid}`);
    },
    async getPrimaryServices() {
      return [service];
    },
  };
  const device = {
    id: "printer-1",
    name: "FICHERO CRAFTS&CO|4777",
    gatt,
    addEventListener() {},
  } as unknown as BluetoothDevice;
  gatt.device = device;
  const bluetooth = {
    requestDevice: vi.fn(async () => device),
    getDevices: vi.fn(async () => [] as BluetoothDevice[]),
  } as unknown as Bluetooth;
  return { bluetooth, device, write, notify };
}

afterEach(() => {
  resetMiniPrinterForTests();
  localStorage.removeItem(MINI_PRINTER_PAIRED_STORAGE_KEY);
  localStorage.removeItem(MINI_PRINTER_DEVICE_STORAGE_KEY);
  vi.unstubAllGlobals();
});

describe("connectMiniPrinter", () => {
  it("pairs through FF00, queries info, and writes a chunked Lujiang job", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    const sleep = vi.fn(async () => undefined);
    const session = await connectMiniPrinter({ bluetooth, sleep });

    expect(session.name).toBe("FICHERO CRAFTS&CO|4777");
    await session.queryPrinter();
    expect(written.some((chunk) => chunk[0] === 0x10 && chunk[1] === 0xff && chunk[2] === 0x70)).toBe(true);
    expect(written.some((chunk) => chunk[0] === 0x10 && chunk[1] === 0xff && chunk[2] === 0x40)).toBe(true);

    written.length = 0;
    sleep.mockClear();
    const raster = { width: 384, height: 3, bytesPerRow: 48, bytes: new Uint8Array(48 * 3) };
    await session.printRaster(raster, "lujiang");
    expect([...written[0]!]).toEqual([0x10, 0xff, 0xf1, 0x03]);
    expect(written[0]).toHaveLength(4);
    expect(written[1]).toHaveLength(12);
    expect([...written[2]!]).toEqual([0x10, 0xff, 0x10, 0x00, 0x01]);
    expect(written.some((chunk) => chunk[0] === 0x10 && chunk[1] === 0xff && chunk[2] === 0x84)).toBe(false);
    expect(written.some((chunk) => chunk[0] === 0x1b && chunk[1] === 0x4a && chunk[2] === 0x80)).toBe(true);
    expect(written.filter((chunk) => chunk[0] === 0x1b && chunk[1] === 0x4a)).toHaveLength(1);
    expect([...written.at(-1)!]).toEqual([0x10, 0xff, 0xf1, 0x45]);
    expect(written.every((chunk) => chunk.length <= BLE_CHUNK_SIZE)).toBe(true);
    expect(BLE_CHUNK_DELAY_MS).toBe(15);
    expect(sleep).toHaveBeenCalledWith(BLE_STEP_DELAY_MS);
    expect(sleep).toHaveBeenCalledWith(BLE_CHUNK_DELAY_MS);
    const rasterChunks = written.slice(3, -2);
    const rasterBytes = Uint8Array.from(rasterChunks.flatMap((chunk) => [...chunk]));
    expect([...rasterBytes.subarray(0, 8)]).toEqual([0x1d, 0x76, 0x30, 0x00, 0x30, 0x00, 0x03, 0x00]);
    expect(rasterBytes).toHaveLength(8 + 48 * 3);
    expect(rasterChunks.every((chunk) => chunk.length <= BLE_CHUNK_SIZE)).toBe(true);
    expect(rasterBytes.some((byte, index) => byte === 0x1b && rasterBytes[index + 1] === 0x4a)).toBe(false);
    expect(recentPrinterMessages()).toEqual(
      expect.arrayContaining([
        "Stap: enable",
        "Stap: wake",
        "Stap: density",
        "Stap: feed/stop",
        "Stap: stop",
        "Schrijfmodus: writeWithoutResponse",
      ]),
    );
    expect(recentPrinterMessages().some((line) => /^Stap: raster \(\d+ chunks\)$/.test(line))).toBe(true);
  });

  it("keeps a tall gapped raster in one GS v 0 and reports progress across 20-byte chunks", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    const sleep = vi.fn(async () => undefined);
    const session = await connectMiniPrinter({ bluetooth, sleep });
    written.length = 0;
    sleep.mockClear();
    const height = 260;
    const bytes = new Uint8Array(48 * height);
    bytes[10 * 48] = 0x80;
    bytes[180 * 48] = 0x80;
    const progress: Array<{ sent: number; total: number }> = [];
    await session.printRaster({ width: 384, height, bytesPerRow: 48, bytes }, "lujiang", (item) => {
      progress.push(item);
    });
    const rasterChunks = written.slice(3, -2);
    const rasterBytes = Uint8Array.from(rasterChunks.flatMap((chunk) => [...chunk]));
    expect([...rasterBytes.subarray(0, 8)]).toEqual([0x1d, 0x76, 0x30, 0x00, 0x30, 0x00, height & 0xff, (height >> 8) & 0xff]);
    expect(rasterBytes).toHaveLength(8 + bytes.length);
    expect(written.filter((chunk) => chunk[0] === 0x1d && chunk[1] === 0x76)).toHaveLength(1);
    expect(written.filter((chunk) => chunk[0] === 0x1b && chunk[1] === 0x4a)).toHaveLength(1);
    expect(written.some((chunk) => chunk[0] === 0x1b && chunk[1] === 0x4a && chunk[2] === 0x80)).toBe(true);
    expect(rasterChunks.length).toBeGreaterThan(1);
    expect(rasterChunks.every((chunk) => chunk.length <= BLE_CHUNK_SIZE)).toBe(true);
    expect(progress.length).toBe(written.length);
    expect(progress.at(-1)).toEqual({ sent: written.length, total: written.length });
    expect(progress[4]?.sent).toBeGreaterThan(progress[3]?.sent ?? 0);
    expect(sleep.mock.calls.filter((call) => call[0] === BLE_CHUNK_DELAY_MS).length).toBe(rasterChunks.length - 1);
    expect(sleep.mock.calls.filter((call) => call[0] === BLE_STEP_DELAY_MS).length).toBe(6);
  });

  it("writes the AiYin FE01 frames separately and includes continuous paper select", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    const sleep = vi.fn(async () => undefined);
    const session = await connectMiniPrinter({ bluetooth, sleep });
    written.length = 0;
    const raster = { width: 384, height: 1, bytesPerRow: 48, bytes: new Uint8Array(48) };
    await session.printRaster(raster, "aiyin");
    expect([...written[0]!]).toEqual([0x10, 0xff, 0x10, 0x00, 0x01]);
    expect([...written[1]!]).toEqual([0x10, 0xff, 0x84, 0x02]);
    expect(written[2]).toHaveLength(12);
    expect([...written[3]!]).toEqual([0x10, 0xff, 0xfe, 0x01]);
    expect(written.some((chunk) => chunk[0] === 0x1d && chunk[1] === 0x0c)).toBe(true);
    expect([...written.at(-1)!]).toEqual([0x10, 0xff, 0xfe, 0x45]);
    expect(recentPrinterMessages()).toEqual(expect.arrayContaining(["Stap: paper", "Stap: enable", "Stap: feed/stop"]));
  });

  it("falls back to writeValueWithResponse after a GATT NotSupportedError", async () => {
    const written: Written = [];
    const withoutResponse = vi.fn(async () => {
      throw new DOMException("GATT operation not permitted.", "NotSupportedError");
    });
    const withResponse = vi.fn(async (value: BufferSource) => {
      written.push(bytesFrom(value));
    });
    const { bluetooth } = mockPrinter(written, { withoutResponse, withResponse });
    const sleep = vi.fn(async () => undefined);
    const session = await connectMiniPrinter({ bluetooth, sleep });
    written.length = 0;
    const raster = { width: 384, height: 1, bytesPerRow: 48, bytes: new Uint8Array(48) };
    await session.printRaster(raster, "lujiang");
    expect(withoutResponse).toHaveBeenCalled();
    expect(withResponse).toHaveBeenCalled();
    expect([...written[0]!]).toEqual([0x10, 0xff, 0xf1, 0x03]);
    expect(recentPrinterMessages()).toEqual(
      expect.arrayContaining([
        "writeWithoutResponse faalde (NotSupportedError: GATT operation not permitted.); val terug op writeValueWithResponse.",
        "Schrijfmodus: writeValueWithResponse",
      ]),
    );
  });

  it("feeds paper with enable, wake, ESC J, and stop only", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    const sleep = vi.fn(async () => undefined);
    const session = await connectMiniPrinter({ bluetooth, sleep });
    written.length = 0;
    await session.feedPaper("lujiang");
    expect(written.map((chunk) => [...chunk])).toEqual([
      [0x10, 0xff, 0xf1, 0x03],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0x1b, 0x4a, 0x50],
      [0x10, 0xff, 0xf1, 0x45],
    ]);
    expect(written.some((chunk) => chunk[0] === 0x1d && chunk[1] === 0x76)).toBe(false);
    expect(written.some((chunk) => chunk[0] === 0x10 && chunk[1] === 0xff && chunk[2] === 0x10)).toBe(false);
    expect(recentPrinterMessages()).toEqual(expect.arrayContaining(["Stap: enable", "Stap: wake", "Stap: feed", "Stap: stop"]));
  });

  it("remembers a successful pairing for later shopping-list prints", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    await connectMiniPrinter({ bluetooth, sleep: async () => undefined });
    expect(hasConnectedMiniPrinter()).toBe(true);
    expect(readPairedPrinter()).toEqual({ id: "printer-1", name: "FICHERO CRAFTS&CO|4777" });
  });

  it("forgets the saved printer and drops the open GATT session", async () => {
    const written: Written = [];
    const { bluetooth, device } = mockPrinter(written);
    const session = await connectMiniPrinter({ bluetooth, sleep: async () => undefined });
    expect(session.connected).toBe(true);
    forgetMiniPrinter();
    expect(hasConnectedMiniPrinter()).toBe(false);
    expect(readPairedPrinter()).toBeNull();
    expect(device.gatt?.connected).toBe(false);
    expect(currentMiniPrinter()).toBeNull();
  });

  it("reuses the in-memory BluetoothDevice without showing the chooser", async () => {
    const written: Written = [];
    const { bluetooth, device } = mockPrinter(written);
    const first = await connectMiniPrinter({ bluetooth, sleep: async () => undefined });
    first.disconnect();
    expect(device.gatt?.connected).toBe(false);
    const second = await connectMiniPrinter({ bluetooth, sleep: async () => undefined, reconnectTimeoutMs: 50 });
    expect(second.connected).toBe(true);
    expect(bluetooth.requestDevice).toHaveBeenCalledTimes(1);
  });

  it("reconnects through getDevices() by saved id without the chooser", async () => {
    const written: Written = [];
    const { bluetooth, device } = mockPrinter(written);
    markMiniPrinterPaired({ id: "printer-1", name: "FICHERO CRAFTS&CO|4777" });
    bluetooth.getDevices = vi.fn(async () => [device]);
    const session = await connectMiniPrinter({ bluetooth, sleep: async () => undefined, reconnectTimeoutMs: 50 });
    expect(session.name).toBe("FICHERO CRAFTS&CO|4777");
    expect(bluetooth.getDevices).toHaveBeenCalledTimes(1);
    expect(bluetooth.requestDevice).not.toHaveBeenCalled();
  });

  it("falls back to requestDevice() when remembered reconnect fails", async () => {
    const written: Written = [];
    const { bluetooth, device } = mockPrinter(written);
    markMiniPrinterPaired({ id: "printer-1", name: "FICHERO CRAFTS&CO|4777" });
    bluetooth.getDevices = vi.fn(async () => [device]);
    device.gatt!.connect = vi
      .fn()
      .mockRejectedValueOnce(new Error("Printer slaapt"))
      .mockImplementation(async () => {
        device.gatt!.connected = true;
        return device.gatt!;
      });
    const session = await connectMiniPrinter({ bluetooth, sleep: async () => undefined, reconnectTimeoutMs: 50 });
    expect(session.connected).toBe(true);
    expect(bluetooth.requestDevice).toHaveBeenCalledTimes(1);
  });

  it("logs the exact Chrome diagnostic when GATT connect throws", async () => {
    const bluetooth = {
      async requestDevice() {
        throw new DOMException("GATT operation failed for unknown reason.", "NetworkError");
      },
    } as unknown as Bluetooth;
    await expect(connectMiniPrinter({ bluetooth })).rejects.toMatchObject({ name: "NetworkError" });
    expect(recentPrinterMessages()).toContain("NetworkError: GATT operation failed for unknown reason.");
  });
});

describe("describePrinterError", () => {
  it("reports missing Web Bluetooth only when the API is absent", () => {
    vi.stubGlobal("navigator", {});
    expect(describePrinterError(new DOMException("GATT operation not permitted.", "NotSupportedError"))).toBe(
      "Deze browser ondersteunt geen Web Bluetooth.",
    );
  });

  it("keeps GATT NotSupportedError distinct from missing Web Bluetooth", () => {
    vi.stubGlobal("navigator", { bluetooth: { requestDevice: async () => undefined } });
    expect(describePrinterError(new DOMException("GATT operation not permitted.", "NotSupportedError"))).toBe(
      "De printer weigerde dit Bluetooth-commando.",
    );
  });
});

describe("print job wake lock", () => {
  function stubWakeLock() {
    const sentinel = { release: vi.fn(async () => undefined) };
    const request = vi.fn(async () => sentinel);
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: { request },
    });
    return { sentinel, request };
  }

  it("acquires and releases a screen wake lock around a test print", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    const session = await connectMiniPrinter({ bluetooth, sleep: async () => undefined });
    const { sentinel, request } = stubWakeLock();
    const printCanvas = vi.spyOn(session, "printCanvas").mockResolvedValue(undefined);
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tagName: string, options?: ElementCreationOptions) => {
      if (tagName !== "canvas") return createElement(tagName, options);
      return {
        width: 0,
        height: 0,
        getContext: () => ({
          fillStyle: "",
          strokeStyle: "",
          lineWidth: 1,
          font: "",
          textAlign: "left",
          textBaseline: "alphabetic",
          fillRect() {},
          strokeRect() {},
          beginPath() {},
          moveTo() {},
          lineTo() {},
          stroke() {},
          save() {},
          restore() {},
          setLineDash() {},
          fillText() {},
        }),
      } as unknown as HTMLCanvasElement;
    });
    await printTestReceipt(session, "lujiang");
    expect(printCanvas).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("screen");
    expect(sentinel.release).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it("releases the screen wake lock when a shopping-list print fails", async () => {
    const { sentinel, request } = stubWakeLock();
    const bluetooth = {
      async requestDevice() {
        throw new DOMException("User cancelled the requestDevice() chooser.", "NotFoundError");
      },
    } as unknown as Bluetooth;
    await expect(
      printShoppingList(
        { name: "Zaterdag", items: [], categoryOrder: [] },
        { bluetooth, protocol: "lujiang" },
      ),
    ).rejects.toMatchObject({ name: "NotFoundError" });
    expect(request).toHaveBeenCalledWith("screen");
    expect(sentinel.release).toHaveBeenCalledTimes(1);
  });

  it("still prints when navigator.wakeLock is absent", async () => {
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: undefined });
    const bluetooth = {
      async requestDevice() {
        throw new DOMException("User cancelled the requestDevice() chooser.", "NotFoundError");
      },
    } as unknown as Bluetooth;
    await expect(
      printShoppingList(
        { name: "Zaterdag", items: [], categoryOrder: [] },
        { bluetooth, protocol: "lujiang" },
      ),
    ).rejects.toMatchObject({ name: "NotFoundError" });
  });
});
