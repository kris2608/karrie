import {
  BLE_CHUNK_DELAY_MS,
  BLE_CHUNK_SIZE,
  BLE_STEP_DELAY_MS,
  CMD_QUERY_ALL_INFO,
  CMD_QUERY_STATUS,
  KNOWN_PRINTER_CHANNELS,
  OPTIONAL_PRINTER_SERVICES,
} from "./constants";
import { dataViewToBytes, formatPrinterPayload } from "./notify";
import { buildPrintSteps, chunkBytes, type PrinterProtocol } from "./protocol";
import { canvasToPrinterRaster, type PackedRaster } from "./raster";
import { renderTestReceiptCanvas } from "./receipt";

export type PrintProgress = {
  sent: number;
  total: number;
};

export type MiniPrinterSession = {
  readonly id: string;
  readonly name: string;
  readonly connected: boolean;
  disconnect(): void;
  queryPrinter(): Promise<string[]>;
  printRaster(raster: PackedRaster, protocol: PrinterProtocol, onProgress?: (progress: PrintProgress) => void): Promise<void>;
  printCanvas(canvas: HTMLCanvasElement, protocol: PrinterProtocol, onProgress?: (progress: PrintProgress) => void): Promise<void>;
};

export type MiniPrinterConnectOptions = {
  bluetooth?: Bluetooth;
  sleep?: (ms: number) => Promise<void>;
  onNotify?: (line: string) => void;
};

type Channel = {
  write: BluetoothRemoteGATTCharacteristic;
  notify: BluetoothRemoteGATTCharacteristic | null;
};

let activeSession: MiniPrinterSession | null = null;
const notifyLog: string[] = [];
const NOTIFY_LOG_LIMIT = 40;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.bluetooth?.requestDevice === "function";
}

export function isSecureBluetoothContext(): boolean {
  if (typeof window === "undefined") return true;
  if (window.isSecureContext) return true;
  const host = window.location?.hostname;
  return host === "localhost" || host === "127.0.0.1";
}

export function currentMiniPrinter(): MiniPrinterSession | null {
  return activeSession?.connected ? activeSession : null;
}

export function recentPrinterMessages(): string[] {
  return [...notifyLog];
}

function rememberNotify(line: string, onNotify?: (line: string) => void): void {
  notifyLog.push(line);
  if (notifyLog.length > NOTIFY_LOG_LIMIT) notifyLog.shift();
  onNotify?.(line);
}

function bluetoothErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotFoundError") return "Geen printer gekozen.";
    if (error.name === "SecurityError") return "Bluetooth printen heeft een veilige verbinding (https) nodig.";
    if (error.name === "NetworkError") return "De verbinding met de printer is verbroken.";
    if (error.name === "NotSupportedError") return "Deze browser ondersteunt geen Web Bluetooth.";
    if (error.message) return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return "Printen is mislukt.";
}

export function describePrinterError(error: unknown): string {
  return bluetoothErrorMessage(error);
}

function asBufferSource(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

async function writeChunk(characteristic: BluetoothRemoteGATTCharacteristic, chunk: Uint8Array): Promise<void> {
  const payload = asBufferSource(chunk);
  if (characteristic.properties.writeWithoutResponse && typeof characteristic.writeValueWithoutResponse === "function") {
    await characteristic.writeValueWithoutResponse(payload);
    return;
  }
  if (typeof characteristic.writeValueWithResponse === "function") {
    await characteristic.writeValueWithResponse(payload);
    return;
  }
  await characteristic.writeValue(payload);
}

async function writeBytes(
  characteristic: BluetoothRemoteGATTCharacteristic,
  data: Uint8Array,
  sleep: (ms: number) => Promise<void>,
  onProgress?: (progress: PrintProgress) => void,
  progressOffset = 0,
  progressTotal?: number,
): Promise<number> {
  const chunks = chunkBytes(data, BLE_CHUNK_SIZE);
  const total = progressTotal ?? chunks.length;
  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index];
    if (!chunk) continue;
    await writeChunk(characteristic, chunk);
    onProgress?.({ sent: progressOffset + index + 1, total });
    if (index < chunks.length - 1) await sleep(BLE_CHUNK_DELAY_MS);
  }
  return chunks.length;
}

async function findKnownChannel(server: BluetoothRemoteGATTServer): Promise<Channel | null> {
  for (const candidate of KNOWN_PRINTER_CHANNELS) {
    try {
      const service = await server.getPrimaryService(candidate.service);
      const write = await service.getCharacteristic(candidate.write);
      let notify: BluetoothRemoteGATTCharacteristic | null = null;
      try {
        notify = candidate.notify === candidate.write ? write : await service.getCharacteristic(candidate.notify);
      } catch {
        notify = write.properties.notify || write.properties.indicate ? write : null;
      }
      return { write, notify };
    } catch {
      // Try the next LuckPrinter / CatPrint UART.
    }
  }
  return null;
}

