import {
  BLE_CHUNK_DELAY_MS,
  BLE_CHUNK_SIZE,
  BLE_STEP_DELAY_MS,
  CMD_QUERY_ALL_INFO,
  CMD_QUERY_BATTERY,
  CMD_QUERY_STATUS,
  CMD_READ_SHUTDOWN,
  KNOWN_PRINTER_CHANNELS,
  OPTIONAL_PRINTER_SERVICES,
} from "./constants";
import { dataViewToBytes, formatPrinterPayload } from "./notify";
import { encodePaperTypeCommand, readSavedPaperType, savePaperType, type MiniPrinterPaperType } from "./paperType";
import {
  parseBatteryFromAllInfo,
  parseBatteryPercent,
  parsePrinterStatusByte,
  printerStatusAbortMessage,
  printerStatusIsCharging,
  printerStatusWarnings,
  readSavedPrinterHealth,
  savePrinterHealth,
} from "./printerStatus";
import { buildFeedSteps, buildPrintSteps, chunkBytes, type PrinterProtocol, type PrintStep } from "./protocol";
import { canvasToPrinterRaster, type PackedRaster } from "./raster";
import { renderTestReceiptCanvas } from "./receipt";
import { clearMiniPrinterPairing, markMiniPrinterPaired, readPairedPrinter } from "./printerPairing";
import { readSavedPrinterProtocol } from "./protocolPreference";
import {
  DEFAULT_SHUTDOWN_MINUTES,
  encodeShutdownCommand,
  hasShutdownPreference,
  parseShutdownMinutes,
  readSavedShutdownMinutes,
  saveShutdownPreference,
} from "./shutdown";
import {
  renderShoppingListReceiptCanvas,
  shoppingListPrintStore,
  shoppingListPrintTitle,
  shoppingReceiptItemsFromAdventure,
  type ShoppingReceiptInput,
} from "./shoppingReceipt";
import { withPrintScreenWakeLock } from "./wakeLock";
import type { Adventure } from "../../domain/types";

export type PrintProgress = {
  sent: number;
  total: number;
};

export type PrintJobProgress = {
  stage: "connecting" | "printing" | "done";
  percent: number;
};

export type MiniPrinterSession = {
  readonly id: string;
  readonly name: string;
  readonly connected: boolean;
  disconnect(): void;
  queryPrinter(): Promise<string[]>;
  printRaster(raster: PackedRaster, protocol: PrinterProtocol, onProgress?: (progress: PrintProgress) => void): Promise<void>;
  printCanvas(canvas: HTMLCanvasElement, protocol: PrinterProtocol, onProgress?: (progress: PrintProgress) => void): Promise<void>;
  feedPaper(protocol: PrinterProtocol): Promise<void>;
  readShutdownMinutes(): Promise<number | null>;
  setShutdownMinutes(minutes: number): Promise<void>;
  readBatteryPercent(): Promise<number | null>;
  readPrinterStatus(): Promise<number | null>;
  setPaperType(paperType: MiniPrinterPaperType): Promise<void>;
};

export type MiniPrinterConnectOptions = {
  bluetooth?: Bluetooth;
  sleep?: (ms: number) => Promise<void>;
  onNotify?: (line: string) => void;
  /** How long to wait for a remembered printer before falling back to the chooser. */
  reconnectTimeoutMs?: number;
  /** How long to wait for a notify reply to a config/status command. */
  commandTimeoutMs?: number;
};

export type MiniPrinterParentSnapshot = {
  shutdownMinutes: number | null;
  batteryPercent: number | null;
  statusByte: number | null;
  warnings: string[];
  charging: boolean;
  paperType: MiniPrinterPaperType;
};

/** Default wait for in-memory / getDevices() reconnect before showing the chooser. */
export const PRINTER_RECONNECT_TIMEOUT_MS = 4000;
/** Short wait for LuckPrinter notify replies to config and status commands. */
export const PRINTER_COMMAND_TIMEOUT_MS = 450;
/** Pause after `10 FF F1 45` before any shutdown/status command. */
export const PRINTER_POST_PRINT_SETTLE_MS = 220;
/** Drain gap so a late `"OK"` notify cannot bleed into the next config/status query. */
export const PRINTER_COMMAND_SETTLE_MS = 80;
/** Idle wait while collecting a multi-chunk `10 FF 70` all-info reply. */
export const PRINTER_ALL_INFO_IDLE_MS = 250;

