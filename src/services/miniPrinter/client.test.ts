/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectMiniPrinter, resetMiniPrinterForTests } from "./client";
import { CHAR_FF01_NOTIFY, CHAR_FF02_WRITE, SERVICE_FF00 } from "./constants";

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
    const raster = { width: 384, height: 1, bytesPerRow: 48, bytes: new Uint8Array(48) };
    await session.printRaster(raster, "lujiang");
    const payload = written.reduce((all, chunk) => {
      const next = new Uint8Array(all.length + chunk.length);
      next.set(all);
      next.set(chunk, all.length);
      return next;
    }, new Uint8Array());
    expect([...payload.subarray(0, 4)]).toEqual([0x10, 0xff, 0xf1, 0x03]);
    expect(written.every((chunk) => chunk.length <= 100)).toBe(true);
    expect(sleep).toHaveBeenCalled();
  });
});
