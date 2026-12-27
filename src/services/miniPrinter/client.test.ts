/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectMiniPrinter,
  currentMiniPrinter,
  describePrinterError,
  forgetMiniPrinter,
  printShoppingList,
  printTestReceipt,
  readMiniPrinterParentSnapshot,
  recentPrinterMessages,
  refreshMiniPrinterParentState,
  resetMiniPrinterForTests,
  setMiniPrinterPaperType,
  setMiniPrinterShutdownMinutes,
} from "./client";
import {
  BLE_CHUNK_DELAY_MS,
  BLE_CHUNK_SIZE,
  BLE_STEP_DELAY_MS,
  CHAR_FF01_NOTIFY,
  CHAR_FF02_WRITE,
  OPTIONAL_PRINTER_SERVICES,
  SERVICE_FF00,
} from "./constants";
import { MINI_PRINTER_PAPER_STORAGE_KEY, readSavedPaperType } from "./paperType";
import { MINI_PRINTER_HEALTH_STORAGE_KEY } from "./printerStatus";
import {
  hasConnectedMiniPrinter,
  MINI_PRINTER_DEVICE_STORAGE_KEY,
  MINI_PRINTER_PAIRED_STORAGE_KEY,
  markMiniPrinterPaired,
  readPairedPrinter,
} from "./printerPairing";
import {
  hasShutdownPreference,
  MINI_PRINTER_SHUTDOWN_STORAGE_KEY,
  readSavedShutdownMinutes,
  saveShutdownPreference,
} from "./shutdown";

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
    emit(bytes: Uint8Array) {
      const copy = Uint8Array.from(bytes);
      characteristic.value = new DataView(copy.buffer);
      for (const listener of characteristic.listeners.get("characteristicvaluechanged") ?? []) {
        listener({ target: characteristic } as unknown as Event);
      }
    },
  };
  return characteristic as unknown as BluetoothRemoteGATTCharacteristic & { emit(bytes: Uint8Array): void };
}

type PrinterReplies = {
  shutdown?: Uint8Array | null;
  battery?: Uint8Array | null;
  status?: Uint8Array | null;
  allInfo?: Uint8Array | null;
  allInfoChunks?: Uint8Array[];
  autoReply?: boolean;
};

function replyFor(command: Uint8Array, replies: PrinterReplies): Uint8Array | null {
  if (command[0] === 0x10 && command[1] === 0xff && command[2] === 0x13) {
    return replies.shutdown === undefined ? Uint8Array.of(0x00, 0x1e) : replies.shutdown;
  }
  if (command[0] === 0x10 && command[1] === 0xff && command[2] === 0x12) return new TextEncoder().encode("OK");
  if (command[0] === 0x10 && command[1] === 0xff && command[2] === 0x50 && command[3] === 0xf1) {
    return replies.battery === undefined ? Uint8Array.of(0x00, 0x5e) : replies.battery;
  }
  if (command[0] === 0x10 && command[1] === 0xff && command[2] === 0x40) {
    return replies.status === undefined ? Uint8Array.of(0x00) : replies.status;
  }
  if (command[0] === 0x10 && command[1] === 0xff && command[2] === 0x70) {
    return replies.allInfo === undefined ? new TextEncoder().encode("FICHERO CRAFTS&CO|4777|V1.0|88") : replies.allInfo;
  }
  if (command[0] === 0x10 && command[1] === 0xff && command[2] === 0x84) return new TextEncoder().encode("OK");
  return null;
}

