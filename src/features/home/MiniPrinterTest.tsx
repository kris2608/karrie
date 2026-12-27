import { useEffect, useState } from "react";
import { PressButton } from "../../components/ui/PressButton";
import {
  connectMiniPrinter,
  currentMiniPrinter,
  describePrinterError,
  isSecureBluetoothContext,
  isWebBluetoothSupported,
  printTestReceipt,
  PRINTER_PROTOCOL_OPTIONS,
  recentPrinterMessages,
  type MiniPrinterSession,
  type PrinterProtocol,
} from "../../services/miniPrinter";

type PrinterUiState = "idle" | "connecting" | "printing" | "success" | "error";

function supportNote(): string | null {
  if (!isWebBluetoothSupported()) return "Web Bluetooth werkt in Chrome op Android of de computer.";
  if (!isSecureBluetoothContext()) return "Bluetooth printen heeft een veilige verbinding (https) nodig.";
  return null;
}

/** Compact owner tool to pair the Crafts & Co. pocket printer and send a test slip. */
export function MiniPrinterTest() {
  const unsupported = supportNote();
  const [protocol, setProtocol] = useState<PrinterProtocol>("lujiang");
  const [session, setSession] = useState<MiniPrinterSession | null>(() => currentMiniPrinter());
  const [state, setState] = useState<PrinterUiState>("idle");
  const [status, setStatus] = useState<string | null>(null);
  const [printerLines, setPrinterLines] = useState<string[]>([]);

  useEffect(() => {
    setSession(currentMiniPrinter());
  }, []);

  const busy = state === "connecting" || state === "printing";
  const connected = Boolean(session?.connected);
  const buttonLabel = connected ? "Testprint" : "Verbind & testprint";

  async function runTestPrint(): Promise<void> {
    if (unsupported || busy) return;
    const lines: string[] = [];
    try {
      let printer = currentMiniPrinter();
      if (!printer) {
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
      }

      setState("printing");
      setStatus(`Bezig met printen via ${printer.name}…`);
      await printTestReceipt(printer, protocol, ({ sent, total }) => {
        const percent = total === 0 ? 100 : Math.round((sent / total) * 100);
        setStatus(`Bezig met printen via ${printer.name}… ${percent}%`);
        const replies = recentPrinterMessages();
        if (replies.length > 0) setPrinterLines(replies);
      });
      const replies = recentPrinterMessages();
      if (replies.length > 0) setPrinterLines(replies);
      setState("success");
      setStatus(`Testprint verstuurd naar ${printer.name}.`);
    } catch (error) {
      setSession(currentMiniPrinter());
      setState("error");
      setStatus(describePrinterError(error));
      const replies = recentPrinterMessages();
      if (replies.length > 0) setPrinterLines(replies);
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
                  onClick={() => setProtocol(option.id)}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <PressButton
            variant="primary"
            size="s"
            wide
            data-testid="mini-printer-print"
            disabled={busy}
            onClick={() => void runTestPrint()}
          >
            {busy ? (state === "connecting" ? "Verbinden…" : "Printen…") : buttonLabel}
          </PressButton>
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
