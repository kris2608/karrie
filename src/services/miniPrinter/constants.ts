/** Crafts & Co. / Fichero / LuckPrinter 58 mm head: 384 dots, 48 bytes per row, 203 DPI. */
export const PRINTER_WIDTH_PX = 384;
export const PRINTER_BYTES_PER_ROW = 48;
export const PRINTER_DPI = 203;

/** BLE 4.0 ATT payload: default MTU 23 minus 3. Android Chrome can reject larger writes. */
export const BLE_CHUNK_SIZE = 20;
/** Pause between 20-byte raster chunks. 15 ms is the pacing that printed cleanly on 4777_BLE. */
export const BLE_CHUNK_DELAY_MS = 15;
/** Pause between separate control frames (enable, wake, density, feed, stop). */
export const BLE_STEP_DELAY_MS = 50;

export const SERVICE_FF00 = "0000ff00-0000-1000-8000-00805f9b34fb";
export const CHAR_FF02_WRITE = "0000ff02-0000-1000-8000-00805f9b34fb";
export const CHAR_FF01_NOTIFY = "0000ff01-0000-1000-8000-00805f9b34fb";

export const SERVICE_18F0 = "000018f0-0000-1000-8000-00805f9b34fb";
export const CHAR_2AF1_WRITE = "00002af1-0000-1000-8000-00805f9b34fb";
export const CHAR_2AF0_NOTIFY = "00002af0-0000-1000-8000-00805f9b34fb";

export const SERVICE_AE30 = "0000ae30-0000-1000-8000-00805f9b34fb";
export const CHAR_AE01_WRITE = "0000ae01-0000-1000-8000-00805f9b34fb";
export const CHAR_AE02_NOTIFY = "0000ae02-0000-1000-8000-00805f9b34fb";

export const SERVICE_AF30 = "0000af30-0000-1000-8000-00805f9b34fb";
export const CHAR_AF01_WRITE = "0000af01-0000-1000-8000-00805f9b34fb";
export const CHAR_AF02_NOTIFY = "0000af02-0000-1000-8000-00805f9b34fb";

export const SERVICE_LUCK_UART = "e7810a71-73ae-499d-8c15-faa9aef0c3f2";
export const CHAR_LUCK_UART = "bef8d6c9-9c21-4c9e-b632-bd58c1009f9f";

export const OPTIONAL_PRINTER_SERVICES = [
  SERVICE_FF00,
  SERVICE_18F0,
  SERVICE_AE30,
  SERVICE_AF30,
  SERVICE_LUCK_UART,
] as const;

export const KNOWN_PRINTER_CHANNELS: ReadonlyArray<{
  service: string;
  write: string;
  notify: string;
}> = [
  { service: SERVICE_FF00, write: CHAR_FF02_WRITE, notify: CHAR_FF01_NOTIFY },
  { service: SERVICE_18F0, write: CHAR_2AF1_WRITE, notify: CHAR_2AF0_NOTIFY },
  { service: SERVICE_AE30, write: CHAR_AE01_WRITE, notify: CHAR_AE02_NOTIFY },
  { service: SERVICE_AF30, write: CHAR_AF01_WRITE, notify: CHAR_AF02_NOTIFY },
  { service: SERVICE_LUCK_UART, write: CHAR_LUCK_UART, notify: CHAR_LUCK_UART },
];

export const CMD_ENABLE_LUJIANG = Uint8Array.of(0x10, 0xff, 0xf1, 0x03);
export const CMD_STOP_LUJIANG = Uint8Array.of(0x10, 0xff, 0xf1, 0x45);
export const CMD_ENABLE_AIYIN = Uint8Array.of(0x10, 0xff, 0xfe, 0x01);
export const CMD_STOP_AIYIN = Uint8Array.of(0x10, 0xff, 0xfe, 0x45);
export const CMD_DENSITY_MEDIUM = Uint8Array.of(0x10, 0xff, 0x10, 0x00, 0x01);
/** AiYin / label-gap paper select. Continuous roll: `02`. Not used on Lujiang F103. */
export const CMD_PAPER_CONTINUOUS = Uint8Array.of(0x10, 0xff, 0x84, 0x02);
export const CMD_WAKE = new Uint8Array(12);
/** Mechanical paper-feed test: `ESC J 80`. */
export const CMD_FEED_DOTS = Uint8Array.of(0x1b, 0x4a, 0x50);
/** Trailing tear-bar feed after a printed slip: `ESC J 128` (~6 mm extra). */
export const CMD_FEED_RECEIPT = Uint8Array.of(0x1b, 0x4a, 0x80);
export const CMD_FORM_FEED = Uint8Array.of(0x1d, 0x0c);
export const CMD_QUERY_ALL_INFO = Uint8Array.of(0x10, 0xff, 0x70);
export const CMD_QUERY_STATUS = Uint8Array.of(0x10, 0xff, 0x40);
/** LuckPrinter / Lujiang: set auto-shutdown minutes as `10 FF 12 HH LL`. */
export const CMD_SET_SHUTDOWN = Uint8Array.of(0x10, 0xff, 0x12);
/** LuckPrinter / Lujiang: read auto-shutdown minutes as `10 FF 13`. */
export const CMD_READ_SHUTDOWN = Uint8Array.of(0x10, 0xff, 0x13);
/** LuckPrinter: battery `[status, percent]` from `10 FF 50 F1`. */
export const CMD_QUERY_BATTERY = Uint8Array.of(0x10, 0xff, 0x50, 0xf1);
/** Gap / pre-cut labels. Continuous roll stays `CMD_PAPER_CONTINUOUS` (`02`). */
export const CMD_PAPER_LABELS = Uint8Array.of(0x10, 0xff, 0x84, 0x00);
