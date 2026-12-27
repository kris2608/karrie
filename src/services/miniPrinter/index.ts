export {
  BLE_BAND_DELAY_MS,
  BLE_CHUNK_DELAY_MS,
  BLE_CHUNK_SIZE,
  BLE_STEP_DELAY_MS,
  BLANK_GAP_MIN_ROWS,
  MAX_FEED_DOTS,
  MAX_RASTER_ROWS,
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
  feedTestPaper,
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
  buildFeedDotsCommands,
  buildFeedSteps,
  buildPrintSteps,
  buildRasterBandSteps,
  buildRasterCommand,
  chunkBytes,
  collectInkBands,
  isBlankRasterRow,
  PRINTER_PROTOCOL_OPTIONS,
  splitRasterCommands,
  type PrinterProtocol,
  type PrintStep,
} from "./protocol";
export { readSavedPrinterProtocol, savePrinterProtocol, PRINTER_PROTOCOL_STORAGE_KEY } from "./protocolPreference";
export { canvasToPrinterRaster, packMonochromeRaster, packPrinterRaster, type PackedRaster, type RasterImage } from "./raster";
export { atkinsonDither, ditherRgbaRegion, rgbaToGray, thresholdRgba } from "./dither";
export { drawTestReceipt, formatReceiptTimestamp, renderTestReceiptCanvas, TEST_RECEIPT_HEIGHT, TEST_RECEIPT_ITEMS } from "./receipt";
export {
  drawShoppingListReceipt,
  formatCompactReceiptDate,
  layoutShoppingReceipt,
  loadReceiptIcon,
  renderShoppingListReceiptCanvas,
  shoppingListPrintStore,
  shoppingListPrintTitle,
  shoppingReceiptIconUrl,
  shoppingReceiptItemsFromAdventure,
  wrapReceiptName,
  SHOPPING_RECEIPT_DEFAULT_LIST,
  SHOPPING_RECEIPT_FOOTER,
  SHOPPING_RECEIPT_TITLE,
  type ShoppingReceiptInput,
  type ShoppingReceiptItem,
} from "./shoppingReceipt";