type Channel = {
  write: BluetoothRemoteGATTCharacteristic;
  notify: BluetoothRemoteGATTCharacteristic | null;
};

type WriteMode = "writeWithoutResponse" | "writeValueWithResponse" | "writeValue";

type WriteState = {
  forceWithResponse: boolean;
  loggedMode: WriteMode | null;
};

let activeSession: MiniPrinterSession | null = null;
let lastDevice: BluetoothDevice | null = null;
let pendingNotify: ((bytes: Uint8Array | null) => void) | null = null;
let commandTimeoutMs = PRINTER_COMMAND_TIMEOUT_MS;
let activeSleep: (ms: number) => Promise<void> = defaultSleep;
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

/** Shopping-list print is offered only when Web Bluetooth can actually run. */
export function isMiniPrinterSupported(): boolean {
  return isWebBluetoothSupported() && isSecureBluetoothContext();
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

export function formatBluetoothDiagnostic(error: unknown): string | null {
  if (error instanceof DOMException) {
    return error.message ? `${error.name}: ${error.message}` : error.name;
  }
  return null;
}

function rememberBluetoothDiagnostic(error: unknown, onNotify?: (line: string) => void): void {
  const diagnostic = formatBluetoothDiagnostic(error);
  if (diagnostic) rememberNotify(diagnostic, onNotify);
}

function bluetoothErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotFoundError") return "Geen printer gekozen.";
    if (error.name === "SecurityError") return "Bluetooth printen heeft een veilige verbinding (https) nodig.";
    if (error.name === "NetworkError") return "De verbinding met de printer is verbroken.";
    if (error.name === "NotSupportedError") {
      if (!isWebBluetoothSupported()) return "Deze browser ondersteunt geen Web Bluetooth.";
      return "De printer weigerde dit Bluetooth-commando.";
    }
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

function isNotSupportedError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotSupportedError";
}

function canWriteWithoutResponse(characteristic: BluetoothRemoteGATTCharacteristic): boolean {
  return characteristic.properties.writeWithoutResponse && typeof characteristic.writeValueWithoutResponse === "function";
}

async function writeWithResponse(
  characteristic: BluetoothRemoteGATTCharacteristic,
  payload: Uint8Array<ArrayBuffer>,
): Promise<WriteMode> {
  if (typeof characteristic.writeValueWithResponse === "function") {
    await characteristic.writeValueWithResponse(payload);
    return "writeValueWithResponse";
  }
  await characteristic.writeValue(payload);
  return "writeValue";
}

function logWriteMode(state: WriteState, mode: WriteMode, onNotify?: (line: string) => void): void {
  if (state.loggedMode === mode) return;
  state.loggedMode = mode;
  rememberNotify(`Schrijfmodus: ${mode}`, onNotify);
}

async function writeChunk(
  characteristic: BluetoothRemoteGATTCharacteristic,
  chunk: Uint8Array,
  state: WriteState,
  onNotify?: (line: string) => void,
): Promise<void> {
  const payload = asBufferSource(chunk);

  if (!state.forceWithResponse && canWriteWithoutResponse(characteristic)) {
    try {
      await characteristic.writeValueWithoutResponse(payload);
      logWriteMode(state, "writeWithoutResponse", onNotify);
      return;
    } catch (error) {
      if (!isNotSupportedError(error)) {
        rememberBluetoothDiagnostic(error, onNotify);
        throw error;
      }
      state.forceWithResponse = true;
      rememberNotify(
        `writeWithoutResponse faalde (${formatBluetoothDiagnostic(error)}); val terug op writeValueWithResponse.`,
        onNotify,
      );
    }
  }

  try {
    const mode = await writeWithResponse(characteristic, payload);
    logWriteMode(state, mode, onNotify);
  } catch (error) {
    rememberBluetoothDiagnostic(error, onNotify);
    throw error;
  }
}

