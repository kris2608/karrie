import { useState } from "react";
import { PressButton } from "../../components/ui/PressButton";
import type { Adventure } from "../../domain/types";
import {
  describePrinterError,
  isMiniPrinterSupported,
  printShoppingList,
  type PrintJobProgress,
} from "../../services/miniPrinter";

type PrintUiState = "idle" | "busy" | "success" | "error";

function PrinterIcon() {
  return (
    <svg className="print-list-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M7 8V4.8A1.8 1.8 0 0 1 8.8 3h6.4A1.8 1.8 0 0 1 17 4.8V8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <rect x="4" y="8" width="16" height="8.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M7 14.5h10V20H7z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="16.4" cy="11.2" r="0.9" fill="currentColor" />
    </svg>
  );
}

function progressLabel(progress: PrintJobProgress | null): string {
  if (!progress || progress.stage === "connecting") return "Verbinden…";
  if (progress.stage === "printing") return `Printen… ${progress.percent}%`;
  return "Lijstje geprint!";
}

function isChooserCancel(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotFoundError";
}

type PrintListControlProps = {
  adventure: Adventure;
  offers?: ReadonlyMap<string, boolean>;
};

/** Secondary shopping-list action: print a 58 mm checklist on the Crafts mini printer. */
export function PrintListControl({ adventure, offers }: PrintListControlProps) {
  const [state, setState] = useState<PrintUiState>("idle");
  const [progress, setProgress] = useState<PrintJobProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!isMiniPrinterSupported() || adventure.items.length === 0) return null;

  const busy = state === "busy";

  async function runPrint(): Promise<void> {
    if (busy) return;
    setState("busy");
    setError(null);
    setProgress({ stage: "connecting", percent: 0 });
    try {
      await printShoppingList(adventure, {
        offers,
        onProgress: (next) => setProgress(next),
      });
      setState("success");
      setProgress({ stage: "done", percent: 100 });
    } catch (caught) {
      if (isChooserCancel(caught)) {
        setState("idle");
        setProgress(null);
        setError(null);
        return;
      }
      setState("error");
      setProgress(null);
      setError(describePrinterError(caught));
    }
  }

  const status =
    state === "busy" ? progressLabel(progress) : state === "success" ? "Lijstje geprint!" : state === "error" ? error : null;

  return (
    <div className="print-list" data-testid="print-list">
      <PressButton
        variant="quiet"
        wide
        className="print-list-button"
        data-testid="print-list-button"
        disabled={busy}
        onClick={() => void runPrint()}
      >
        <PrinterIcon />
        {busy ? progressLabel(progress) : "Print lijstje"}
      </PressButton>
      {status && (
        <p
          className={state === "error" ? "print-list-status is-error" : "print-list-status"}
          data-testid="print-list-status"
          role="status"
        >
          {status}
        </p>
      )}
    </div>
  );
}
