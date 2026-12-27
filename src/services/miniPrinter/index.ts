export {
  BLE_CHUNK_DELAY_MS,
  BLE_CHUNK_SIZE,
  BLE_STEP_DELAY_MS,
  OPTIONAL_PRINTER_SERVICES,
  PRINTER_BYTES_PER_ROW,
  PRINTER_WIDTH_PX,
} from "./constants";
export {
  connectMiniPrinter,
  currentMiniPrinter,
  describePrinterError,
  formatBluetoothDiagnostic,
  isSecureBluetoothContext,
  isWebBluetoothSupported,
  feedTestPaper,
  printTestReceipt,
  recentPrinterMessages,
  resetMiniPrinterForTests,
  type MiniPrinterSession,
  type PrintProgress,
} from "./client";
export { formatPrinterPayload, describeStatusByte } from "./notify";
export {
  buildFeedSteps,
  buildPrintSteps,
  buildRasterCommand,
  chunkBytes,
  PRINTER_PROTOCOL_OPTIONS,
  splitRasterCommands,
  type PrinterProtocol,
  type PrintStep,
} from "./protocol";
export { canvasToPrinterRaster, packMonochromeRaster, packPrinterRaster, type PackedRaster, type RasterImage } from "./raster";
export { drawTestReceipt, formatReceiptTimestamp, renderTestReceiptCanvas, TEST_RECEIPT_HEIGHT, TEST_RECEIPT_ITEMS } from "./receipt";
