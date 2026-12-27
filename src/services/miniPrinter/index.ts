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
  isMiniPrinterSupported,
  isSecureBluetoothContext,
  isWebBluetoothSupported,
  PRINTER_RECONNECT_TIMEOUT_MS,
  feedTestPaper,
  forgetMiniPrinter,
  printShoppingList,
  printTestReceipt,
  recentPrinterMessages,
  resetMiniPrinterForTests,
  type MiniPrinterSession,
  type PrintJobProgress,
  type PrintProgress,
  type PrintShoppingListOptions,
} from "./client";
export { formatPrinterPayload, describeStatusByte } from "./notify";
export {
  buildFeedSteps,
  buildPrintSteps,
  buildRasterCommand,
  chunkBytes,
  PRINTER_PROTOCOL_OPTIONS,
  type PrinterProtocol,
  type PrintStep,
} from "./protocol";
export { readSavedPrinterProtocol, savePrinterProtocol, PRINTER_PROTOCOL_STORAGE_KEY } from "./protocolPreference";
export {
  clearMiniPrinterPairing,
  hasConnectedMiniPrinter,
  markMiniPrinterPaired,
  readPairedPrinter,
  MINI_PRINTER_DEVICE_STORAGE_KEY,
  MINI_PRINTER_PAIRED_STORAGE_KEY,
  type PairedPrinter,
} from "./printerPairing";
export { canvasToPrinterRaster, packMonochromeRaster, packPrinterRaster, type PackedRaster, type RasterImage } from "./raster";
export { atkinsonDither, ditherRgbaRegion, enhanceThermalGray, rgbaToGray, thresholdRgba } from "./dither";
export { drawTestReceipt, formatReceiptTimestamp, renderTestReceiptCanvas, TEST_RECEIPT_HEIGHT, TEST_RECEIPT_ITEMS } from "./receipt";
export {
  drawShoppingListReceipt,
  formatCompactReceiptDate,
  layoutShoppingReceipt,
  loadReceiptIcon,
  loadReceiptLogo,
  renderShoppingListReceiptCanvas,
  shoppingListPrintStore,
  shoppingListPrintTitle,
  shoppingReceiptIconUrl,
  shoppingReceiptItemsFromAdventure,
  wrapReceiptName,
  SHOPPING_RECEIPT_DEFAULT_LIST,
  SHOPPING_RECEIPT_FOOTER,
  SHOPPING_RECEIPT_LOGO_SRC,
  SHOPPING_RECEIPT_TITLE,
  type ShoppingReceiptInput,
  type ShoppingReceiptItem,
} from "./shoppingReceipt";