async function writeBytes(
  characteristic: BluetoothRemoteGATTCharacteristic,
  data: Uint8Array,
  sleep: (ms: number) => Promise<void>,
  state: WriteState,
  onNotify?: (line: string) => void,
  onProgress?: (progress: PrintProgress) => void,
  progressOffset = 0,
  progressTotal?: number,
): Promise<number> {
  const chunks = chunkBytes(data, BLE_CHUNK_SIZE);
  const total = progressTotal ?? chunks.length;
  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index];
    if (!chunk) continue;
    await writeChunk(characteristic, chunk, state, onNotify);
    onProgress?.({ sent: progressOffset + index + 1, total });
    if (index < chunks.length - 1) await sleep(BLE_CHUNK_DELAY_MS);
  }
  return chunks.length;
}

async function writeSteps(
  characteristic: BluetoothRemoteGATTCharacteristic,
  steps: readonly PrintStep[],
  sleep: (ms: number) => Promise<void>,
  state: WriteState,
  onNotify?: (line: string) => void,
  onProgress?: (progress: PrintProgress) => void,
): Promise<void> {
  const total = steps.reduce((sum, item) => sum + chunkBytes(item.bytes, BLE_CHUNK_SIZE).length, 0);
  let sent = 0;
  for (const item of steps) {
    rememberNotify(item.label, onNotify);
    sent += await writeBytes(characteristic, item.bytes, sleep, state, onNotify, onProgress, sent, total);
    await sleep(BLE_STEP_DELAY_MS);
  }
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

function settlePendingNotify(bytes: Uint8Array | null): void {
  const waiter = pendingNotify;
  pendingNotify = null;
  waiter?.(bytes);
}

function waitForPrinterNotify(timeoutMs: number): Promise<Uint8Array | null> {
  settlePendingNotify(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pendingNotify === finish) pendingNotify = null;
      resolve(null);
    }, timeoutMs);
    const finish = (bytes: Uint8Array | null) => {
      clearTimeout(timer);
      resolve(bytes);
    };
    pendingNotify = finish;
  });
}

function concatNotifyChunks(chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const payload = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    payload.set(chunk, offset);
    offset += chunk.length;
  }
  return payload;
}

function allInfoLooksComplete(bytes: Uint8Array): boolean {
  const text = new TextDecoder().decode(bytes).replace(/\0/g, "").trim();
  const parts = text.split("|");
  // Require a pipe-delimited payload so a 20-byte split of `|4777` is not treated as `|47`.
  return parts.length >= 3 && /^\d{1,3}$/.test(parts.at(-1)?.trim() ?? "");
}

/** Collect 20-byte `10 FF 70` chunks until a trailing `|percent` or a short idle gap. */
function waitForAllInfoNotify(timeoutMs: number, idleMs: number): Promise<Uint8Array | null> {
  settlePendingNotify(null);
  return new Promise((resolve) => {
    const chunks: Uint8Array[] = [];
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    const collected = () => (chunks.length === 0 ? null : concatNotifyChunks(chunks));
    const finish = (bytes: Uint8Array | null) => {
      if (idleTimer) clearTimeout(idleTimer);
      clearTimeout(overallTimer);
      if (pendingNotify === onChunk) pendingNotify = null;
      resolve(bytes);
    };
    const onChunk = (bytes: Uint8Array | null) => {
      if (bytes == null) {
        finish(collected());
        return;
      }
      chunks.push(bytes);
      const payload = concatNotifyChunks(chunks);
      if (allInfoLooksComplete(payload)) {
        finish(payload);
        return;
      }
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => finish(payload), idleMs);
      pendingNotify = onChunk;
    };
    const overallTimer = setTimeout(() => finish(collected()), timeoutMs + idleMs);
    pendingNotify = onChunk;
  });
}

async function settlePrinterCommands(sleep: (ms: number) => Promise<void>): Promise<void> {
  try {
    await sleep(PRINTER_COMMAND_SETTLE_MS);
  } catch {
    // Ignore a cancelled settle.
  }
  settlePendingNotify(null);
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
    const bytes = dataViewToBytes(value);
    rememberNotify(formatPrinterPayload(bytes), onNotify);
    settlePendingNotify(bytes);
  });
  try {
    await characteristic.startNotifications();
  } catch {
    rememberNotify("Kon printermeldingen niet beluisteren.", onNotify);
  }
}

async function writeCommandAndWait(
  write: BluetoothRemoteGATTCharacteristic,
  command: Uint8Array,
  sleep: (ms: number) => Promise<void>,
  writeState: WriteState,
  onNotify: ((line: string) => void) | undefined,
  timeoutMs: number,
): Promise<Uint8Array | null> {
  const pending = waitForPrinterNotify(timeoutMs);
  await writeBytes(write, command, sleep, writeState, onNotify);
  return pending;
}

