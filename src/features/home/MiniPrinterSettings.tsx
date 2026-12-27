import { useEffect, useState } from "react";
import { PressButton } from "../../components/ui/PressButton";
import {
  connectMiniPrinter,
  currentMiniPrinter,
  forgetMiniPrinter,
  hasConnectedMiniPrinter,
  isSecureBluetoothContext,
  isWebBluetoothSupported,
  printTestReceipt,
  PRINTER_PAPER_OPTIONS,
  readMiniPrinterParentSnapshot,
  readPairedPrinter,
  readSavedPrinterProtocol,
  refreshMiniPrinterParentState,
  setMiniPrinterPaperType,
  setMiniPrinterShutdownMinutes,
  SHUTDOWN_PILL_MINUTES,
  type MiniPrinterPaperType,
  type MiniPrinterParentSnapshot,
  type MiniPrinterSession,
} from "../../services/miniPrinter";
import { PrinterIcon } from "../review/PrintListControl";

type PrinterUiState = "idle" | "connecting" | "printing" | "saving" | "success" | "error";

type PairedView = {
  name: string;
};

function supportNote(): string | null {
  if (!isWebBluetoothSupported()) return "Printen werkt in Chrome op Android.";
  if (!isSecureBluetoothContext()) return "Bluetooth printen heeft een veilige verbinding (https) nodig.";
  return null;
}

function printerLabel(name: string | undefined | null): string {
  const cleaned = name?.replace(/\|/g, " ").replace(/\s+/g, " ").trim();
  return cleaned || "Mini-printer";
}

function readPairedView(): PairedView | null {
  if (!hasConnectedMiniPrinter()) return null;
  const saved = readPairedPrinter();
  const live = currentMiniPrinter();
  return { name: printerLabel(saved?.name || live?.name) };
}

function isChooserCancel(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotFoundError";
}

/** Short Dutch copy for pairing and test prints in Voor ouders. */
export function describePrinterSetupError(error: unknown): string {
  if (isChooserCancel(error)) return "Geen printer gekozen.";
  if (error instanceof DOMException) {
    if (error.name === "NetworkError") return "De printer is uit of buiten bereik.";
    if (error.name === "SecurityError") return "Bluetooth printen heeft een veilige verbinding (https) nodig.";
    if (error.name === "NotSupportedError") {
      if (!isWebBluetoothSupported()) return "Printen werkt in Chrome op Android.";
      return "De printer kon dit nu niet doen.";
    }
  }
  if (error instanceof Error && error.message) {
    if (error.message === "Printerverbinding duurde te lang.") return "De printer is uit of buiten bereik.";
    if (error.message === "De verbinding met de printer is verbroken.") return "De printer is uit of buiten bereik.";
    if (error.message === "Deze printer heeft geen Bluetooth-verbinding.") return "Deze printer kon geen verbinding maken.";
    if (error.message === "Geen schrijfkanaal gevonden op deze printer.") return "Deze printer wordt niet ondersteund.";
    if (error.message === "Deze browser ondersteunt geen Web Bluetooth.") return "Printen werkt in Chrome op Android.";
    return error.message;
  }
  return "De printer kon niet worden gebruikt.";
}

async function ensurePrinter(): Promise<MiniPrinterSession> {
  return currentMiniPrinter() ?? (await connectMiniPrinter());
}

async function readParentState(live: boolean): Promise<MiniPrinterParentSnapshot> {
  if (!live) return readMiniPrinterParentSnapshot();
  try {
    return await refreshMiniPrinterParentState();
  } catch {
    return readMiniPrinterParentSnapshot();
  }
}