function mockPrinter(
  written: Written,
  writes?: { withoutResponse?: WriteImpl; withResponse?: WriteImpl; legacy?: WriteImpl },
  replies: PrinterReplies = {},
) {
  const notify = mockCharacteristic(CHAR_FF01_NOTIFY, { notify: true }, written);
  const autoReply = replies.autoReply !== false;
  const capture: WriteImpl = async (value) => {
    const bytes = bytesFrom(value);
    written.push(bytes);
    if (!autoReply) return;
    if (bytes[0] === 0x10 && bytes[1] === 0xff && bytes[2] === 0x70 && replies.allInfoChunks) {
      for (const chunk of replies.allInfoChunks) {
        queueMicrotask(() => notify.emit(chunk));
      }
      return;
    }
    const reply = replyFor(bytes, replies);
    if (reply) queueMicrotask(() => notify.emit(reply));
  };
  const write = mockCharacteristic(CHAR_FF02_WRITE, { writeWithoutResponse: true, write: true }, written, {
    withoutResponse: writes?.withoutResponse ?? capture,
    withResponse: writes?.withResponse ?? capture,
    legacy: writes?.legacy ?? capture,
  });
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
  localStorage.removeItem(MINI_PRINTER_SHUTDOWN_STORAGE_KEY);
  localStorage.removeItem(MINI_PRINTER_HEALTH_STORAGE_KEY);
  localStorage.removeItem(MINI_PRINTER_PAPER_STORAGE_KEY);
  vi.unstubAllGlobals();
});

