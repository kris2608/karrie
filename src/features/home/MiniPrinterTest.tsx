import { useEffect, useState } from "react";
import { PressButton } from "../../components/ui/PressButton";
import {
  connectMiniPrinter,
  currentMiniPrinter,
  describePrinterError,
  feedTestPaper,
  isSecureBluetoothContext,
  isWebBluetoothSupported,
  printTestReceipt,
  PRINTER_PROTOCOL_OPTIONS,
  readSavedPrinterProtocol,
  recentPrinterMessages,
  savePrinterProtocol,
  type MiniPrinterSession,
  type PrinterProtocol,
} from "../../services/miniPrinter";

type PrinterUiState = "idle" | "connecting" | "printing" | "feeding" | "success" | "error";

function supportNote(): string | null {
  if (!isWebBluetoothSupported()) return "Web Bluetooth werkt in Chrome op Android of de computer.";
  if (!isSecureBluetoothContext()) return "Bluetooth printen heeft een veilige verbinding (https) nodig.";
  return null;
}

/** Compact owner tool to pair the Crafts & Co. pocket printer and send a test slip. */
export function MiniPrinterTest() {
  const unsupported = supportNote();
  const [protocol, setProtocol] = useState<PrinterProtocol>(() => readSavedPrinterProtocol());
  const [session, setSession] = useState<MiniPrinterSession | null>(() => currentMiniPrinter());
  const [state, setState] = useState<PrinterUiState>("idle");
  const [status, setStatus] = useState<string | null>(null);
  const [printerLines, setPrinterLines] = useState<string[]>([]);

  useEffect(() => {
    setSession(currentMiniPrinter());
  }, []);

  const busy = state === "connecting" || state === "printing" || state === "feeding";
  const connected = Boolean(session?.connected);
  const buttonLabel = connected ? "Testprint" : "Verbind & testprint";

  function showPrinterLines(lines: string[]): void {
    const replies = recentPrinterMessages();
    setPrinterLines(replies.length > 0 ? replies : [...lines]);
  }

  async function ensurePrinter(lines: string[]): Promise<MiniPrinterSession> {
    let printer = currentMiniPrinter();
    if (printer) return printer;
    setState("connecting");
    setStatus("Verbinden… Kies de mini-printer in het Bluetooth-venster.");
    printer = await connectMiniPrinter({
      onNotify: (line) => {
        lines.push(line);
        setPrinterLines([...lines]);
      },
    });
    setSession(printer);
    setStatus(`Verbonden met ${printer.name}. Printerinfo ophalen…`);
    const info = await printer.queryPrinter();
    if (info.length > 0) setPrinterLines(info);
    return printer;
  }

  async function runTestPrint(): Promise<void> {
    if (unsupported || busy) return;
    const lines: string[] = [];
    try {
      const printer = await ensurePrinter(lines);
      setState("printing");
      setStatus(`Bezig met printen via ${printer.name}…`);
      await printTestReceipt(printer, protocol, ({ sent, total }) => {
        const percent = total === 0 ? 100 : Math.round((sent / total) * 100);
        setStatus(`Bezig met printen via ${printer.name}… ${percent}%`);
        showPrinterLines(lines);
      });
      showPrinterLines(lines);
      setState("success");
      setStatus(`Testprint verstuurd naar ${printer.name}.`);
    } catch (error) {
      setSession(currentMiniPrinter());
      setState("error");
      setStatus(describePrinterError(error));
      showPrinterLines(lines);
    }
  }

  async function runFeedPaper(): Promise<void> {
    if (unsupported || busy) return;
    const lines: string[] = [];
    try {
      const printer = await ensurePrinter(lines);
      setState("feeding");
      setStatus(`Papier doorschuiven via ${printer.name}…`);
      await feedTestPaper(printer, protocol);
      showPrinterLines(lines);
      setState("success");
      setStatus(`Papier doorgeschoven op ${printer.name}.`);
    } catch (error) {
      setSession(currentMiniPrinter());
      setState("error");
      setStatus(describePrinterError(error));
      showPrinterLines(lines);
    }
  }

  return (
    <section className="setting-block mini-printer" data-testid="mini-printer">
      <span className="switch-label">
        <strong>Mini-printer (test)</strong>
        <small>Crafts &amp; Co. zakprinter, 58 mm. Alleen om verbinden en printen te proberen.</small>
      </span>

      {unsupported ? (
        <p className="mini-printer-note" data-testid="mini-printer-unsupported">
          {unsupported}
        </p>
      ) : (
        <>
          <div className="mini-printer-protocol" role="radiogroup" aria-label="Printerprotocol">
            {PRINTER_PROTOCOL_OPTIONS.map((option) => {
              const active = protocol === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={active ? "chip mini-printer-chip is-active" : "chip mini-printer-chip"}
                  data-testid={`mini-printer-protocol-${option.id}`}
                  disabled={busy}
                  onClick={() => {
                    setProtocol(option.id);
                    savePrinterProtocol(option.id);
                  }}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <div className="mini-printer-actions">
            <PressButton
              variant="primary"
              size="s"
              wide
              data-testid="mini-printer-print"
              disabled={busy}
              onClick={() => void runTestPrint()}
            >
              {state === "connecting" ? "Verbinden…" : state === "printing" ? "Printen…" : buttonLabel}
            </PressButton>
            <PressButton
              variant="secondary"
              size="s"
              wide
              data-testid="mini-printer-feed"
              disabled={busy}
              onClick={() => void runFeedPaper()}
            >
              {state === "feeding" ? "Doorschuiven…" : "Papier doorschuiven"}
            </PressButton>
          </div>
        </>
      )}

      {status && (
        <p className={state === "error" ? "mini-printer-status is-error" : "mini-printer-status"} data-testid="mini-printer-status" role="status">
          {status}
        </p>
      )}

      {printerLines.length > 0 && (
        <details className="mini-printer-reply" data-testid="mini-printer-reply">
          <summary>Printerantwoord</summary>
          <ul>
            {printerLines.map((line, index) => (
              <li key={`${index}-${line}`}>{line}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