async function findFallbackChannel(server: BluetoothRemoteGATTServer): Promise<Channel | null> {
  const services = await server.getPrimaryServices();
  for (const service of services) {
    const characteristics = await service.getCharacteristics();
    const write =
      characteristics.find((item) => item.properties.writeWithoutResponse) ??
      characteristics.find((item) => item.properties.write) ??
      null;
    if (!write) continue;
    const notify = characteristics.find((item) => item.properties.notify || item.properties.indicate) ?? null;
    return { write, notify };
  }
  return null;
}

async function subscribeNotify(
  characteristic: BluetoothRemoteGATTCharacteristic | null,
  onNotify?: (line: string) => void,
): Promise<void> {
  if (!characteristic) return;
  if (!characteristic.properties.notify && !characteristic.properties.indicate) return;
  characteristic.addEventListener("characteristicvaluechanged", (event) => {
    const target = event.target as BluetoothRemoteGATTCharacteristic | null;
    const value = target?.value;
    if (!value) return;
    rememberNotify(formatPrinterPayload(dataViewToBytes(value)), onNotify);
  });
  try {
    await characteristic.startNotifications();
  } catch {
    rememberNotify("Kon printermeldingen niet beluisteren.", onNotify);
  }
}

function createSession(
  device: BluetoothDevice,
  write: BluetoothRemoteGATTCharacteristic,
  sleep: (ms: number) => Promise<void>,
  onNotify?: (line: string) => void,
): MiniPrinterSession {
  const session: MiniPrinterSession = {
    id: device.id,
    name: device.name?.trim() || "Mini-printer",
    get connected() {
      return Boolean(device.gatt?.connected);
    },
    disconnect() {
      device.gatt?.disconnect();
      if (activeSession === session) activeSession = null;
    },
    async queryPrinter() {
      notifyLog.length = 0;
      await writeBytes(write, CMD_QUERY_ALL_INFO, sleep);
      await sleep(220);
      await writeBytes(write, CMD_QUERY_STATUS, sleep);
      await sleep(220);
      return recentPrinterMessages();
    },
    async printRaster(raster, protocol, onProgress) {
      const steps = buildPrintSteps(raster.bytes, raster.height, protocol);
      const total = steps.reduce((sum, item) => sum + chunkBytes(item.bytes, BLE_CHUNK_SIZE).length, 0);
      let sent = 0;
      for (const item of steps) {
        rememberNotify(item.label, onNotify);
        sent += await writeBytes(write, item.bytes, sleep, onProgress, sent, total);
        await sleep(BLE_STEP_DELAY_MS);
      }
      await sleep(280);
    },
    async printCanvas(canvas, protocol, onProgress) {
      await session.printRaster(canvasToPrinterRaster(canvas), protocol, onProgress);
    },
  };

  device.addEventListener("gattserverdisconnected", () => {
    rememberNotify("Printerverbinding verbroken.", onNotify);
    if (activeSession === session) activeSession = null;
  });

  return session;
}

export async function connectMiniPrinter(options: MiniPrinterConnectOptions = {}): Promise<MiniPrinterSession> {
  const bluetooth = options.bluetooth ?? navigator.bluetooth;
  if (!bluetooth) throw new Error("Deze browser ondersteunt geen Web Bluetooth.");
  if (!isSecureBluetoothContext()) throw new Error("Bluetooth printen heeft een veilige verbinding (https) nodig.");

  const existing = currentMiniPrinter();
  if (existing) return existing;

  const sleep = options.sleep ?? defaultSleep;
  const device = await bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [...OPTIONAL_PRINTER_SERVICES],
  });
  if (!device.gatt) throw new Error("Deze printer heeft geen Bluetooth-verbinding.");

  const server = await device.gatt.connect();
  const channel = (await findKnownChannel(server)) ?? (await findFallbackChannel(server));
  if (!channel) {
    device.gatt.disconnect();
    throw new Error("Geen schrijfkanaal gevonden op deze printer.");
  }

  notifyLog.length = 0;
  await subscribeNotify(channel.notify, options.onNotify);
  const session = createSession(device, channel.write, sleep, options.onNotify);
  activeSession = session;
  return session;
}

export async function printTestReceipt(
  session: MiniPrinterSession,
  protocol: PrinterProtocol,
  onProgress?: (progress: PrintProgress) => void,
  now = new Date(),
): Promise<void> {
  const canvas = await renderTestReceiptCanvas(now);
  await session.printCanvas(canvas, protocol, onProgress);
}

/** Test helper: drop the in-memory session between unit tests. */
export function resetMiniPrinterForTests(): void {
  activeSession?.disconnect();
  activeSession = null;
  notifyLog.length = 0;
}