async function writeAllInfoAndWait(
  write: BluetoothRemoteGATTCharacteristic,
  sleep: (ms: number) => Promise<void>,
  writeState: WriteState,
  onNotify: ((line: string) => void) | undefined,
  timeoutMs: number,
): Promise<Uint8Array | null> {
  const pending = waitForAllInfoNotify(timeoutMs, PRINTER_ALL_INFO_IDLE_MS);
  await writeBytes(write, CMD_QUERY_ALL_INFO, sleep, writeState, onNotify);
  return pending;
}

function createSession(
  device: BluetoothDevice,
  write: BluetoothRemoteGATTCharacteristic,
  sleep: (ms: number) => Promise<void>,
  onNotify?: (line: string) => void,
): MiniPrinterSession {
  const writeState: WriteState = { forceWithResponse: false, loggedMode: null };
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
      await writeBytes(write, CMD_QUERY_ALL_INFO, sleep, writeState, onNotify);
      await sleep(220);
      await writeBytes(write, CMD_QUERY_STATUS, sleep, writeState, onNotify);
      await sleep(220);
      return recentPrinterMessages();
    },
    async printRaster(raster, protocol, onProgress) {
      await writeSteps(write, buildPrintSteps(raster.bytes, raster.height, protocol), sleep, writeState, onNotify, onProgress);
      await sleep(280);
    },
    async printCanvas(canvas, protocol, onProgress) {
      await session.printRaster(canvasToPrinterRaster(canvas), protocol, onProgress);
    },
    async feedPaper(protocol) {
      await writeSteps(write, buildFeedSteps(protocol), sleep, writeState, onNotify);
      await sleep(280);
    },
    async readShutdownMinutes() {
      try {
        const bytes = await writeCommandAndWait(write, CMD_READ_SHUTDOWN, sleep, writeState, onNotify, commandTimeoutMs);
        return parseShutdownMinutes(bytes);
      } catch {
        return null;
      }
    },
    async setShutdownMinutes(minutes) {
      const pending = waitForPrinterNotify(Math.min(commandTimeoutMs, 280));
      await writeBytes(write, encodeShutdownCommand(minutes), sleep, writeState, onNotify);
      await pending;
      await settlePrinterCommands(sleep);
    },
    async readBatteryPercent() {
      try {
        const bytes = await writeCommandAndWait(write, CMD_QUERY_BATTERY, sleep, writeState, onNotify, commandTimeoutMs);
        const parsed = parseBatteryPercent(bytes);
        if (parsed != null) return parsed;
      } catch {
        // Fall through to the all-info query.
      }
      try {
        await settlePrinterCommands(sleep);
        const bytes = await writeAllInfoAndWait(write, sleep, writeState, onNotify, commandTimeoutMs);
        return parseBatteryFromAllInfo(bytes);
      } catch {
        return null;
      }
    },
    async readPrinterStatus() {
      try {
        const bytes = await writeCommandAndWait(write, CMD_QUERY_STATUS, sleep, writeState, onNotify, commandTimeoutMs);
        return parsePrinterStatusByte(bytes);
      } catch {
        return null;
      }
    },
    async setPaperType(paperType) {
      const pending = waitForPrinterNotify(Math.min(commandTimeoutMs, 280));
      await writeBytes(write, encodePaperTypeCommand(paperType), sleep, writeState, onNotify);
      await pending;
      await settlePrinterCommands(sleep);
    },
  };

  device.addEventListener("gattserverdisconnected", () => {
    rememberNotify("Printerverbinding verbroken.", onNotify);
    if (activeSession === session) activeSession = null;
  });

  return session;
}

function craftsPrinterName(name: string | undefined): boolean {
  const value = name?.toLowerCase() ?? "";
  return value.includes("4777") || value.includes("crafts") || value.includes("fichero");
}