/** Parent setting to pair, test, or forget the Crafts mini printer. */
export function MiniPrinterSettings() {
  const unsupported = supportNote();
  const [paired, setPaired] = useState<PairedView | null>(() => readPairedView());
  const [parent, setParent] = useState<MiniPrinterParentSnapshot>(() => readMiniPrinterParentSnapshot());
  const [state, setState] = useState<PrinterUiState>("idle");
  const [status, setStatus] = useState<string | null>(null);

  const busy = state === "connecting" || state === "printing" || state === "saving";

  function rememberPaired(printer: MiniPrinterSession): void {
    setPaired({ name: printerLabel(printer.name) });
  }

  async function syncParentState(live: boolean): Promise<void> {
    setParent(await readParentState(live));
  }

  useEffect(() => {
    if (!paired || unsupported) return;
    void syncParentState(Boolean(currentMiniPrinter()));
  }, [paired, unsupported]);

  async function pairPrinter(): Promise<void> {
    if (unsupported || busy) return;
    setState("connecting");
    setStatus("Kies de printer in het Bluetooth-venster.");
    try {
      const printer = await connectMiniPrinter();
      rememberPaired(printer);
      await syncParentState(true);
      setState("success");
      setStatus("Printer gekoppeld.");
    } catch (error) {
      setPaired(readPairedView());
      setState("error");
      setStatus(describePrinterSetupError(error));
    }
  }

  async function runTestPrint(): Promise<void> {
    if (unsupported || busy) return;
    setState("connecting");
    setStatus("Verbinden met de printer…");
    try {
      const printer = await ensurePrinter();
      rememberPaired(printer);
      await syncParentState(true);
      setState("printing");
      setStatus("Bezig met printen…");
      await printTestReceipt(printer, readSavedPrinterProtocol());
      await syncParentState(true);
      setState("success");
      setStatus("Testprint verstuurd.");
    } catch (error) {
      setPaired(readPairedView());
      await syncParentState(Boolean(currentMiniPrinter()));
      setState("error");
      setStatus(describePrinterSetupError(error));
    }
  }

  async function chooseShutdown(minutes: number): Promise<void> {
    if (unsupported || busy) return;
    const live = Boolean(currentMiniPrinter());
    if (live) {
      setState("saving");
      setStatus("Verbinden met de printer…");
    }
    try {
      const snapshot = await setMiniPrinterShutdownMinutes(minutes);
      setPaired(readPairedView());
      setParent(snapshot);
      setState("success");
      setStatus(live ? `Uitschakeltijd: ${snapshot.shutdownMinutes ?? minutes} min.` : "Opgeslagen · wordt ingesteld bij de volgende print");
    } catch (error) {
      setPaired(readPairedView());
      setParent(readMiniPrinterParentSnapshot());
      setState("error");
      setStatus(describePrinterSetupError(error));
    }
  }

  async function choosePaperType(paperType: MiniPrinterPaperType): Promise<void> {
    if (unsupported || busy) return;
    const live = Boolean(currentMiniPrinter());
    if (live) {
      setState("saving");
      setStatus("Verbinden met de printer…");
    }
    try {
      const snapshot = await setMiniPrinterPaperType(paperType);
      setPaired(readPairedView());
      setParent(snapshot);
      setState("success");
      setStatus(
        live
          ? paperType === "labels"
            ? "Papiertype: stickers / labels."
            : "Papiertype: doorlopend."
          : "Opgeslagen · wordt ingesteld bij de volgende print",
      );
    } catch (error) {
      setPaired(readPairedView());
      setParent(readMiniPrinterParentSnapshot());
      setState("error");
      setStatus(describePrinterSetupError(error));
    }
  }

  function forgetPrinter(): void {
    if (busy) return;
    forgetMiniPrinter();
    setPaired(null);
    setParent(readMiniPrinterParentSnapshot());
    setState("idle");
    setStatus(null);
  }

  const batteryLabel = parent.batteryPercent == null ? null : `${parent.batteryPercent}%`;

  return (
    <section className="setting-block mini-printer" data-testid="mini-printer">
      <span className="switch-label mini-printer-heading">
        <strong>
          <PrinterIcon />
          Mini-printer
        </strong>
      </span>

      {unsupported ? (
        <p className="mini-printer-note" data-testid="mini-printer-unsupported">
          {unsupported}
        </p>
      ) : paired ? (
        <>
          <p className="mini-printer-paired" data-testid="mini-printer-paired">
            <span className="mini-printer-dot" aria-hidden="true" />
            <span>
              Gekoppeld
              <small>{paired.name}</small>
            </span>
            {batteryLabel && (
              <span className="mini-printer-battery" data-testid="mini-printer-battery">
                {batteryLabel}
              </span>
            )}
          </p>
          {parent.warnings.length > 0 && (
            <p className="mini-printer-warning" data-testid="mini-printer-warning" role="status">
              {parent.warnings.join(" · ")}
            </p>
          )}
          {parent.charging && parent.warnings.length === 0 && (
            <p className="mini-printer-note" data-testid="mini-printer-charging">
              Aan het opladen
            </p>
          )}
          <div className="mini-printer-setting" data-testid="mini-printer-shutdown">
            <p className="mini-printer-setting-label">
              <span>Uitschakeltijd</span>
              <small>{parent.shutdownMinutes != null ? `${parent.shutdownMinutes} min` : "—"}</small>
            </p>
            <div className="mini-printer-pills" role="radiogroup" aria-label="Uitschakeltijd">
              {SHUTDOWN_PILL_MINUTES.map((minutes) => {
                const active = parent.shutdownMinutes === minutes;
                return (
                  <button
                    key={minutes}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={active ? "chip retailer-chip is-active" : "chip retailer-chip"}
                    data-testid={`mini-printer-shutdown-${minutes}`}
                    disabled={busy}
                    onClick={() => void chooseShutdown(minutes)}
                  >
                    {minutes} min
                  </button>
                );
              })}
            </div>
          </div>
          <div className="mini-printer-setting" data-testid="mini-printer-paper">
            <p className="mini-printer-setting-label">
              <span>Papiertype</span>
            </p>
            <div className="mini-printer-pills mini-printer-pills-paper" role="radiogroup" aria-label="Papiertype">
              {PRINTER_PAPER_OPTIONS.map((option) => {
                const active = parent.paperType === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={active ? "chip retailer-chip is-active" : "chip retailer-chip"}
                    data-testid={`mini-printer-paper-${option.id}`}
                    disabled={busy}
                    onClick={() => void choosePaperType(option.id)}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="mini-printer-note">Het printericoon staat nu naast Delen op elk boodschappenlijstje.</p>
          <div className="mini-printer-actions">
            <PressButton
              variant="quiet"
              size="s"
              wide
              className="mini-printer-button"
              data-testid="mini-printer-print"
              disabled={busy}
              onClick={() => void runTestPrint()}
            >
              {state === "connecting" ? "Verbinden…" : state === "printing" ? "Printen…" : "Testprint"}
            </PressButton>
            <PressButton
              variant="quiet"
              size="s"
              wide
              className="mini-printer-button"
              data-testid="mini-printer-forget"
              disabled={busy}
              onClick={forgetPrinter}
            >
              Vergeten
            </PressButton>
          </div>
        </>
      ) : (
        <>
          <p className="mini-printer-note">
            Koppel een Bluetooth mini-printer om boodschappenlijstjes met grote plaatjes direct vanaf elk lijstje te printen.
          </p>
          <div className="mini-printer-actions">
            <PressButton
              variant="quiet"
              size="s"
              wide
              className="mini-printer-button"
              data-testid="mini-printer-pair"
              disabled={busy}
              onClick={() => void pairPrinter()}
            >
              {state === "connecting" ? "Koppelen…" : "Printer koppelen"}
            </PressButton>
          </div>
        </>
      )}

      {status && (
        <p className={state === "error" ? "mini-printer-status is-error" : "mini-printer-status"} data-testid="mini-printer-status" role="status">
          {status}
        </p>
      )}
    </section>
  );
}
