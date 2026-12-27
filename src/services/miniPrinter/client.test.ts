/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectMiniPrinter, recentPrinterMessages, resetMiniPrinterForTests } from "./client";
import { BLE_CHUNK_DELAY_MS, BLE_STEP_DELAY_MS, CHAR_FF01_NOTIFY, CHAR_FF02_WRITE, SERVICE_FF00 } from "./constants";

type Written = Uint8Array[];

function bytesFrom(value: BufferSource): Uint8Array {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
}

function mockCharacteristic(uuid: string, properties: Partial<BluetoothCharacteristicProperties>, written: Written) {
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
      written.push(bytesFrom(value));
    },
    async writeValueWithResponse(value: BufferSource) {
      written.push(bytesFrom(value));
    },
    async writeValue(value: BufferSource) {
      written.push(bytesFrom(value));
    },
    async startNotifications() {
      return characteristic;
    },
  };
  return characteristic as unknown as BluetoothRemoteGATTCharacteristic;
}

function mockPrinter(written: Written) {
  const write = mockCharacteristic(CHAR_FF02_WRITE, { writeWithoutResponse: true, write: true }, written);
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
    async requestDevice() {
      return device;
    },
  } as unknown as Bluetooth;
  return { bluetooth, device, write, notify };
}

afterEach(() => {
  resetMiniPrinterForTests();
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
    expect(written.some((chunk) => chunk[0] === 0x1b && chunk[1] === 0x4a && chunk[2] === 0x50)).toBe(true);
    expect([...written.at(-1)!]).toEqual([0x10, 0xff, 0xf1, 0x45]);
    expect(written.every((chunk) => chunk.length <= 100)).toBe(true);
    expect(sleep).toHaveBeenCalledWith(BLE_STEP_DELAY_MS);
    expect(sleep).toHaveBeenCalledWith(BLE_CHUNK_DELAY_MS);
    expect(recentPrinterMessages()).toEqual(
      expect.arrayContaining(["Stap: enable", "Stap: wake", "Stap: density", "Stap: feed/stop", "Stap: stop"]),
    );
    expect(recentPrinterMessages().some((line) => /^Stap: raster \(\d+ chunks\)$/.test(line))).toBe(true);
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
});