function pickRememberedDevice(devices: readonly BluetoothDevice[], remembered: { id: string; name: string } | null): BluetoothDevice | null {
  if (remembered?.id) {
    const byId = devices.find((device) => device.id === remembered.id);
    if (byId) return byId;
  }
  if (remembered?.name) {
    const byName = devices.find((device) => device.name === remembered.name);
    if (byName) return byName;
  }
  return devices.find((device) => craftsPrinterName(device.name)) ?? null;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(label)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function openPrinterSession(
  device: BluetoothDevice,
  sleep: (ms: number) => Promise<void>,
  onNotify: ((line: string) => void) | undefined,
  timeoutMs: number | null,
): Promise<MiniPrinterSession> {
  if (!device.gatt) throw new Error("Deze printer heeft geen Bluetooth-verbinding.");
  const server = timeoutMs == null ? await device.gatt.connect() : await withTimeout(device.gatt.connect(), timeoutMs, "Printerverbinding duurde te lang.");
  const channel = (await findKnownChannel(server)) ?? (await findFallbackChannel(server));
  if (!channel) {
    device.gatt.disconnect();
    throw new Error("Geen schrijfkanaal gevonden op deze printer.");
  }

  notifyLog.length = 0;
  await subscribeNotify(channel.notify, onNotify);
  const session = createSession(device, channel.write, sleep, onNotify);
  activeSession = session;
  lastDevice = device;
  markMiniPrinterPaired({ id: device.id, name: device.name });
  return session;
}

async function tryRememberedDevice(
  device: BluetoothDevice | null | undefined,
  sleep: (ms: number) => Promise<void>,
  onNotify: ((line: string) => void) | undefined,
  timeoutMs: number,
): Promise<MiniPrinterSession | null> {
  if (!device?.gatt) return null;
  try {
    return await openPrinterSession(device, sleep, onNotify, timeoutMs);
  } catch (error) {
    rememberBluetoothDiagnostic(error, onNotify);
    try {
      device.gatt.disconnect();
    } catch {
      // A sleeping printer can throw while dropping a half-open GATT link.
    }
    if (activeSession && !activeSession.connected) activeSession = null;
    return null;
  }
}

async function maybeApplyShutdownPreference(session: MiniPrinterSession): Promise<void> {
  const saved = readSavedShutdownMinutes(session);
  if (saved != null) {
    await session.setShutdownMinutes(saved);
    saveShutdownPreference(session, saved, true);
    return;
  }
  if (hasShutdownPreference(session)) return;
  await session.setShutdownMinutes(DEFAULT_SHUTDOWN_MINUTES);
  saveShutdownPreference(session, DEFAULT_SHUTDOWN_MINUTES, true);
}

async function maybeApplySavedPaperType(session: MiniPrinterSession): Promise<void> {
  await session.setPaperType(readSavedPaperType());
}

/** Best-effort first-use setup. Never throws into pairing or printing. */
async function afterPrinterReady(session: MiniPrinterSession, sleep: (ms: number) => Promise<void>): Promise<void> {
  try {
    await maybeApplyShutdownPreference(session);
  } catch {
    // Unsupported firmware must not break pairing.
  }
  try {
    await maybeApplySavedPaperType(session);
  } catch {
    // Paper-type select is optional on continuous 4777_BLE rolls.
  }
  try {
    await sleep(0);
  } catch {
    // Ignore a cancelled settle.
  }
}

async function afterPrintJob(session: MiniPrinterSession, sleep: (ms: number) => Promise<void> = defaultSleep): Promise<void> {
  try {
    await sleep(PRINTER_POST_PRINT_SETTLE_MS);
    await maybeApplyShutdownPreference(session);
  } catch {
    // First-use shutdown must never undo a finished print.
  }
}

async function assertPrinterReadyToPrint(session: MiniPrinterSession): Promise<void> {
  let status: number | null = null;
  try {
    status = await session.readPrinterStatus();
  } catch {
    return;
  }
  if (status == null) return;
  savePrinterHealth({ statusByte: status });
  const message = printerStatusAbortMessage(status);
  if (message) throw new Error(message);
}

export function readMiniPrinterParentSnapshot(): MiniPrinterParentSnapshot {
  const health = readSavedPrinterHealth();
  return {
    shutdownMinutes: readSavedShutdownMinutes(),
    batteryPercent: health.batteryPercent,
    statusByte: health.statusByte,
    warnings: printerStatusWarnings(health.statusByte),
    charging: printerStatusIsCharging(health.statusByte),
    paperType: readSavedPaperType(),
  };
}

/** Read live shutdown, battery, and status after a Voor ouders connection. */
export async function refreshMiniPrinterParentState(): Promise<MiniPrinterParentSnapshot> {
  const session = currentMiniPrinter();
  if (!session || typeof session.readShutdownMinutes !== "function") return readMiniPrinterParentSnapshot();
  try {
    await maybeApplyShutdownPreference(session);
  } catch {
    // Keep showing the last known parent settings.
  }
  await settlePrinterCommands(activeSleep);
  try {
    const minutes = await session.readShutdownMinutes();
    if (minutes != null) saveShutdownPreference(session, minutes, hasShutdownPreference(session) || minutes === DEFAULT_SHUTDOWN_MINUTES);
  } catch {
    // Timeout or unsupported read leaves the stored value.
  }
  await settlePrinterCommands(activeSleep);
  try {
    const batteryPercent = await session.readBatteryPercent();
    if (batteryPercent != null) savePrinterHealth({ batteryPercent });
  } catch {
    // Battery is informational.
  }
  await settlePrinterCommands(activeSleep);
  try {
    const statusByte = await session.readPrinterStatus();
    if (statusByte != null) savePrinterHealth({ statusByte });
  } catch {
    // Status is informational unless a print job sees a fault.
  }
  return readMiniPrinterParentSnapshot();
}

export async function setMiniPrinterShutdownMinutes(
  minutes: number,
  _options: MiniPrinterConnectOptions = {},
): Promise<MiniPrinterParentSnapshot> {
  const live = currentMiniPrinter();
  if (!live) {
    saveShutdownPreference(readPairedPrinter(), minutes, true);
    return readMiniPrinterParentSnapshot();
  }
  await live.setShutdownMinutes(minutes);
  saveShutdownPreference(live, minutes, true);
  try {
    const verified = await live.readShutdownMinutes();
    if (verified != null) saveShutdownPreference(live, verified, true);
  } catch {
    // Keep the chosen minutes when the printer stays silent.
  }
  return readMiniPrinterParentSnapshot();
}

export async function setMiniPrinterPaperType(
  paperType: MiniPrinterPaperType,
  _options: MiniPrinterConnectOptions = {},
): Promise<MiniPrinterParentSnapshot> {
  savePaperType(paperType);
  const live = currentMiniPrinter();
  if (!live) return readMiniPrinterParentSnapshot();
  try {
    await live.setPaperType(paperType);
  } catch {
    // Remember the parent choice even if this firmware ignores 10 FF 84.
  }
  return readMiniPrinterParentSnapshot();
}

export async function connectMiniPrinter(options: MiniPrinterConnectOptions = {}): Promise<MiniPrinterSession> {
  const bluetooth = options.bluetooth ?? navigator.bluetooth;
  if (!bluetooth) throw new Error("Deze browser ondersteunt geen Web Bluetooth.");
  if (!isSecureBluetoothContext()) throw new Error("Bluetooth printen heeft een veilige verbinding (https) nodig.");

  const sleep = options.sleep ?? defaultSleep;
  const timeoutMs = options.reconnectTimeoutMs ?? PRINTER_RECONNECT_TIMEOUT_MS;
  commandTimeoutMs = options.commandTimeoutMs ?? PRINTER_COMMAND_TIMEOUT_MS;
  activeSleep = sleep;

  const existing = currentMiniPrinter();
  if (existing) {
    await afterPrinterReady(existing, sleep);
    return existing;
  }

  const fromMemory = await tryRememberedDevice(lastDevice, sleep, options.onNotify, timeoutMs);
  if (fromMemory) {
    await afterPrinterReady(fromMemory, sleep);
    return fromMemory;
  }

  if (typeof bluetooth.getDevices === "function") {
    try {
      const devices = await withTimeout(bluetooth.getDevices(), timeoutMs, "Bekende printers ophalen duurde te lang.");
      const remembered = pickRememberedDevice(devices, readPairedPrinter());
      if (remembered && remembered !== lastDevice) {
        const fromKnown = await tryRememberedDevice(remembered, sleep, options.onNotify, timeoutMs);
        if (fromKnown) {
          await afterPrinterReady(fromKnown, sleep);
          return fromKnown;
        }
      }
    } catch (error) {
      rememberBluetoothDiagnostic(error, options.onNotify);
    }
  }

  try {
    const rememberedName = readPairedPrinter()?.name?.trim();
    const device = await bluetooth.requestDevice(
      rememberedName
        ? { filters: [{ name: rememberedName }], optionalServices: [...OPTIONAL_PRINTER_SERVICES] }
        : { acceptAllDevices: true, optionalServices: [...OPTIONAL_PRINTER_SERVICES] },
    );
    const session = await openPrinterSession(device, sleep, options.onNotify, null);
    await afterPrinterReady(session, sleep);
    return session;
  } catch (error) {
    rememberBluetoothDiagnostic(error, options.onNotify);
    throw error;
  }
}

export async function printTestReceipt(
  session: MiniPrinterSession,
  protocol: PrinterProtocol,
  onProgress?: (progress: PrintProgress) => void,
  now = new Date(),
): Promise<void> {
  await assertPrinterReadyToPrint(session);
  await withPrintScreenWakeLock(async () => {
    const canvas = await renderTestReceiptCanvas(now);
    await session.printCanvas(canvas, protocol, onProgress);
  });
  markMiniPrinterPaired({ id: session.id, name: session.name });
  await afterPrintJob(session, activeSleep);
}

export async function feedTestPaper(session: MiniPrinterSession, protocol: PrinterProtocol): Promise<void> {
  await session.feedPaper(protocol);
  markMiniPrinterPaired({ id: session.id, name: session.name });
}

export type PrintShoppingListOptions = {
  protocol?: PrinterProtocol;
  bluetooth?: Bluetooth;
  sleep?: (ms: number) => Promise<void>;
  onProgress?: (progress: PrintJobProgress) => void;
  now?: Date;
  offers?: ReadonlyMap<string, boolean>;
};

function reportJobProgress(
  onProgress: ((progress: PrintJobProgress) => void) | undefined,
  stage: PrintJobProgress["stage"],
  percent: number,
): void {
  onProgress?.({ stage, percent: Math.max(0, Math.min(100, Math.round(percent))) });
}

/** Connect if needed, render the active shopping list, and print it on the mini printer. */
export async function printShoppingList(
  adventure: Pick<Adventure, "name" | "store" | "retailer" | "items" | "categoryOrder">,
  options: PrintShoppingListOptions = {},
): Promise<void> {
  await withPrintScreenWakeLock(async () => {
    const protocol = options.protocol ?? readSavedPrinterProtocol();
    const onProgress = options.onProgress;
    reportJobProgress(onProgress, "connecting", 0);

    let session = currentMiniPrinter();
    if (!session) {
      session = await connectMiniPrinter({
        bluetooth: options.bluetooth,
        sleep: options.sleep,
      });
    }

    await assertPrinterReadyToPrint(session);
    reportJobProgress(onProgress, "printing", 4);
    const input: ShoppingReceiptInput = {
      title: shoppingListPrintTitle(adventure),
      store: shoppingListPrintStore(adventure),
      items: shoppingReceiptItemsFromAdventure(adventure, options.offers),
      now: options.now,
    };
    const canvas = await renderShoppingListReceiptCanvas(input);
    await session.printCanvas(canvas, protocol, ({ sent, total }) => {
      const ratio = total === 0 ? 1 : sent / total;
      reportJobProgress(onProgress, "printing", 4 + ratio * 95);
    });
    markMiniPrinterPaired({ id: session.id, name: session.name });
    await afterPrintJob(session, options.sleep ?? activeSleep);
    reportJobProgress(onProgress, "done", 100);
  });
}

function dropPrinterLink(): void {
  const session = activeSession;
  const device = lastDevice;
  try {
    session?.disconnect();
  } catch {
    // A sleeping printer can throw while dropping GATT.
  }
  try {
    if (device?.gatt?.connected) device.gatt.disconnect();
  } catch {
    // Same half-open GATT case as reconnect.
  }
  activeSession = null;
  lastDevice = null;
  settlePendingNotify(null);
  notifyLog.length = 0;
}

/** Disconnect GATT if it is open and forget the saved printer so lists hide the print icon. */
export function forgetMiniPrinter(): void {
  dropPrinterLink();
  clearMiniPrinterPairing();
}

/** Test helper: drop the in-memory session between unit tests. */
export function resetMiniPrinterForTests(): void {
  dropPrinterLink();
}