describe("connectMiniPrinter", () => {
  it("pairs through FF00, queries info, and writes a chunked Lujiang job", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    const sleep = vi.fn(async () => undefined);
    const session = await connectMiniPrinter({ bluetooth, sleep, commandTimeoutMs: 40 });

    expect(session.name).toBe("FICHERO CRAFTS&CO|4777");
    expect(bluetooth.requestDevice).toHaveBeenCalledWith({
      acceptAllDevices: true,
      optionalServices: [...OPTIONAL_PRINTER_SERVICES],
    });
    expect(recentPrinterMessages()).toEqual(expect.arrayContaining(["Schrijfmodus: writeWithoutResponse"]));
    written.length = 0;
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
      ]),
    );
    expect(recentPrinterMessages().some((line) => /^Stap: raster \(\d+ chunks\)$/.test(line))).toBe(true);
  });

  it("keeps a tall gapped raster in one GS v 0 and reports progress across 20-byte chunks", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    const sleep = vi.fn(async () => undefined);
    const session = await connectMiniPrinter({ bluetooth, sleep, commandTimeoutMs: 40 });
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
    const session = await connectMiniPrinter({ bluetooth, sleep, commandTimeoutMs: 40 });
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
    const session = await connectMiniPrinter({ bluetooth, sleep, commandTimeoutMs: 40 });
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
    const session = await connectMiniPrinter({ bluetooth, sleep, commandTimeoutMs: 40 });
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
    await connectMiniPrinter({ bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
    expect(hasConnectedMiniPrinter()).toBe(true);
    expect(readPairedPrinter()).toEqual({ id: "printer-1", name: "FICHERO CRAFTS&CO|4777" });
  });

  it("forgets the saved printer and drops the open GATT session", async () => {
    const written: Written = [];
    const { bluetooth, device } = mockPrinter(written);
    const session = await connectMiniPrinter({ bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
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
    const first = await connectMiniPrinter({ bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
    first.disconnect();
    expect(device.gatt?.connected).toBe(false);
    const second = await connectMiniPrinter({ bluetooth, sleep: async () => undefined, reconnectTimeoutMs: 50, commandTimeoutMs: 40 });
    expect(second.connected).toBe(true);
    expect(bluetooth.requestDevice).toHaveBeenCalledTimes(1);
  });

  it("reconnects through getDevices() by saved id without the chooser", async () => {
    const written: Written = [];
    const { bluetooth, device } = mockPrinter(written);
    markMiniPrinterPaired({ id: "printer-1", name: "FICHERO CRAFTS&CO|4777" });
    bluetooth.getDevices = vi.fn(async () => [device]);
    const session = await connectMiniPrinter({ bluetooth, sleep: async () => undefined, reconnectTimeoutMs: 50, commandTimeoutMs: 40 });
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
    const session = await connectMiniPrinter({ bluetooth, sleep: async () => undefined, reconnectTimeoutMs: 50, commandTimeoutMs: 40 });
    expect(session.connected).toBe(true);
    expect(bluetooth.requestDevice).toHaveBeenCalledTimes(1);
    expect(bluetooth.requestDevice).toHaveBeenCalledWith({
      filters: [{ name: "FICHERO CRAFTS&CO|4777" }],
      optionalServices: [...OPTIONAL_PRINTER_SERVICES],
    });
  });

  it("filters the Bluetooth chooser to the remembered printer name", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    markMiniPrinterPaired({ id: "printer-1", name: "CRAFTS&CO|4777_BLE" });
    await connectMiniPrinter({ bluetooth, sleep: async () => undefined, reconnectTimeoutMs: 50, commandTimeoutMs: 40 });
    expect(bluetooth.requestDevice).toHaveBeenCalledWith({
      filters: [{ name: "CRAFTS&CO|4777_BLE" }],
      optionalServices: [...OPTIONAL_PRINTER_SERVICES],
    });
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
    const session = await connectMiniPrinter({ bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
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

describe("auto-shutdown, battery, status, and paper type", () => {
  it("sets 30 minutes once on first pair and keeps the proven print frames free of config commands", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    const sleep = vi.fn(async () => undefined);
    const session = await connectMiniPrinter({ bluetooth, sleep, commandTimeoutMs: 40 });
    expect(written.some((chunk) => [...chunk].join(",") === [0x10, 0xff, 0x12, 0x00, 0x1e].join(","))).toBe(true);
    expect(hasShutdownPreference(session)).toBe(true);
    expect(readSavedShutdownMinutes(session)).toBe(30);

    written.length = 0;
    const raster = { width: 384, height: 2, bytesPerRow: 48, bytes: new Uint8Array(96) };
    await session.printRaster(raster, "lujiang");
    expect([...written[0]!]).toEqual([0x10, 0xff, 0xf1, 0x03]);
    expect([...written.at(-1)!]).toEqual([0x10, 0xff, 0xf1, 0x45]);
    expect(written.some((chunk) => chunk[0] === 0x10 && chunk[1] === 0xff && (chunk[2] === 0x12 || chunk[2] === 0x13 || chunk[2] === 0x84))).toBe(
      false,
    );
  });

  it("does not overwrite a manual shutdown choice on a later connect", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written, undefined, { shutdown: Uint8Array.of(0x00, 0x14) });
    const sleep = vi.fn(async () => undefined);
    const session = await connectMiniPrinter({ bluetooth, sleep, commandTimeoutMs: 40 });
    await setMiniPrinterShutdownMinutes(20, { bluetooth, sleep, commandTimeoutMs: 40 });
    expect(readSavedShutdownMinutes(session)).toBe(20);
    session.disconnect();
    written.length = 0;
    await connectMiniPrinter({ bluetooth, sleep, commandTimeoutMs: 40, reconnectTimeoutMs: 50 });
    expect(written.some((chunk) => chunk[0] === 0x10 && chunk[1] === 0xff && chunk[2] === 0x12 && chunk[4] === 0x1e)).toBe(false);
    expect(readSavedShutdownMinutes()).toBe(20);
  });

  it("applies the 30-minute default after the first print if pairing skipped it", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    const sleep = vi.fn(async () => undefined);
    const session = await connectMiniPrinter({ bluetooth, sleep, commandTimeoutMs: 40 });
    saveShutdownPreference(session, null, false);
    written.length = 0;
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
    expect(written.some((chunk) => [...chunk].join(",") === [0x10, 0xff, 0x12, 0x00, 0x1e].join(","))).toBe(true);
    vi.restoreAllMocks();
  });

  it("clears shutdown, health, and paper type when the printer is forgotten", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    await connectMiniPrinter({ bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
    await refreshMiniPrinterParentState();
    await setMiniPrinterPaperType("labels", { bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
    expect(readSavedPaperType()).toBe("labels");
    forgetMiniPrinter();
    expect(hasConnectedMiniPrinter()).toBe(false);
    expect(hasShutdownPreference()).toBe(false);
    expect(readSavedShutdownMinutes()).toBeNull();
    expect(readSavedPaperType()).toBe("continuous");
    expect(readMiniPrinterParentSnapshot().batteryPercent).toBeNull();
  });

  it("reads battery and status for the parent card", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written, undefined, { battery: Uint8Array.of(0x00, 0x5e), status: Uint8Array.of(0x04) });
    await connectMiniPrinter({ bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
    const snapshot = await refreshMiniPrinterParentState();
    expect(snapshot.batteryPercent).toBe(94);
    expect(snapshot.warnings).toContain("Het papier is op");
  });

  it("aborts a print when 10 FF 40 reports an open cover, empty paper, or overheating", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written, undefined, { status: Uint8Array.of(0x02) });
    const session = await connectMiniPrinter({ bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
    const printCanvas = vi.spyOn(session, "printCanvas").mockResolvedValue(undefined);
    await expect(printTestReceipt(session, "lujiang")).rejects.toThrow("Klep van de printer staat open");
    expect(printCanvas).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("still prints when the status query stays silent", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written, undefined, { status: null });
    const session = await connectMiniPrinter({ bluetooth, sleep: async () => undefined, commandTimeoutMs: 25 });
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
    vi.restoreAllMocks();
  });

  it("sends 10 FF 84 00 when the parent picks pre-cut labels", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    await connectMiniPrinter({ bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
    written.length = 0;
    await setMiniPrinterPaperType("labels", { bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
    expect(written.some((chunk) => [...chunk].join(",") === [0x10, 0xff, 0x84, 0x00].join(","))).toBe(true);
    expect(readSavedPaperType()).toBe("labels");
  });

  it("treats an ASCII OK status reply as ready instead of four hardware warnings", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written, undefined, { status: new TextEncoder().encode("OK") });
    const session = await connectMiniPrinter({ bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
    const snapshot = await refreshMiniPrinterParentState();
    expect(snapshot.statusByte).toBe(0);
    expect(snapshot.warnings).toEqual([]);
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
    vi.restoreAllMocks();
  });

  it("collects a chunked 10 FF 70 all-info reply before reading status", async () => {
    const written: Written = [];
    const info = "FICHERO CRAFTS&CO|4777|V3.1.10|88";
    const encoded = new TextEncoder().encode(info);
    const { bluetooth } = mockPrinter(written, undefined, {
      battery: null,
      allInfoChunks: [encoded.subarray(0, 20), encoded.subarray(20)],
      status: Uint8Array.of(0x00),
    });
    await connectMiniPrinter({ bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
    const snapshot = await refreshMiniPrinterParentState();
    expect(snapshot.batteryPercent).toBe(88);
    expect(snapshot.statusByte).toBe(0);
    expect(snapshot.warnings).toEqual([]);
  });

  it("saves shutdown and paper type while disconnected and applies them on the next connect", async () => {
    const written: Written = [];
    const { bluetooth } = mockPrinter(written);
    markMiniPrinterPaired({ id: "printer-1", name: "FICHERO CRAFTS&CO|4777" });
    saveShutdownPreference({ id: "printer-1", name: "FICHERO CRAFTS&CO|4777" }, 30, true);
    await setMiniPrinterShutdownMinutes(20);
    await setMiniPrinterPaperType("labels");
    expect(bluetooth.requestDevice).not.toHaveBeenCalled();
    expect(readSavedShutdownMinutes()).toBe(20);
    expect(readSavedPaperType()).toBe("labels");

    await connectMiniPrinter({ bluetooth, sleep: async () => undefined, commandTimeoutMs: 40 });
    expect(written.some((chunk) => [...chunk].join(",") === [0x10, 0xff, 0x12, 0x00, 0x14].join(","))).toBe(true);
    expect(written.some((chunk) => [...chunk].join(",") === [0x10, 0xff, 0x84, 0x00].join(","))).toBe(true);
    expect(written.some((chunk) => chunk[0] === 0x10 && chunk[1] === 0xff && chunk[2] === 0x12 && chunk[4] === 0x1e)).toBe(false);
  });

  it("keeps pairing alive when shutdown writes fail", async () => {
    const written: Written = [];
    const withoutResponse = vi.fn(async (value: BufferSource) => {
      const bytes = bytesFrom(value);
      written.push(bytes);
      if (bytes[0] === 0x10 && bytes[1] === 0xff && bytes[2] === 0x12) {
        throw new DOMException("GATT Server is disconnected.", "NetworkError");
      }
    });
    const { bluetooth } = mockPrinter(written, { withoutResponse, withResponse: withoutResponse, legacy: withoutResponse });
    const session = await connectMiniPrinter({
      bluetooth,
      sleep: async () => undefined,
      commandTimeoutMs: 25,
    });
    expect(session.connected).toBe(true);
    expect(hasConnectedMiniPrinter()).toBe(true);
  });
});
